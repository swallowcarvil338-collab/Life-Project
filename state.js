/* ==========================================================
   PROJECT 21 — LifeOS
   Modules: State, Storage, Engine (XP/Rank/Skill), Achievements
   ========================================================== */

/* ---------- 1. CONSTANTS & LOCAL DATE HELPERS ---------- */
const STORAGE_KEY = 'project21_state_v1';
const STORAGE_RECOVERY_KEY = 'project21_state_recovery_backup_v1';
const STORAGE_PREIMPORT_KEY = 'project21_pre_import_backup_v1';

const SKILL_LIST = ['learning','reading','finance','trading','health','productivity'];
const SKILL_LABEL = {learning:'Learning',reading:'Reading',finance:'Finance',trading:'Trading',health:'Health',productivity:'Productivity'};
const MISSION_CATEGORIES = ['Learning','Reading','Finance','Trading','Health','Productivity'];
const CATEGORY_SKILL_MAP = {
  'Learning':'learning','Reading':'reading','Finance':'finance','Trading':'trading','Health':'health','Productivity':'productivity'
};
const RANKS = ['Explorer','Adventurer','Scholar','Strategist','Builder','Master','Legend','PROJECT 21'];
const RANK_LEVEL_FLOOR = [1,6,11,21,31,46,61,100];
const STATE_ARRAY_FIELDS = [
  'missions','targetGoals','books','trades','projects','financeGoals','assetAllocation',
  'liabilities','readingSessions','dailyLogs','notes','cashflow','history'
];

function formatDateKey(date = new Date()){
  const d = date instanceof Date ? date : new Date(date);
  if(Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,'0');
  const day = String(d.getDate()).padStart(2,'0');
  return `${y}-${m}-${day}`;
}
function todayStr(){ return formatDateKey(new Date()); }
function shiftDateKey(dateKey, days){
  const parts = String(dateKey||'').split('-').map(Number);
  if(parts.length!==3 || parts.some(Number.isNaN)) return todayStr();
  const date = new Date(Date.UTC(parts[0], parts[1]-1, parts[2] + Number(days||0)));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth()+1).padStart(2,'0')}-${String(date.getUTCDate()).padStart(2,'0')}`;
}
function daysBetweenDateKeys(laterKey, earlierKey){
  const toDayNumber = key=>{
    const p = String(key||'').split('-').map(Number);
    if(p.length!==3 || p.some(Number.isNaN)) return NaN;
    return Math.floor(Date.UTC(p[0],p[1]-1,p[2]) / 86400000);
  };
  return toDayNumber(laterKey) - toDayNumber(earlierKey);
}
function isPlainObject(value){
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/* ---------- 2. DEFAULT STATE & MIGRATION ---------- */
function defaultState(){
  return {
    profile:{
      name:'Rofik', avatarLetter:'R', avatarPhoto:null, title:'Newcomer of Project 21',
      mottos:['Disiplin hari ini adalah kebebasan di masa depan.'],
      activeMottoIndex:0,
      joinDate:todayStr(),
      totalXP:0, level:1, xp:0,
      currentMissionId:null
    },
    contact:{whatsapp:'', email:'', instagram:''},
    skills: Object.fromEntries(SKILL_LIST.map(s=>[s,{level:1,xp:0}])),
    missions:[],
    targets:{oneYear:'',threeYear:'',fiveYear:'',tenYear:'',lifeMission:''},
    targetGoals:[], // {id,period,category,text,done,doneDate}
    books:[],
    trades:[],
    projects:[],
    financeGoals:[], // {id,name,category,target,current,deadline,notes}
    assetAllocation:[], // {id,assetName,category,value}
    liabilities:[], // {id,name,category,balance,notes}
    readingSessions:[], // {id,date,bookId,minutes,pages}
    activeReadingSession:null, // {startTime,bookId}
    activeLearningSession:null, // {startTime}
    dailyLogs:[], // {date,mood,evaluation,gratitude:[string,string,string]}
    notes:[], // {id,title,content,tag,date}
    tradingPlan:'',
    cashflow:[], // {id,date,type:'income'|'expense',category,amount,notes}
    achievements:{}, // id -> {unlocked:true, date}
    stats:{
      activeDays:0, lastActiveDate:null, currentStreak:0, longestStreak:0,
      learningHours:0, readingHours:0, tradingHours:0, missionCompletions:0
    },
    history:[] // {date, totalXP}
  };
}

function normalizeState(input){
  if(isPlainObject(input) && isPlainObject(input.state) && !input.profile) input = input.state;
  if(isPlainObject(input) && typeof input.raw==='string' && !input.profile){
    try{ input = JSON.parse(input.raw); }catch(e){ throw new Error('Backup pemulihan berisi JSON yang rusak.'); }
  }
  if(!isPlainObject(input)) throw new Error('Struktur data PROJECT 21 tidak valid.');
  const def = defaultState();
  const knownKeys = Object.keys(def);
  if(!knownKeys.some(key=>Object.prototype.hasOwnProperty.call(input,key))){
    throw new Error('File ini tidak dikenali sebagai backup PROJECT 21.');
  }
  const src = input;
  const srcProfile = isPlainObject(src.profile) ? src.profile : {};
  const srcStats = isPlainObject(src.stats) ? src.stats : {};
  const srcSkills = isPlainObject(src.skills) ? src.skills : {};

  const merged = {
    ...def,
    ...src,
    profile:{...def.profile,...srcProfile},
    contact:{...def.contact,...(isPlainObject(src.contact)?src.contact:{})},
    skills:{...def.skills,...srcSkills},
    targets:{...def.targets,...(isPlainObject(src.targets)?src.targets:{})},
    stats:{...def.stats,...srcStats},
    achievements:isPlainObject(src.achievements)?src.achievements:{},
    activeReadingSession:isPlainObject(src.activeReadingSession)?src.activeReadingSession:null,
    activeLearningSession:isPlainObject(src.activeLearningSession)?src.activeLearningSession:null
  };

  STATE_ARRAY_FIELDS.forEach(key=>{
    merged[key] = Array.isArray(src[key]) ? src[key].filter(item=>item!==null && item!==undefined) : [...def[key]];
  });

  // Keep profile values numeric and ensure motto state is usable.
  merged.profile.name = String(merged.profile.name || 'Rofik');
  merged.profile.avatarLetter = String(merged.profile.avatarLetter || merged.profile.name.charAt(0) || 'R');
  merged.profile.title = String(merged.profile.title || '');
  merged.profile.joinDate = String(merged.profile.joinDate || todayStr());
  merged.profile.totalXP = Math.max(0, Number(merged.profile.totalXP) || 0);
  merged.profile.level = Math.max(1, Math.floor(Number(merged.profile.level) || 1));
  merged.profile.xp = Math.max(0, Number(merged.profile.xp) || 0);
  if(typeof merged.profile.mottos === 'string') merged.profile.mottos = [merged.profile.mottos];
  if(!Array.isArray(merged.profile.mottos)) merged.profile.mottos = [...def.profile.mottos];
  merged.profile.mottos = merged.profile.mottos.map(x=>String(x||'')).filter(Boolean);
  if(merged.profile.mottos.length===0) merged.profile.mottos = [...def.profile.mottos];
  merged.profile.activeMottoIndex = Math.max(0,Math.min(merged.profile.mottos.length-1,Math.floor(Number(merged.profile.activeMottoIndex)||0)));

  // Migrate the former one-string motto field.
  if(srcProfile.motto && !srcProfile.mottos){
    merged.profile.mottos = [String(srcProfile.motto)];
    merged.profile.activeMottoIndex = 0;
  }

  // Migrate missions from the old boolean `done` format.
  merged.missions = merged.missions.filter(isPlainObject).map(m=>{
    if(Array.isArray(m.completedDates)){
      return {...m, completedDates:[...new Set(m.completedDates.map(String))]};
    }
    return {...m, completedDates:m.done ? [todayStr()] : []};
  });

  // Migrate retired book status label.
  merged.books = merged.books.filter(isPlainObject).map(b=>b.status==='Rencana' ? {...b,status:'Wishlist'} : b);

  // Keep the six supported skills and normalize their progress.
  merged.skills = Object.fromEntries(SKILL_LIST.map(key=>{
    const raw = isPlainObject(srcSkills[key]) ? srcSkills[key] : {};
    return [key, {
      ...def.skills[key], ...raw,
      level:Math.max(1,Math.floor(Number(raw.level)||1)),
      xp:Math.max(0,Number(raw.xp)||0)
    }];
  }));

  // Older target strings become structured target cards once, without deleting the originals.
  if(merged.targetGoals.length===0 && isPlainObject(merged.targets)){
    Object.keys(merged.targets).forEach(period=>{
      const value = merged.targets[period];
      if(typeof value==='string' && value.trim()){
        merged.targetGoals.push({id:uid(),period,category:'Umum',text:value.trim(),done:false,doneDate:null});
      }
    });
  }

  const numericStats = ['activeDays','currentStreak','longestStreak','learningHours','readingHours','tradingHours','missionCompletions'];
  numericStats.forEach(key=>{ merged.stats[key] = Math.max(0,Number(merged.stats[key])||0); });
  merged.stats.lastActiveDate = typeof merged.stats.lastActiveDate==='string' ? merged.stats.lastActiveDate : null;

  // Legacy versions tracked total active days but not consecutive streaks.
  // Start a reliable streak baseline without pretending all active days were consecutive.
  if(!Number.isFinite(Number(srcStats.currentStreak))){
    const gap = merged.stats.lastActiveDate ? daysBetweenDateKeys(todayStr(),merged.stats.lastActiveDate) : Infinity;
    merged.stats.currentStreak = gap===0 ? 1 : 0;
  }
  merged.stats.longestStreak = Math.max(merged.stats.longestStreak,merged.stats.currentStreak);

  merged.history = merged.history.filter(h=>isPlainObject(h) && typeof h.date==='string')
    .map(h=>({...h,totalXP:Math.max(0,Number(h.totalXP)||0)}))
    .sort((a,b)=>a.date.localeCompare(b.date));

  return merged;
}

let storageLoadError = false;
function loadState(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    if(!raw) return defaultState();
    return normalizeState(JSON.parse(raw));
  }catch(e){
    storageLoadError = true;
    try{
      const raw = localStorage.getItem(STORAGE_KEY);
      if(raw) localStorage.setItem(STORAGE_RECOVERY_KEY, JSON.stringify({savedAt:new Date().toISOString(),raw}));
    }catch(backupError){
      console.warn('Could not preserve recovery copy of local data.',backupError);
    }
    console.warn('Load failed. A recovery copy was preserved when storage was available.',e);
    return defaultState();
  }
}

let state = loadState();

function saveState(){
  try{
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  }catch(e){
    console.warn('Save failed (localStorage unavailable or storage quota exceeded).',e);
    return false;
  }
}
function backupCurrentState(key = STORAGE_PREIMPORT_KEY){
  try{
    localStorage.setItem(key,JSON.stringify({savedAt:new Date().toISOString(),state}));
    return true;
  }catch(e){
    console.warn('Could not create a local backup before replacing data.',e);
    return false;
  }
}

function uid(){ return Date.now().toString(36)+Math.random().toString(36).slice(2,7); }
function isMissionDoneToday(m){ return (m.completedDates||[]).includes(todayStr()); }

/* ---------- 3. ENGINE: XP / LEVEL / RANK ---------- */
function xpRequired(level){
  return Math.round(100 * Math.pow(1.5,Math.max(0,level-1)));
}
function rankForLevel(level){
  let idx = 0;
  for(let i=0;i<RANK_LEVEL_FLOOR.length;i++) if(level>=RANK_LEVEL_FLOOR[i]) idx=i;
  return RANKS[idx];
}
function syncProfileLevelFromTotalXP(){
  const total = Math.max(0,Number(state.profile.totalXP)||0);
  let remaining = total;
  let level = 1;
  let required = xpRequired(level);
  while(remaining>=required && level<10000){
    remaining -= required;
    level += 1;
    required = xpRequired(level);
  }
  state.profile.level = level;
  state.profile.xp = remaining;
}
function addXP(amount,{silent=false}={}){
  const points = Math.max(0,Number(amount)||0);
  if(points===0) return false;
  const p = state.profile;
  p.totalXP = Math.max(0,Number(p.totalXP)||0) + points;
  p.xp = Math.max(0,Number(p.xp)||0) + points;
  let leveledUp = false;
  while(p.xp>=xpRequired(p.level)){
    p.xp -= xpRequired(p.level);
    p.level += 1;
    leveledUp = true;
  }
  touchActiveDay();
  logHistory();
  if(!silent){
    showToast(`+${points} XP`,'xp');
    if(leveledUp) showToast(`LEVEL UP! Sekarang Level ${p.level} — ${rankForLevel(p.level)}`,'levelup');
  }
  checkAchievements();
  return leveledUp;
}
function removeXP(amount){
  const points = Math.max(0,Number(amount)||0);
  if(points===0) return;
  state.profile.totalXP = Math.max(0,(Number(state.profile.totalXP)||0)-points);
  syncProfileLevelFromTotalXP();
  logHistory();
}
function addSkillXP(skillKey,amount){
  if(!skillKey || !state.skills[skillKey]) return;
  const points = Math.max(0,Number(amount)||0);
  const sk = state.skills[skillKey];
  sk.xp = Math.max(0,Number(sk.xp)||0) + points;
  while(sk.xp>=xpRequired(sk.level)){
    sk.xp -= xpRequired(sk.level);
    sk.level += 1;
  }
}
function removeSkillXP(skillKey,amount){
  if(!skillKey || !state.skills[skillKey]) return;
  const sk = state.skills[skillKey];
  const totalBefore = Math.max(0,Number(sk.xp)||0);
  // Include all completed lower levels so an undone reward cannot leave an invalid level.
  let totalSkillXP = totalBefore;
  for(let level=1;level<Math.max(1,Number(sk.level)||1);level++) totalSkillXP += xpRequired(level);
  totalSkillXP = Math.max(0,totalSkillXP-Math.max(0,Number(amount)||0));
  let level = 1;
  while(totalSkillXP>=xpRequired(level) && level<10000){
    totalSkillXP -= xpRequired(level);
    level++;
  }
  sk.level = level;
  sk.xp = totalSkillXP;
}

/* ---------- 4. ACTIVE DAYS & XP HISTORY ---------- */
function touchActiveDay(){
  if(!state.stats) state.stats = defaultState().stats;
  const today = todayStr();
  const last = state.stats.lastActiveDate;
  if(last===today) return;

  state.stats.activeDays = Math.max(0,Number(state.stats.activeDays)||0) + 1;
  if(last && daysBetweenDateKeys(today,last)===1){
    state.stats.currentStreak = Math.max(0,Number(state.stats.currentStreak)||0) + 1;
  }else{
    state.stats.currentStreak = 1;
  }
  state.stats.longestStreak = Math.max(
    Number(state.stats.longestStreak)||0,
    Number(state.stats.currentStreak)||0
  );
  state.stats.lastActiveDate = today;
}
function logHistory(){
  if(!Array.isArray(state.history)) state.history = [];
  const today = todayStr();
  const last = state.history[state.history.length-1];
  if(last && last.date===today){
    last.totalXP = state.profile.totalXP;
  }else{
    state.history.push({date:today,totalXP:state.profile.totalXP});
  }
  if(state.history.length>90) state.history = state.history.slice(-90);
}

/* ---------- 5. ACHIEVEMENTS ---------- */
const ACHIEVEMENT_DEFS = [
  {id:'first_book',name:'First Book',icon:'📖',desc:'Selesaikan buku pertama',test:s=>s.books.filter(b=>b.status==='Selesai').length>=1},
  {id:'books_10',name:'10 Books',icon:'📚',desc:'Selesaikan 10 buku',test:s=>s.books.filter(b=>b.status==='Selesai').length>=10},
  {id:'books_50',name:'50 Books',icon:'🏛️',desc:'Selesaikan 50 buku',test:s=>s.books.filter(b=>b.status==='Selesai').length>=50},
  {id:'books_100',name:'100 Books',icon:'👑',desc:'Selesaikan 100 buku',test:s=>s.books.filter(b=>b.status==='Selesai').length>=100},
  {id:'first_quest',name:'First Quest',icon:'⚔️',desc:'Selesaikan mission pertama',test:s=>s.stats.missionCompletions>=1},
  {id:'level_10',name:'Level 10',icon:'🔥',desc:'Capai level 10',test:s=>s.profile.level>=10},
  {id:'level_25',name:'Level 25',icon:'🌟',desc:'Capai level 25',test:s=>s.profile.level>=25},
  {id:'level_50',name:'Level 50',icon:'💎',desc:'Capai level 50',test:s=>s.profile.level>=50},
  {id:'level_100',name:'Level 100',icon:'🏆',desc:'Capai level 100',test:s=>s.profile.level>=100},
  {id:'streak_30',name:'30 Days Streak',icon:'📅',desc:'30 hari aktif berturut-turut',test:s=>s.stats.currentStreak>=30},
  {id:'streak_100',name:'100 Days Streak',icon:'🗓️',desc:'100 hari aktif berturut-turut',test:s=>s.stats.currentStreak>=100},
  {id:'streak_365',name:'365 Days Streak',icon:'🎖️',desc:'365 hari aktif berturut-turut',test:s=>s.stats.currentStreak>=365},
  {id:'first_project',name:'First Project',icon:'🛠️',desc:'Buat project pertama',test:s=>s.projects.length>=1},
  {id:'first_trade',name:'First Trade',icon:'📈',desc:'Catat trade pertama',test:s=>s.trades.length>=1}
];
function checkAchievements(){
  if(!isPlainObject(state.achievements)) state.achievements = {};
  const newlyUnlocked = [];
  ACHIEVEMENT_DEFS.forEach(def=>{
    if(!state.achievements[def.id] && def.test(state)){
      state.achievements[def.id] = {unlocked:true,date:todayStr()};
      newlyUnlocked.push(def);
    }
  });
  newlyUnlocked.forEach(def=>showToast(`Achievement Unlocked: ${def.name}`,'ach'));
  return newlyUnlocked;
}
