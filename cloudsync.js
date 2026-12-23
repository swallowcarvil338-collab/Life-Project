/* ---------- 35. CLOUD SYNC (Firebase Firestore) — logic ----------
   Local-first: localStorage stays the working copy. When signed in, changes
   are pushed to Firestore (debounced) and newer cloud data is pulled.

   Cloud layout:
     users/{uid}                -> { data: "<JSON string, images stripped>", rev, updatedAt, schema }
     users/{uid}/images/{id}    -> { data: "<dataURL>" }   (id = "avatar" or "cover_<bookId>")

   Conflict detection uses a revision counter (rev), not clocks.
------------------------------------------------------------------ */
const CLOUD_REV_KEY = 'project21_cloud_rev';
const CLOUD_UID_KEY = 'project21_cloud_uid';
const CLOUD_HASH_KEY = 'project21_img_hashes';
const CLOUD_MAX_DOC_CHARS = 900000;

let cloudUser = null;
let cloudDb = null;
let cloudBusy = false;
let cloudPulling = false;
let cloudPaused = false;
let cloudPushAgain = false;
let cloudPushTimer = null;
let cloudLastCheck = 0;
let cloudStatusText = '';
let cloudPendingCloudRev = 0;

/* ----- pure helpers (no Firebase / DOM) ----- */
function cloudHash(str){
  // cheap fingerprint: length + sampled characters
  let h = String(str.length);
  const step = Math.max(1, Math.floor(str.length / 64));
  for(let i = 0; i < str.length; i += step) h += str.charCodeAt(i).toString(36);
  return h;
}

function cloudIsStateEmpty(st){
  const lists = ['missions','books','trades','projects','notes','cashflow','dailyLogs','financeGoals','assetAllocation','liabilities','targetGoals','readingSessions'];
  if((st.profile && st.profile.totalXP) > 0) return false;
  return lists.every(k => !st[k] || st[k].length === 0);
}

function cloudSplitState(st){
  const slim = JSON.parse(JSON.stringify(st));
  const images = {};
  if(slim.profile && slim.profile.avatarPhoto){
    images.avatar = slim.profile.avatarPhoto;
    slim.profile.avatarPhoto = null;
  }
  (slim.books || []).forEach(b => {
    if(b.cover){ images['cover_' + b.id] = b.cover; b.cover = null; }
  });
  return {slim, images};
}

function cloudAttachImages(parsed, images){
  const out = JSON.parse(JSON.stringify(parsed));
  if(images.avatar && out.profile) out.profile.avatarPhoto = images.avatar;
  (out.books || []).forEach(b => {
    const img = images['cover_' + b.id];
    if(img) b.cover = img;
  });
  return out;
}

// action: 'noop' | 'push' | 'pull' | 'conflict'
function cloudDecideAction({cloudExists, cloudRev, lastRev, dirty, localEmpty}){
  if(!cloudExists) return localEmpty ? 'noop' : 'push';
  if(lastRev === 0) return localEmpty ? 'pull' : 'conflict';
  if(cloudRev === lastRev) return dirty ? 'push' : 'noop';
  if(cloudRev > lastRev) return dirty ? 'conflict' : 'pull';
  return 'conflict';
}

/* ----- local meta ----- */
function cloudLastRev(){ return parseInt(localStorage.getItem(CLOUD_REV_KEY) || '0', 10) || 0; }
function cloudIsDirty(){ return localStorage.getItem(CLOUD_DIRTY_KEY) === '1'; }
function cloudGetHashes(){
  try{ return JSON.parse(localStorage.getItem(CLOUD_HASH_KEY) || '{}'); }catch(e){ return {}; }
}
function cloudSetStatus(text){
  cloudStatusText = text;
  if(typeof cloudRenderCard === 'function') cloudRenderCard();
}
function cloudTimeLabel(){
  return new Date().toLocaleTimeString('id-ID', {hour:'2-digit', minute:'2-digit'});
}
function cloudReady(){ return !!(cloudUser && cloudDb); }
function cloudDocRef(){ return cloudDb.collection('users').doc(cloudUser.uid); }

/* ----- push ----- */
function cloudQueuePush(){
  if(!cloudReady() || cloudPaused || cloudPulling) return;
  clearTimeout(cloudPushTimer);
  cloudPushTimer = setTimeout(() => cloudPush(false), 3000);
}

async function cloudPush(force){
  if(!cloudReady() || cloudPulling) return;
  if(cloudPaused && !force) return;
  clearTimeout(cloudPushTimer);
  if(cloudBusy){ cloudPushAgain = true; return; }
  cloudBusy = true;
  cloudSetStatus('Menyinkronkan…');
  const counterAtStart = stateChangeCounter;
  try{
    const ref = cloudDocRef();
    const snap = await ref.get();
    const cloudRev = snap.exists ? (snap.data().rev || 0) : 0;
    const lastRev = cloudLastRev();

    if(!force){
      const action = cloudDecideAction({
        cloudExists: snap.exists, cloudRev, lastRev,
        dirty: cloudIsDirty(), localEmpty: cloudIsStateEmpty(state)
      });
      if(action === 'conflict'){ cloudShowConflict(cloudRev); return; }
      if(action === 'pull'){ await cloudPull(snap); return; }
      if(action === 'noop'){ cloudSetStatus('Tersinkron ' + cloudTimeLabel()); return; }
    }

    const {slim, images} = cloudSplitState(state);
    const dataStr = JSON.stringify(slim);
    if(dataStr.length > CLOUD_MAX_DOC_CHARS) throw new Error('Data terlalu besar untuk 1 dokumen cloud');

    const oldHashes = cloudGetHashes();
    const newHashes = {};
    const imgCol = ref.collection('images');
    const jobs = [];
    Object.keys(images).forEach(id => {
      const hash = cloudHash(images[id]);
      newHashes[id] = hash;
      if(oldHashes[id] !== hash) jobs.push(imgCol.doc(id).set({data: images[id]}));
    });
    Object.keys(oldHashes).forEach(id => {
      if(!(id in newHashes)) jobs.push(imgCol.doc(id).delete());
    });
    await Promise.all(jobs);

    const newRev = Math.max(cloudRev, lastRev) + 1;
    await ref.set({data: dataStr, rev: newRev, updatedAt: Date.now(), schema: 1});

    localStorage.setItem(CLOUD_REV_KEY, String(newRev));
    localStorage.setItem(CLOUD_HASH_KEY, JSON.stringify(newHashes));
    if(stateChangeCounter === counterAtStart) localStorage.removeItem(CLOUD_DIRTY_KEY);
    else cloudPushAgain = true;
    cloudSetStatus('Tersinkron ' + cloudTimeLabel());
  }catch(e){
    console.warn('Cloud push failed', e);
    cloudSetStatus('Gagal sinkron: ' + (e.message || e) + ' — akan dicoba lagi');
  }finally{
    cloudBusy = false;
    if(cloudPushAgain){ cloudPushAgain = false; cloudQueuePush(); }
  }
}

/* ----- pull ----- */
async function cloudPull(snap){
  cloudPulling = true;
  cloudSetStatus('Mengambil data dari cloud…');
  try{
    const data = snap.data();
    const parsed = JSON.parse(data.data);
    const imgSnap = await cloudDocRef().collection('images').get();
    const images = {};
    imgSnap.forEach(d => { images[d.id] = d.data().data; });

    state = normalizeState(cloudAttachImages(parsed, images));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    localStorage.setItem(CLOUD_REV_KEY, String(data.rev || 0));
    localStorage.removeItem(CLOUD_DIRTY_KEY);
    const hashes = {};
    Object.keys(images).forEach(id => { hashes[id] = cloudHash(images[id]); });
    localStorage.setItem(CLOUD_HASH_KEY, JSON.stringify(hashes));

    if(typeof renderAll === 'function') renderAll();
    cloudSetStatus('Tersinkron ' + cloudTimeLabel());
  }catch(e){
    console.warn('Cloud pull failed', e);
    cloudSetStatus('Gagal mengambil data: ' + (e.message || e));
  }finally{
    cloudPulling = false;
  }
}

/* ----- check (decide what to do) ----- */
async function cloudCheck(reason){
  if(!cloudReady() || cloudBusy || cloudPulling) return;
  if(reason === 'visible' && Date.now() - cloudLastCheck < 60000) return;
  cloudLastCheck = Date.now();
  if(reason === 'manual') cloudPaused = false;
  if(cloudPaused) return;
  try{
    cloudSetStatus('Memeriksa cloud…');
    const snap = await cloudDocRef().get();
    const action = cloudDecideAction({
      cloudExists: snap.exists,
      cloudRev: snap.exists ? (snap.data().rev || 0) : 0,
      lastRev: cloudLastRev(),
      dirty: cloudIsDirty(),
      localEmpty: cloudIsStateEmpty(state)
    });
    if(action === 'noop') cloudSetStatus('Tersinkron ' + cloudTimeLabel());
    else if(action === 'push') await cloudPush(false);
    else if(action === 'pull') await cloudPull(snap);
    else cloudShowConflict(snap.data().rev || 0);
  }catch(e){
    console.warn('Cloud check failed', e);
    cloudSetStatus('Tidak bisa menghubungi cloud (offline?)');
  }
}

/* ----- conflict handling ----- */
function cloudShowConflict(cloudRev){
  cloudPaused = true;
  cloudPendingCloudRev = cloudRev;
  cloudSetStatus('Sinkron ditunda — data HP ini dan cloud berbeda');
  openModal(`
    <div class="modal-head"><h3>Data berbeda</h3><button class="modal-close" onclick="cloudResolve('later')">×</button></div>
    <p class="muted" style="font-size:13px;margin-bottom:16px;">Data di HP ini dan di cloud tidak sama (biasanya karena dipakai di HP lain atau baru pertama kali login). Pilih data mana yang dipakai:</p>
    <div style="display:flex;flex-direction:column;gap:10px;">
      <button class="btn btn-primary" onclick="cloudResolve('cloud')">Pakai data Cloud<br><span style="font-weight:400;font-size:12px;">data di HP ini ditimpa (backup otomatis diunduh)</span></button>
      <button class="btn btn-outline" onclick="cloudResolve('local')">Pakai data HP ini<br><span style="font-weight:400;font-size:12px;">data di Cloud ditimpa</span></button>
      <button class="btn btn-outline" onclick="cloudResolve('later')">Nanti saja</button>
    </div>
  `);
}

async function cloudResolve(choice){
  closeModal();
  if(choice === 'later'){
    cloudSetStatus('Sinkron ditunda — tekan "Sinkron sekarang" untuk memilih');
    return;
  }
  cloudPaused = false;
  if(choice === 'local'){
    await cloudPush(true);
    return;
  }
  try{
    if(!cloudIsStateEmpty(state) && typeof exportData === 'function') exportData();
    const snap = await cloudDocRef().get();
    if(!snap.exists){ await cloudPush(true); return; }
    await cloudPull(snap);
  }catch(e){
    cloudSetStatus('Gagal mengambil data: ' + (e.message || e));
  }
}

/* ----- account switch safety ----- */
function cloudHandleUserChange(user){
  if(localStorage.getItem(CLOUD_UID_KEY) !== user.uid){
    localStorage.setItem(CLOUD_UID_KEY, user.uid);
    localStorage.removeItem(CLOUD_REV_KEY);
    localStorage.removeItem(CLOUD_HASH_KEY);
  }
}
