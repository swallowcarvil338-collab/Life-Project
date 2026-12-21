/* ---------- 21. MASTER RENDER ---------- */
function renderAll(){
  renderProfile();
  renderContactLinks();
  renderMissionFilters();
  renderMissions();
  renderMissionStreak();
  renderLearningTimer();
  renderTargetGoals();
  renderProjects();
  renderReadingTracker();
  renderBooks();
  renderTrades();
  renderTradeStats();
  renderTradingPlan();
  renderFinance();
  renderCashflow();
  renderDailyLog();
  renderNotes();
  renderAchievements();
  renderStats();
  renderRecap();
  renderLifeOverview();
  renderChartTabs();
  drawChart();
}
function saveAndRenderAll(){
  const saved = saveState();
  renderAll();
  if(!saved) showToast('Data belum tersimpan. Periksa ruang penyimpanan browser.','');
}

/* ---------- 23. EXPORT / IMPORT / RESET ---------- */
function exportData(){
  const blob = new Blob([JSON.stringify(state,null,2)],{type:'application/json'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `project21-backup-${todayStr()}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  showToast('Data berhasil di-export','');
}

const importInput = document.getElementById('importFile');
if(importInput){
  importInput.addEventListener('change',function(event){
    const file = event.target.files && event.target.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = function(loadEvent){
      const previousState = state;
      try{
        const parsed = JSON.parse(loadEvent.target.result);
        const importedState = normalizeState(parsed);
        if(!backupCurrentState()){
          throw new Error('Backup data saat ini gagal dibuat. Import dibatalkan demi keamanan.');
        }
        state = importedState;
        if(!saveState()){
          state = previousState;
          throw new Error('Data hasil import tidak dapat disimpan. Data sebelumnya dipulihkan di aplikasi.');
        }
        renderAll();
        showToast('Data berhasil di-import dan disesuaikan dengan versi aplikasi.','');
      }catch(error){
        state = previousState;
        console.error('Import failed:',error);
        showToast(error.message || 'File tidak valid. Data lama tidak diubah.','');
      }
    };
    reader.onerror = function(){ showToast('File gagal dibaca. Data lama tidak diubah.',''); };
    reader.readAsText(file);
    event.target.value = '';
  });
}

function confirmReset(){
  if(!confirm('Reset seluruh data PROJECT 21? Tindakan ini tidak dapat dibatalkan. Disarankan export data terlebih dahulu.')) return;
  if(!confirm('Konfirmasi sekali lagi: hapus SEMUA data?')) return;
  if(!backupCurrentState('project21_pre_reset_backup_v1')){
    showToast('Backup gagal dibuat. Reset dibatalkan demi keamanan.','');
    return;
  }
  state = defaultState();
  touchActiveDay();
  saveAndRenderAll();
  showToast('Data telah direset. Backup sebelumnya tersimpan di browser.','');
}

/* ---------- 24. INIT ---------- */
touchActiveDay();
saveAndRenderAll();
renderBiasCard();
if(storageLoadError){
  showToast('Data lama tidak terbaca. Salinan pemulihan disimpan di browser bila memungkinkan.','');
}
