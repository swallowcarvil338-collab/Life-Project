function formatUsdSigned(value){
  const amount = Number(value);
  if(!Number.isFinite(amount)) return '—';
  const sign = amount>0?'+':amount<0?'-':'';
  return `${sign}$${Math.abs(amount).toFixed(2)}`;
}

function renderTrades(){
  const table = document.getElementById('tradeTable');
  if(state.trades.length===0){
    table.innerHTML = `<tbody><tr><td style="white-space:normal;padding:24px;text-align:center;" colspan="13">
      <div class="big" style="font-size:32px;">📈</div>Belum ada trade. Tambahkan entri jurnal pertamamu.
    </td></tr></tbody>`;
    drawTradeEquityChart();
    return;
  }
  const sorted = [...state.trades].reverse().sort((a,b)=> (b.date||'').localeCompare(a.date||''));
  const rows = sorted.map(t=>{
    const net = (parseFloat(t.pipsProfit)||0) - (parseFloat(t.pipsLoss)||0);
    return `<tr>
      <td>${t.date||'-'}</td>
      <td><b>${escapeHtml(t.pair)}</b></td>
      <td>${t.bias||'-'}</td>
      <td>${t.lot!=null && t.lot!=='' ? Number(t.lot).toString() : '—'}</td>
      <td class="${t.netUsd==null || t.netUsd==='' ? '' : Number(t.netUsd)>=0?'net-pos':'net-neg'}">${t.netUsd==null || t.netUsd==='' ? '—' : formatUsdSigned(t.netUsd)}</td>
      <td>${t.entry??'-'}</td>
      <td>${t.exit??'-'}</td>
      <td>${t.rr??'-'}</td>
      <td>${escapeHtml(t.method||'-')}</td>
      <td class="${net>=0?'net-pos':'net-neg'}">${net>=0?'+':''}${net.toFixed(1)} pips</td>
      <td>${escapeHtml(t.emotion||'-')}</td>
      <td style="white-space:normal;min-width:180px;">${escapeHtml(t.evaluation||'-')}</td>
      <td>
        <div class="mission-actions">
          <button class="btn-icon" onclick="openTradeModal('${t.id}')">✎</button>
          <button class="btn-icon" onclick="deleteTrade('${t.id}')">🗑</button>
        </div>
      </td>
    </tr>`;
  }).join('');
  table.innerHTML = `
    <thead><tr>
      <th>Tanggal</th><th>Pair</th><th>Bias</th><th>Lot</th><th>Net (USD)</th><th>Entry</th><th>Exit</th><th>RR</th><th>Metode</th><th>Net (pips)</th><th>Emosi</th><th>Evaluasi</th><th>Aksi</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  `;
  drawTradeEquityChart();
}
function deleteTrade(id){
  if(!confirm('Hapus trade ini?')) return;
  state.trades = state.trades.filter(t=>t.id!==id);
  saveAndRenderAll();
}

/* ---------- 10b. TRADING PLAN ---------- */
function renderTradingPlan(){
  const card = document.getElementById('tradingPlanCard');
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
      <div class="card-title" style="font-size:16px;">Trading Plan</div>
      <button class="btn btn-outline btn-sm" onclick="openTradingPlanModal()">✎ Edit</button>
    </div>
    <div class="muted" style="font-size:13px;white-space:pre-wrap;">${state.tradingPlan?escapeHtml(state.tradingPlan):'Belum diisi. Tulis aturan/rencana trading kamu sendiri di sini — kapan entry, kapan skip, batas risiko harian, dll.'}</div>
  `;
}
function openTradingPlanModal(){
  openModal(`
    <div class="modal-head"><h3>Edit Trading Plan</h3><button class="modal-close" onclick="closeModal()">×</button></div>
    <div class="field"><textarea id="f_tradingplan" style="min-height:220px;">${escapeHtml(state.tradingPlan||'')}</textarea></div>
    <div class="modal-footer">
      <button class="btn btn-outline" onclick="closeModal()">Batal</button>
      <button class="btn btn-primary" onclick="saveTradingPlan()">Simpan</button>
    </div>
  `);
}
function saveTradingPlan(){
  state.tradingPlan = document.getElementById('f_tradingplan').value.trim();
  closeModal(); saveAndRenderAll();
}

/* ---------- 10c. TRADING STATISTICS ---------- */
function computeTradeStats(){
  const sorted = [...state.trades].sort((a,b)=>(a.date||'').localeCompare(b.date||''));
  const results = sorted.map(trade=>(parseFloat(trade.pipsProfit)||0)-(parseFloat(trade.pipsLoss)||0));
  const usdResults = sorted
    .filter(trade=>trade.netUsd!==null && trade.netUsd!==undefined && trade.netUsd!=='' && Number.isFinite(Number(trade.netUsd)))
    .map(trade=>Number(trade.netUsd));
  const usdWins = usdResults.filter(value=>value>0);
  const usdLosses = usdResults.filter(value=>value<0);
  const netUsd = usdResults.reduce((sum,value)=>sum+value,0);
  const grossProfitUsd = usdWins.reduce((sum,value)=>sum+value,0);
  const grossLossUsd = Math.abs(usdLosses.reduce((sum,value)=>sum+value,0));
  const wins = results.filter(value=>value>0);
  const losses = results.filter(value=>value<0);
  const breakevens = results.filter(value=>value===0).length;
  const total = results.length;
  const decisiveTotal = wins.length + losses.length;
  const wr = decisiveTotal ? Math.round((wins.length/decisiveTotal)*100) : 0;
  const grossProfit = wins.reduce((sum,value)=>sum+value,0);
  const grossLoss = Math.abs(losses.reduce((sum,value)=>sum+value,0));
  const netPips = results.reduce((sum,value)=>sum+value,0);
  const profitFactor = grossLoss>0 ? grossProfit/grossLoss : (grossProfit>0 ? Infinity : 0);

  let currentStreak = 0;
  let currentType = null;
  for(let i=results.length-1;i>=0;i--){
    const type = results[i]>0?'win':(results[i]<0?'loss':null);
    if(type===null) break;
    if(currentType===null) currentType=type;
    if(type!==currentType) break;
    currentStreak++;
  }
  const winStreak = currentType==='win'?currentStreak:0;
  const lossStreak = currentType==='loss'?currentStreak:0;

  let equity = 0;
  let peak = 0;
  let maxDrawdown = 0;
  results.forEach(value=>{
    equity += value;
    peak = Math.max(peak,equity);
    maxDrawdown = Math.max(maxDrawdown,peak-equity);
  });

  const today = todayStr();
  const weekStartStr = shiftDateKey(today,-6);
  const monthStartStr = shiftDateKey(today,-29);
  const weekPips = sorted.filter(t=>(t.date||'')>=weekStartStr && (t.date||'')<=today)
    .reduce((sum,t)=>sum+(parseFloat(t.pipsProfit)||0)-(parseFloat(t.pipsLoss)||0),0);
  const monthPips = sorted.filter(t=>(t.date||'')>=monthStartStr && (t.date||'')<=today)
    .reduce((sum,t)=>sum+(parseFloat(t.pipsProfit)||0)-(parseFloat(t.pipsLoss)||0),0);

  return {
    total,wins:wins.length,losses:losses.length,breakevens,wr,winStreak,lossStreak,
    weekPips,monthPips,netPips,grossProfit,grossLoss,
    usdTradeCount:usdResults.length,netUsd,grossProfitUsd,grossLossUsd,
    profitFactorLabel:Number.isFinite(profitFactor)?profitFactor.toFixed(2):(profitFactor===Infinity?'∞':'—'),
    expectancy:total?netPips/total:0,
    averageWin:wins.length?grossProfit/wins.length:0,
    averageLoss:losses.length?grossLoss/losses.length:0,
    maxDrawdown
  };
}
function renderTradeStats(){
  const s = computeTradeStats();
  const items = [
    {label:'Total Trade',val:s.total},
    {label:'Win Trade',val:s.wins},
    {label:'Loss Trade',val:s.losses},
    {label:'Break Even',val:s.breakevens},
    {label:'Win Rate (W/L)',val:s.wr+'%'},
    {label:'Win Beruntun',val:s.winStreak},
    {label:'Loss Beruntun',val:s.lossStreak},
    {label:'Pips Minggu Ini',val:`${s.weekPips>=0?'+':''}${s.weekPips.toFixed(1)}`},
    {label:'Pips 30 Hari',val:`${s.monthPips>=0?'+':''}${s.monthPips.toFixed(1)}`},
    {label:'Net P/L (USD)',val:s.usdTradeCount?formatUsdSigned(s.netUsd):'—'},
    {label:'Gross Profit (USD)',val:s.usdTradeCount?`$${s.grossProfitUsd.toFixed(2)}`:'—'},
    {label:'Gross Loss (USD)',val:s.usdTradeCount?`-$${s.grossLossUsd.toFixed(2)}`:'—'},
    {label:'Trade dengan P/L USD',val:`${s.usdTradeCount}/${s.total}`},
    {label:'Profit Factor',val:s.profitFactorLabel},
    {label:'Expectancy',val:`${s.expectancy>=0?'+':''}${s.expectancy.toFixed(1)} pips`},
    {label:'Rata-rata Win',val:`+${s.averageWin.toFixed(1)} pips`},
    {label:'Rata-rata Loss',val:`-${s.averageLoss.toFixed(1)} pips`},
    {label:'Max Drawdown',val:`${s.maxDrawdown.toFixed(1)} pips`}
  ];
  document.getElementById('tradeStatsGrid').innerHTML = items.map(item=>`
    <div class="card stat-card"><div class="stat-value" style="font-size:20px;">${item.val}</div><div class="stat-label">${item.label}</div></div>
  `).join('');
}

/* ---------- 11. RENDER: ACHIEVEMENTS ---------- */
function renderAchievements(){
  document.getElementById('achievementGrid').innerHTML = ACHIEVEMENT_DEFS.map(def=>{
    const unlocked = !!state.achievements[def.id];
    return `<div class="card ach-card ${unlocked?'unlocked':''}">
      <div class="ach-icon">${def.icon}</div>
      <div class="ach-name">${def.name}</div>
      <div class="ach-desc">${unlocked ? 'Unlocked · '+state.achievements[def.id].date : def.desc}</div>
    </div>`;
  }).join('');
}

/* ---------- 12. RENDER: STATS ---------- */
function renderStats(){
  const s = state;
  const items = [
    {label:'Hari Aktif', val:s.stats.activeDays},
    {label:'Total XP', val:s.profile.totalXP},
    {label:'Jam Belajar', val:Math.round(s.stats.learningHours)},
    {label:'Jam Membaca', val:Math.round(s.stats.readingHours)},
    {label:'Trade Dicatat', val:s.trades.length},
    {label:'Jumlah Buku', val:s.books.length},
    {label:'Jumlah Quest', val:s.stats.missionCompletions},
    {label:'Jumlah Achievement', val:Object.keys(s.achievements).length},
    {label:'Jumlah Project', val:s.projects.length},
    {label:'Financial Goals', val:s.financeGoals.length},
    {label:'Total Portofolio', val: (typeof fmtIDR==='function'?fmtIDR(s.assetAllocation.reduce((a,x)=>a+(parseFloat(x.value)||0),0)):0)},
    {label:'Rata Skill Lv.', val: Math.round(SKILL_LIST.reduce((a,k)=>a+s.skills[k].level,0)/SKILL_LIST.length)},
    {label:'Character Level', val:s.profile.level},
    {label:'Rank', val:rankForLevel(s.profile.level)},
  ];
  document.getElementById('statsGrid').innerHTML = items.map(i=>`
    <div class="card stat-card"><div class="stat-value">${i.val}</div><div class="stat-label">${i.label}</div></div>
  `).join('');
}



/* ---------- 35. LIFE OVERVIEW ---------- */
function renderLifeOverview(){
  const grid = document.getElementById('lifeOverviewGrid');
  if(!grid) return;

  const stats = state.stats || {};
  const trading = computeTradeStats();
  const finance = computeNetWorthSummary();
  const learningHours = Math.round((Number(stats.learningHours)||0)*10)/10;
  const readingHours = Math.round((Number(stats.readingHours)||0)*10)/10;
  const totalGoals = state.targetGoals.length;
  const completedGoals = state.targetGoals.filter(goal=>goal.done).length;
  const todayMissionTotal = state.missions.length;
  const todayMissionDone = state.missions.filter(isMissionDoneToday).length;

  const cards = [
    {
      label:'Current Streak',value:`${Number(stats.currentStreak)||0} hari`,
      hint:`Rekor terpanjang: ${Number(stats.longestStreak)||0} hari · Total hari aktif: ${Number(stats.activeDays)||0}`
    },
    {
      label:'Kekayaan Bersih',value:fmtIDR(finance.netWorth),
      hint:`Aset ${fmtIDR(finance.totalAssets)} · Kewajiban ${fmtIDR(finance.totalLiabilities)}`
    },
    {
      label:'Trading Win Rate',value:`${trading.wr}%`,
      hint:trading.total?`${trading.wins} win · ${trading.losses} loss · ${trading.breakevens} break even`:'Belum ada trade yang dicatat.'
    },
    {
      label:'Waktu Belajar & Membaca',value:`${(learningHours+readingHours).toFixed(1)} jam`,
      hint:`Belajar ${learningHours.toFixed(1)} jam · Membaca ${readingHours.toFixed(1)} jam`
    },
    {
      label:'Target Tercapai',value:`${completedGoals}/${totalGoals}`,
      hint:totalGoals?`${Math.round((completedGoals/totalGoals)*100)}% dari seluruh target pribadi.`:'Belum ada target pribadi yang dibuat.'
    },
    {
      label:'Mission Hari Ini',value:`${todayMissionDone}/${todayMissionTotal}`,
      hint:todayMissionTotal?`${Math.round((todayMissionDone/todayMissionTotal)*100)}% mission harian selesai.`:'Belum ada mission harian yang dibuat.'
    }
  ];

  grid.innerHTML = cards.map(card=>`
    <div class="card stat-card overview-card">
      <div><div class="stat-label">${card.label}</div><div class="stat-value">${card.value}</div></div>
      <div class="overview-hint">${card.hint}</div>
    </div>
  `).join('');
}
