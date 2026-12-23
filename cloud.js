/* ---------- 36. CLOUD SYNC — login + UI ---------- */
function cloudConfigured(){
  return typeof FIREBASE_CONFIG !== 'undefined' && !!FIREBASE_CONFIG.apiKey && !!FIREBASE_CONFIG.projectId;
}
function cloudSdkLoaded(){
  return typeof firebase !== 'undefined' && !!firebase.auth && !!firebase.firestore;
}

function cloudRenderCard(){
  const card = document.getElementById('cloudCard');
  if(!card) return;
  let body = '';
  if(!cloudConfigured()){
    body = `<div class="muted" style="font-size:13px;">Sinkron cloud belum aktif. Isi file <b>firebase-config.js</b> dengan konfigurasi Firebase kamu untuk mengaktifkannya.</div>`;
  } else if(!cloudSdkLoaded()){
    body = `<div class="muted" style="font-size:13px;">Library Firebase gagal dimuat (kemungkinan sedang offline). Data tetap aman tersimpan di HP ini.</div>`;
  } else if(!cloudUser){
    body = `
      <div class="muted" style="font-size:13px;margin-bottom:12px;">Masuk dengan Google supaya data otomatis tersimpan di cloud dan tidak hilang saat ganti atau reset HP.</div>
      <button class="btn btn-primary btn-sm" onclick="cloudSignIn()">Masuk dengan Google</button>
      ${cloudStatusText ? `<div class="muted" style="font-size:12px;margin-top:10px;">${escapeHtml(cloudStatusText)}</div>` : ''}`;
  } else {
    body = `
      <div style="font-size:13px;margin-bottom:4px;">Masuk sebagai <b>${escapeHtml(cloudUser.email || cloudUser.displayName || 'akun Google')}</b></div>
      <div class="muted" id="cloudStatus" style="font-size:12px;margin-bottom:12px;">${escapeHtml(cloudStatusText || '')}</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button class="btn btn-outline btn-sm" onclick="cloudCheck('manual')">Sinkron sekarang</button>
        <button class="btn btn-outline btn-sm" onclick="cloudSignOut()">Keluar</button>
      </div>`;
  }
  card.innerHTML = `<div class="card-title" style="font-size:16px;">☁️ Sinkron Cloud</div>${body}`;
}

async function cloudSignIn(){
  try{
    cloudSetStatus('Membuka login Google…');
    await firebase.auth().signInWithPopup(new firebase.auth.GoogleAuthProvider());
  }catch(e){
    let msg = e.message || String(e);
    if(e.code === 'auth/unauthorized-domain') msg = 'Domain website ini belum didaftarkan di Firebase (Authentication → Settings → Authorized domains).';
    else if(e.code === 'auth/popup-blocked') msg = 'Popup login diblokir browser. Izinkan popup lalu coba lagi.';
    else if(e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') msg = 'Login dibatalkan.';
    cloudSetStatus(msg);
  }
}

async function cloudSignOut(){
  try{ await firebase.auth().signOut(); }catch(e){ console.warn(e); }
  cloudPaused = false;
  cloudSetStatus('');
}

function cloudInit(){
  cloudRenderCard();
  if(!cloudConfigured() || !cloudSdkLoaded()) return;
  try{
    firebase.initializeApp(FIREBASE_CONFIG);
    cloudDb = firebase.firestore();
    firebase.auth().onAuthStateChanged(user => {
      cloudUser = user;
      if(user){
        cloudHandleUserChange(user);
        cloudRenderCard();
        cloudCheck('login');
      } else {
        clearTimeout(cloudPushTimer);
        cloudRenderCard();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if(document.visibilityState === 'visible' && cloudReady()) cloudCheck('visible');
    });
    window.addEventListener('online', () => { if(cloudReady()) cloudCheck('online'); });
  }catch(e){
    console.warn('Cloud init failed', e);
    cloudSetStatus('Konfigurasi Firebase tidak valid: ' + (e.message || e));
  }
}

cloudInit();
