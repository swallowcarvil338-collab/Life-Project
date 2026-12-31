/* ---------- 34. XAUUSD MULTI-TIMEFRAME BIAS ---------- */
const BIAS_TIMEFRAMES = ['H1','H4','D1'];
let biasDataCache = null;
let selectedBiasTimeframe = 'H4';

try{
  const savedTimeframe = localStorage.getItem('project21_bias_timeframe');
  if(BIAS_TIMEFRAMES.includes(savedTimeframe)) selectedBiasTimeframe = savedTimeframe;
}catch(e){}

function changeBiasTimeframe(timeframe){
  if(!BIAS_TIMEFRAMES.includes(timeframe)) return;
  selectedBiasTimeframe = timeframe;
  try{ localStorage.setItem('project21_bias_timeframe',timeframe); }catch(e){}
  paintBiasCard();
}

function paintBiasCard(){
  const card = document.getElementById('biasCard');
  if(!card) return;
  const data = biasDataCache;
  const timeframeData = data && data.timeframes
    ? data.timeframes[selectedBiasTimeframe]
    : (selectedBiasTimeframe==='D1' && data && data.bias ? data : null);

  const options = [
    ['H1','H1'],['H4','H4'],['D1','Daily']
  ].map(([value,label])=>`<option value="${value}" ${selectedBiasTimeframe===value?'selected':''}>${label}</option>`).join('');
  const header = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px;">
      <div class="card-title" style="font-size:16px;margin:0;">XAUUSD Market Bias</div>
      <select aria-label="Bias timeframe" style="width:auto;min-width:105px;padding:8px 12px;" onchange="changeBiasTimeframe(this.value)">${options}</select>
    </div>`;

  if(!timeframeData || !timeframeData.bias){
    card.innerHTML = header + `<div class="muted">Data bias ${selectedBiasTimeframe} belum tersedia. Menunggu pembaruan otomatis.</div>`;
    return;
  }

  const colorMap = {Bullish:'var(--success)',Bearish:'var(--danger)','No Bias':'var(--text2)'};
  const color = colorMap[timeframeData.bias] || 'var(--text)';
  const updated = timeframeData.updated_at || data.updated_at;
  const updatedLabel = updated ? new Date(updated).toLocaleString('id-ID') : '';
  card.innerHTML = `
    ${header}
    <div class="muted" style="font-size:13px;margin-bottom:4px;">${escapeHtml(timeframeData.label||`Bias ${selectedBiasTimeframe}`)}</div>
    <div style="font-size:26px;font-weight:800;color:${color};margin:6px 0;">${escapeHtml(timeframeData.bias)}</div>
    ${timeframeData.reason?`<div class="muted" style="font-size:12px;">${escapeHtml(timeframeData.reason)}</div>`:''}
    ${updatedLabel?`<div class="muted" style="font-size:11px;margin-top:10px;">Update data: ${escapeHtml(updatedLabel)}</div>`:''}
  `;
}

async function renderBiasCard(){
  const card = document.getElementById('biasCard');
  if(!card) return;
  card.innerHTML = `<div class="muted">Memuat market bias...</div>`;
  try{
    const response = await fetch('bias.json',{cache:'no-store'});
    if(!response.ok) throw new Error('bias.json not found');
    biasDataCache = await response.json();
    paintBiasCard();
  }catch(error){
    card.innerHTML = `<div class="card-title" style="font-size:16px;">XAUUSD Market Bias</div><div class="muted">Data bias belum tersedia.</div>`;
  }
}
