/* ---------- 30. OVERALL RECAP ---------- */
let recapPeriod = 'week';

function setRecapPeriod(period){
  recapPeriod = period;
  const today = todayStr();
  if(period==='custom'){
    const start = document.getElementById('recapCustomStart');
    const end = document.getElementById('recapCustomEnd');
    if(start && !start.value) start.value = `${today.slice(0,4)}-01-01`;
    if(end && !end.value) end.value = today;
  }
  updateRecapPeriodControls();
  renderRecap();
}

function updateRecapPeriodControls(){
  ['week','month','year','custom'].forEach(period=>{
    const chip = document.getElementById(`recapChip${period[0].toUpperCase()}${period.slice(1)}`);
    if(chip) chip.classList.toggle('active',recapPeriod===period);
  });
  const customRange = document.getElementById('recapCustomRange');
  if(customRange) customRange.style.display = recapPeriod==='custom'?'grid':'none';
}

function applyCustomRecap(){
  const start = document.getElementById('recapCustomStart')?.value || '';
  const end = document.getElementById('recapCustomEnd')?.value || '';
  if(!start || !end){ showToast('Tanggal awal dan akhir wajib dipilih',''); return; }
  if(start>end){ showToast('Tanggal awal tidak boleh melewati tanggal akhir',''); return; }
  recapPeriod = 'custom';
  updateRecapPeriodControls();
  renderRecap();
}

function getRecapRange(){
  const today = todayStr();
  if(recapPeriod==='week') return {start:shiftDateKey(today,-6),end:today,label:'7 hari terakhir'};
  if(recapPeriod==='month') return {start:shiftDateKey(today,-29),end:today,label:'30 hari terakhir'};
  if(recapPeriod==='year') return {start:`${today.slice(0,4)}-01-01`,end:today,label:`Tahun ${today.slice(0,4)}`};
  const start = document.getElementById('recapCustomStart')?.value || '';
  const end = document.getElementById('recapCustomEnd')?.value || '';
  return {start,end,label:'Periode custom'};
}

function xpGainedInRange(startStr,endStr){
  const history = [...(state.history||[])].filter(entry=>entry.date).sort((a,b)=>a.date.localeCompare(b.date));
  if(!history.length) return Number(state.profile.totalXP||0)===0 ? 0 : null;

  const before = history.filter(entry=>entry.date<startStr).slice(-1)[0];
  const during = history.filter(entry=>entry.date<=endStr).slice(-1)[0];
  // The old app only retained 90 daily XP snapshots. If that history was
  // already truncated, do not present a partial annual/custom figure as exact.
  if(!before && history.length>=90) return null;
  if(!during) return history.length>=90 && history[0].date>endStr ? null : 0;
  const baseline = before ? Number(before.totalXP)||0 : 0;
  return (Number(during.totalXP)||0)-baseline;
}

function formatRecapDate(dateKey){
  if(!dateKey) return '—';
  const date = new Date(`${dateKey}T12:00:00`);
  return date.toLocaleDateString('id-ID',{day:'2-digit',month:'short',year:'numeric'});
}

function inclusiveDayCount(startStr,endStr){
  const start = new Date(`${startStr}T00:00:00Z`);
  const end = new Date(`${endStr}T00:00:00Z`);
  return Math.max(1,Math.round((end-start)/86400000)+1);
}

function renderRecap(){
  const grid = document.getElementById('recapCard');
  if(!grid) return;
  const range = getRecapRange();
  const label = document.getElementById('recapPeriodLabel');
  if(!range.start || !range.end || range.start>range.end){
    grid.innerHTML = '';
    if(label) label.textContent = 'Pilih tanggal awal dan akhir yang valid.';
    return;
  }

  const {start:startStr,end:endStr} = range;
  const days = inclusiveDayCount(startStr,endStr);
  if(label) label.textContent = `${range.label}: ${formatRecapDate(startStr)} – ${formatRecapDate(endStr)}`;

  const xpGained = xpGainedInRange(startStr,endStr);
  if(xpGained===null && label){
    label.textContent += ' · XP tidak tersedia penuh karena riwayat lama hanya tersimpan 90 hari.';
  }
  const missionsDone = state.missions.reduce((sum,mission)=>
    sum+(mission.completedDates||[]).filter(date=>date>=startStr && date<=endStr).length,0);
  const booksFinished = state.books.filter(book=>
    book.status==='Selesai' && book.finishDate && book.finishDate>=startStr && book.finishDate<=endStr).length;

  const tradesInPeriod = state.trades.filter(trade=>trade.date>=startStr && trade.date<=endStr);
  const netPips = tradesInPeriod.reduce((sum,trade)=>
    sum+(parseFloat(trade.pipsProfit)||0)-(parseFloat(trade.pipsLoss)||0),0);
  const tradesWithUsd = tradesInPeriod.filter(trade=>
    trade.netUsd!==null && trade.netUsd!==undefined && trade.netUsd!=='' && Number.isFinite(Number(trade.netUsd)));
  const netUsd = tradesWithUsd.reduce((sum,trade)=>sum+Number(trade.netUsd),0);

  const sessionsInPeriod = state.readingSessions.filter(session=>session.date>=startStr && session.date<=endStr);
  const readMinutes = sessionsInPeriod.reduce((sum,session)=>sum+(Number(session.minutes)||0),0);
  const readPages = sessionsInPeriod.reduce((sum,session)=>sum+(Number(session.pages)||0),0);
  const logsFilled = state.dailyLogs.filter(log=>log.date>=startStr && log.date<=endStr).length;
  const goalsAchieved = state.targetGoals.filter(goal=>
    goal.done && goal.doneDate && goal.doneDate>=startStr && goal.doneDate<=endStr).length;

  const cashflowInPeriod = state.cashflow.filter(item=>item.date>=startStr && item.date<=endStr);
  const income = cashflowInPeriod.filter(item=>item.type==='income').reduce((sum,item)=>sum+(parseFloat(item.amount)||0),0);
  const expense = cashflowInPeriod.filter(item=>item.type==='expense').reduce((sum,item)=>sum+(parseFloat(item.amount)||0),0);

  const items = [
    {label:'XP Diperoleh',val:xpGained===null?'—':xpGained>=0?`+${xpGained}`:xpGained},
    {label:'Mission Selesai',val:missionsDone},
    {label:'Buku Selesai',val:booksFinished},
    {label:'Trading (pips)',val:`${netPips>=0?'+':''}${netPips.toFixed(1)}`},
    {label:'Trading (USD)',val:tradesWithUsd.length?formatUsdSigned(netUsd):'—'},
    {label:'Jumlah Trade',val:tradesInPeriod.length},
    {label:'Menit Membaca',val:readMinutes},
    {label:'Halaman Dibaca',val:readPages},
    {label:'Evaluasi Harian Terisi',val:`${logsFilled}/${days}`},
    {label:'Tujuan Tercapai',val:goalsAchieved},
    {label:'Pemasukan',val:fmtIDR(income)},
    {label:'Pengeluaran',val:fmtIDR(expense)},
    {label:'Selisih (Saldo)',val:fmtIDR(income-expense)},
  ];
  grid.innerHTML = items.map(item=>`
    <div class="card stat-card"><div class="stat-value">${item.val}</div><div class="stat-label">${item.label}</div></div>
  `).join('');
}

// Set up the date controls and default view when this script is loaded.
(function initRecapControls(){
  const today = todayStr();
  const start = document.getElementById('recapCustomStart');
  const end = document.getElementById('recapCustomEnd');
  if(start && !start.value) start.value = `${today.slice(0,4)}-01-01`;
  if(end && !end.value) end.value = today;
  updateRecapPeriodControls();
})();
