/**
 * Aplikasi Manajemen Uang Saku Sanlat — Web Bendahara
 * Arsitektur modular vanilla JS: State -> Kalkulasi -> Render -> Export/Import & Sync
 */

/* ==========================================================================
   1. CONSTANTS & DEFAULT SEED
   ========================================================================== */
const STORAGE_KEY = 'sanlat_uang_saku_v1';
const GSHEET_URL_KEY = 'sanlat_gsheet_webhook_url';
const THEME_KEY = 'sanlat_theme_v1';
const DEFAULT_ROW_COUNT = 20;
const DEFAULT_PERIODS = ['Hari 1', 'Hari 2', 'Sesi Pagi', 'Sesi Sore'];

/** Membuat slot baris kosong default 1..count */
function createEmptyRows(count = DEFAULT_ROW_COUNT) {
  return Array.from({ length: count }, (_, idx) => ({
    no: idx + 1,
    tanggal: '',
    keterangan: '',
    pemasukan: 0,
    pengeluaran: 0,
    periode: DEFAULT_PERIODS[0]
  }));
}

/** Seed awal: 20 peserta (No. 1-20), dengan contoh transaksi pada Peserta 1 */
function createSeedData() {
  const participants = Array.from({ length: 20 }, (_, idx) => {
    const no = idx + 1;
    const rows = createEmptyRows(DEFAULT_ROW_COUNT);

    if (no === 1) {
      rows[0] = {
        no: 1,
        tanggal: '2026-06-22',
        keterangan: 'Uang Saku Awal & Jajan',
        pemasukan: 10000,
        pengeluaran: 1000,
        periode: 'Hari 1'
      };
      rows[1] = {
        no: 2,
        tanggal: '2026-06-22',
        keterangan: 'Jajan Sore',
        pemasukan: 0,
        pengeluaran: 2000,
        periode: 'Hari 1'
      };
    }

    return {
      id: `p-${no}`,
      no,
      name: `Peserta ${no}`,
      archived: false,
      rows
    };
  });

  return {
    periods: [...DEFAULT_PERIODS],
    participants,
    selectedParticipantId: 'p-1',
    activeFilter: 'all', // all | active | archived | minus
    activePeriodView: 'ALL' // ALL | nama periode
  };
}

/* ==========================================================================
   2. STATE MANAGEMENT & LOCALSTORAGE
   ========================================================================== */
let state = loadState();
let editingRowNo = null; // Menyimpan nomor baris yang sedang diedit
let participantModalMode = 'add'; // 'add' | 'edit'

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeedData();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.participants) || parsed.participants.length === 0) {
      return createSeedData();
    }
    if (!Array.isArray(parsed.periods) || parsed.periods.length === 0) {
      parsed.periods = [...DEFAULT_PERIODS];
    }
    return parsed;
  } catch (err) {
    console.warn('Gagal membaca localStorage, memakai seed awal:', err);
    return createSeedData();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  const pill = document.getElementById('saveStatus');
  if (pill) {
    pill.textContent = '● Tersimpan';
  }
}

/* ==========================================================================
   3. CALCULATION & FORMATTING HELPERS
   ========================================================================== */
function formatRupiah(amount) {
  const num = Number(amount) || 0;
  const absFormatted = Math.abs(num).toLocaleString('id-ID');
  return num < 0 ? `-Rp ${absFormatted}` : `Rp ${absFormatted}`;
}

function isRowFilled(row) {
  return Boolean(
    (row.tanggal && row.tanggal.trim() !== '') ||
    (row.keterangan && row.keterangan.trim() !== '') ||
    Number(row.pemasukan) > 0 ||
    Number(row.pengeluaran) > 0
  );
}

/**
 * Menghitung saldo berjalan (kolom UANG) sesuai rumus Excel:
 * - Baris 1: PEMASUKAN - PENGELUARAN
 * - Baris berikutnya: saldo_sebelumnya + PEMASUKAN - PENGELUARAN
 */
function computeParticipantLedger(participant) {
  let running = 0;
  let totalIn = 0;
  let totalOut = 0;
  let lastFilledIndex = -1;

  const computedRows = participant.rows.map((row, idx) => {
    const pemasukan = Number(row.pemasukan) || 0;
    const pengeluaran = Number(row.pengeluaran) || 0;
    running = (idx === 0 ? 0 : running) + pemasukan - pengeluaran;
    totalIn += pemasukan;
    totalOut += pengeluaran;
    const filled = isRowFilled(row);
    if (filled) lastFilledIndex = idx;

    return {
      ...row,
      no: idx + 1,
      pemasukan,
      pengeluaran,
      uang: running,
      filled
    };
  });

  return {
    rows: computedRows,
    totalIn,
    totalOut,
    balance: running,
    isMinus: running < 0,
    lastFilledIndex
  };
}

/** Rekap otomatis per periode/sesi untuk satu peserta atau seluruh peserta */
function computePeriodRecap(participantsList) {
  const map = {};
  state.periods.forEach((p) => {
    map[p] = { pemasukan: 0, pengeluaran: 0, net: 0 };
  });

  participantsList.forEach((participant) => {
    participant.rows.forEach((row) => {
      if (!isRowFilled(row)) return;
      const pName = row.periode || state.periods[0] || 'Umum';
      if (!map[pName]) {
        map[pName] = { pemasukan: 0, pengeluaran: 0, net: 0 };
      }
      const inc = Number(row.pemasukan) || 0;
      const out = Number(row.pengeluaran) || 0;
      map[pName].pemasukan += inc;
      map[pName].pengeluaran += out;
      map[pName].net += inc - out;
    });
  });

  return map;
}

function getSelectedParticipant() {
  let found = state.participants.find((p) => p.id === state.selectedParticipantId);
  if (!found && state.participants.length > 0) {
    found = state.participants[0];
    state.selectedParticipantId = found.id;
  }
  return found;
}

function getNextEmptyRowNo(participant) {
  const emptyRow = participant.rows.find((r) => !isRowFilled(r));
  return emptyRow ? emptyRow.no : participant.rows.length + 1;
}

function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 2800);
}

/* ==========================================================================
   4. PARTICIPANT & PERIOD CRUD
   ========================================================================== */
function sortParticipants() {
  state.participants.sort((a, b) => a.no - b.no);
}

function addOrUpdateParticipant(no, name) {
  const num = Number(no);
  const cleanName = name.trim();
  if (!num || num < 1 || !cleanName) return;

  if (participantModalMode === 'add') {
    const duplicate = state.participants.some((p) => p.no === num);
    if (duplicate) {
      alert(`Nomor peserta ${num} sudah digunakan. Gunakan nomor lain untuk menghindari duplikasi.`);
      return false;
    }
    const newPart = {
      id: `p-${Date.now()}-${num}`,
      no: num,
      name: cleanName,
      archived: false,
      rows: createEmptyRows(DEFAULT_ROW_COUNT)
    };
    state.participants.push(newPart);
    sortParticipants();
    state.selectedParticipantId = newPart.id;
    showToast(`Peserta #${num} (${cleanName}) ditambahkan.`);
  } else {
    const current = getSelectedParticipant();
    if (!current) return false;
    const duplicate = state.participants.some((p) => p.no === num && p.id !== current.id);
    if (duplicate) {
      alert(`Nomor peserta ${num} sudah dipakai peserta lain.`);
      return false;
    }
    current.no = num;
    current.name = cleanName;
    sortParticipants();
    showToast(`Data peserta #${num} diperbarui.`);
  }

  saveState();
  renderAll();
  return true;
}

function toggleArchiveSelected() {
  const p = getSelectedParticipant();
  if (!p) return;
  p.archived = !p.archived;
  saveState();
  renderAll();
  showToast(p.archived ? `${p.name} dipindahkan ke Arsip.` : `${p.name} dipulihkan ke Aktif.`);
}

function addPeriod(name) {
  const clean = name.trim();
  if (!clean) return;
  if (state.periods.includes(clean)) {
    showToast('Nama sesi sudah ada.');
    return;
  }
  state.periods.push(clean);
  saveState();
  renderAll();
  renderPeriodManageList();
  showToast(`Sesi "${clean}" ditambahkan.`);
}

function deletePeriod(name) {
  if (state.periods.length <= 1) {
    alert('Minimal harus ada 1 periode/sesi aktif.');
    return;
  }
  state.periods = state.periods.filter((p) => p !== name);
  if (state.activePeriodView === name) {
    state.activePeriodView = 'ALL';
  }
  saveState();
  renderAll();
  renderPeriodManageList();
}

/* ==========================================================================
   5. TRANSACTION CRUD & RUNNING BALANCE
   ========================================================================== */
function ensureRowCapacity(participant, targetRowNo) {
  while (participant.rows.length < targetRowNo) {
    participant.rows.push({
      no: participant.rows.length + 1,
      tanggal: '',
      keterangan: '',
      pemasukan: 0,
      pengeluaran: 0,
      periode: state.periods[0] || 'Hari 1'
    });
  }
}

function saveTransactionFromForm(e) {
  e.preventDefault();
  const partId = document.getElementById('txParticipant').value;
  const periode = document.getElementById('txPeriod').value;
  const rowNo = parseInt(document.getElementById('txRowNo').value, 10);
  const tanggal = document.getElementById('txDate').value;
  const keterangan = document.getElementById('txDesc').value.trim();
  const pemasukan = Math.max(0, Number(document.getElementById('txIn').value) || 0);
  const pengeluaran = Math.max(0, Number(document.getElementById('txOut').value) || 0);

  const participant = state.participants.find((p) => p.id === partId);
  if (!participant || !rowNo || rowNo < 1) return;

  ensureRowCapacity(participant, rowNo);
  participant.rows[rowNo - 1] = {
    no: rowNo,
    tanggal,
    keterangan,
    pemasukan,
    pengeluaran,
    periode
  };

  state.selectedParticipantId = participant.id;
  resetFormEditMode(participant);
  saveState();
  renderAll();
  showToast(`Baris #${rowNo} (${participant.name}) tersimpan.`);
}

function selectRowForEdit(rowNo) {
  const participant = getSelectedParticipant();
  if (!participant) return;
  const row = participant.rows[rowNo - 1];
  if (!row) return;

  editingRowNo = rowNo;
  document.getElementById('txParticipant').value = participant.id;
  document.getElementById('txPeriod').value = row.periode || state.periods[0];
  document.getElementById('txRowNo').value = row.no;
  document.getElementById('txDate').value = row.tanggal || new Date().toISOString().slice(0, 10);
  document.getElementById('txDesc').value = row.keterangan || '';
  document.getElementById('txIn').value = row.pemasukan || '';
  document.getElementById('txOut').value = row.pengeluaran || '';

  document.getElementById('editingBadge').classList.remove('hidden');
  document.getElementById('btnCancelEdit').classList.remove('hidden');
  document.getElementById('btnDeleteTx').classList.remove('hidden');
  document.getElementById('btnSaveTx').textContent = `Update Baris #${rowNo}`;

  renderLedgerTable();
}

function clearEditingRow() {
  if (!editingRowNo) return;
  const participant = getSelectedParticipant();
  if (!participant) return;
  const idx = editingRowNo - 1;
  if (participant.rows[idx]) {
    participant.rows[idx] = {
      no: editingRowNo,
      tanggal: '',
      keterangan: '',
      pemasukan: 0,
      pengeluaran: 0,
      periode: state.periods[0] || 'Hari 1'
    };
  }
  const clearedNo = editingRowNo;
  resetFormEditMode(participant);
  saveState();
  renderAll();
  showToast(`Baris #${clearedNo} dikosongkan & saldo dihitung ulang.`);
}

function resetFormEditMode(participant = getSelectedParticipant()) {
  editingRowNo = null;
  document.getElementById('editingBadge').classList.add('hidden');
  document.getElementById('btnCancelEdit').classList.add('hidden');
  document.getElementById('btnDeleteTx').classList.add('hidden');
  document.getElementById('btnSaveTx').textContent = 'Simpan Transaksi';
  document.getElementById('txDesc').value = '';
  document.getElementById('txIn').value = '';
  document.getElementById('txOut').value = '';
  if (participant) {
    document.getElementById('txParticipant').value = participant.id;
    document.getElementById('txRowNo').value = getNextEmptyRowNo(participant);
  }
  if (!document.getElementById('txDate').value) {
    document.getElementById('txDate').value = new Date().toISOString().slice(0, 10);
  }
}

/* ==========================================================================
   6. RENDERING (Dashboard, Navigation, Buku Saku, Period Recap)
   ========================================================================== */
function renderAll() {
  renderDashboard();
  renderNavigation();
  renderFormDropdowns();
  renderLedger();
  renderPeriodRecap();
}

function renderDashboard() {
  let totalIn = 0;
  let totalOut = 0;
  let totalBalance = 0;
  let activeCount = 0;
  let archivedCount = 0;
  let minusCount = 0;

  state.participants.forEach((p) => {
    const summary = computeParticipantLedger(p);
    totalIn += summary.totalIn;
    totalOut += summary.totalOut;
    totalBalance += summary.balance;
    if (p.archived) archivedCount += 1;
    else activeCount += 1;
    if (summary.isMinus) minusCount += 1;
  });

  document.getElementById('dashTotalIn').textContent = formatRupiah(totalIn);
  document.getElementById('dashTotalOut').textContent = formatRupiah(totalOut);
  const balEl = document.getElementById('dashTotalBalance');
  balEl.textContent = formatRupiah(totalBalance);
  balEl.classList.toggle('text-rose', totalBalance < 0);

  document.getElementById('dashParticipantCount').textContent = `${activeCount} / ${archivedCount}`;
  document.getElementById('dashMinusCount').textContent = String(minusCount);
}

function getFilteredParticipants() {
  const query = document.getElementById('searchParticipant').value.trim().toLowerCase();
  return state.participants.filter((p) => {
    const ledger = computeParticipantLedger(p);
    if (state.activeFilter === 'active' && p.archived) return false;
    if (state.activeFilter === 'archived' && !p.archived) return false;
    if (state.activeFilter === 'minus' && !ledger.isMinus) return false;

    if (query) {
      const matchName = p.name.toLowerCase().includes(query);
      const matchNo = String(p.no).includes(query);
      return matchName || matchNo;
    }
    return true;
  });
}

function renderNavigation() {
  const filtered = getFilteredParticipants();
  const selectEl = document.getElementById('selectParticipant');
  const chipsEl = document.getElementById('participantChips');

  // Update dropdown nomor 1..20+
  selectEl.innerHTML = '';
  state.participants.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    const statusTag = p.archived ? ' [Arsip]' : '';
    opt.textContent = `${p.no}. ${p.name}${statusTag}`;
    if (p.id === state.selectedParticipantId) opt.selected = true;
    selectEl.appendChild(opt);
  });

  // Update filter pills active state
  document.querySelectorAll('.filter-pills .pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.filter === state.activeFilter);
  });

  // Render chip navigasi cepat
  chipsEl.innerHTML = '';
  if (filtered.length === 0) {
    chipsEl.innerHTML = '<span class="muted">Tidak ada peserta yang cocok dengan filter.</span>';
    return;
  }

  filtered.forEach((p) => {
    const ledger = computeParticipantLedger(p);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'p-chip';
    if (p.id === state.selectedParticipantId) btn.classList.add('active');
    if (ledger.isMinus) btn.classList.add('is-minus');
    if (p.archived) btn.classList.add('is-archived');

    btn.innerHTML = `<span class="p-chip-name">#${p.no} ${escapeHtml(p.name)}</span><span class="p-chip-bal">${formatRupiah(ledger.balance)}</span>`;
    btn.addEventListener('click', () => {
      state.selectedParticipantId = p.id;
      resetFormEditMode(p);
      renderAll();
    });
    chipsEl.appendChild(btn);
  });
}

function renderFormDropdowns() {
  const partSelect = document.getElementById('txParticipant');
  const periodSelect = document.getElementById('txPeriod');
  const currentPartVal = state.selectedParticipantId;
  const currentPeriodVal = periodSelect.value;

  partSelect.innerHTML = '';
  state.participants.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `${p.no}. ${p.name}${p.archived ? ' (Arsip)' : ''}`;
    partSelect.appendChild(opt);
  });
  partSelect.value = currentPartVal;

  periodSelect.innerHTML = '';
  state.periods.forEach((per) => {
    const opt = document.createElement('option');
    opt.value = per;
    opt.textContent = per;
    periodSelect.appendChild(opt);
  });
  if (state.periods.includes(currentPeriodVal)) {
    periodSelect.value = currentPeriodVal;
  }

  if (!editingRowNo) {
    const p = getSelectedParticipant();
    if (p) document.getElementById('txRowNo').value = getNextEmptyRowNo(p);
  }
}

function renderLedger() {
  const participant = getSelectedParticipant();
  if (!participant) return;
  const ledger = computeParticipantLedger(participant);

  // Header NAMA :
  document.getElementById('ledgerParticipantName').textContent = participant.name;
  document.getElementById('ledgerParticipantNo').textContent = `No. ${participant.no}`;

  const statusBadge = document.getElementById('ledgerStatusBadge');
  statusBadge.className = 'badge ' + (participant.archived ? 'badge-archived' : 'badge-active');
  statusBadge.textContent = participant.archived ? 'Arsip' : 'Aktif';

  const btnArchive = document.getElementById('btnToggleArchive');
  btnArchive.textContent = participant.archived ? 'Pulihkan' : 'Arsipkan';

  const periodLabel = state.activePeriodView === 'ALL' ? 'Semua sesi' : `Sesi: ${state.activePeriodView}`;
  document.getElementById('ledgerPeriodSummary').textContent =
    `${periodLabel} • ${participant.rows.length} slot baris`;

  // Alert Banners (Arsip & Saldo Minus)
  const alertsEl = document.getElementById('ledgerAlerts');
  alertsEl.innerHTML = '';
  if (participant.archived) {
    const div = document.createElement('div');
    div.className = 'alert-banner alert-archived';
    div.innerHTML = `
      <span>Peserta ini berstatus <strong>Arsip</strong> (pulang lebih awal / selesai). Riwayat tetap tersimpan utuh.</span>
      <button type="button" class="btn btn-sm btn-outline" id="bannerRestoreBtn">Pulihkan ke Aktif</button>
    `;
    alertsEl.appendChild(div);
    div.querySelector('#bannerRestoreBtn').addEventListener('click', toggleArchiveSelected);
  }
  if (ledger.isMinus) {
    const div = document.createElement('div');
    div.className = 'alert-banner alert-minus';
    div.innerHTML = `<span>⚠ Perhatian: Saldo peserta minus / ada tunggakan sebesar <strong>${formatRupiah(ledger.balance)}</strong>.</span>`;
    alertsEl.appendChild(div);
  }

  // Period View Tabs
  const tabsEl = document.getElementById('ledgerPeriodTabs');
  tabsEl.innerHTML = '';
  ['ALL', ...state.periods].forEach((per) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'period-tab' + (state.activePeriodView === per ? ' active' : '');
    btn.textContent = per === 'ALL' ? 'Semua Sesi' : per;
    btn.addEventListener('click', () => {
      state.activePeriodView = per;
      renderLedger();
    });
    tabsEl.appendChild(btn);
  });

  renderLedgerTable(ledger);

  // Totals Footer
  document.getElementById('ledgerTotalIn').textContent = formatRupiah(ledger.totalIn);
  document.getElementById('ledgerTotalOut').textContent = formatRupiah(ledger.totalOut);
  const finalBalEl = document.getElementById('ledgerFinalBalance');
  finalBalEl.textContent = formatRupiah(ledger.balance);
  finalBalEl.classList.toggle('is-negative', ledger.isMinus);
}

function renderLedgerTable(precomputedLedger) {
  const participant = getSelectedParticipant();
  if (!participant) return;
  const ledger = precomputedLedger || computeParticipantLedger(participant);
  const tbody = document.getElementById('ledgerBody');
  tbody.innerHTML = '';

  const rowsToShow = state.activePeriodView === 'ALL'
    ? ledger.rows
    : ledger.rows.filter((r) => r.filled && r.periode === state.activePeriodView);

  if (rowsToShow.length === 0) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td colspan="6" style="text-align:center; padding:18px; color:var(--text-muted);">Belum ada transaksi pada sesi "${escapeHtml(state.activePeriodView)}".</td>`;
    tbody.appendChild(tr);
    return;
  }

  rowsToShow.forEach((row, idx) => {
    const tr = document.createElement('tr');
    if (!row.filled) tr.classList.add('row-empty');
    if (editingRowNo === row.no) tr.classList.add('row-selected');

    const showRunning = row.filled || idx <= ledger.lastFilledIndex;
    const periodBadge = row.filled && row.periode
      ? `<span class="period-tag">${escapeHtml(row.periode)}</span>`
      : '';

    tr.innerHTML = `
      <td class="cell-no">${row.no}</td>
      <td>${row.tanggal ? escapeHtml(row.tanggal) : ''}</td>
      <td>${escapeHtml(row.keterangan || '')}${periodBadge}</td>
      <td class="cell-num">${row.pemasukan ? formatRupiah(row.pemasukan) : ''}</td>
      <td class="cell-num">${row.pengeluaran ? formatRupiah(row.pengeluaran) : ''}</td>
      <td class="cell-balance ${showRunning && row.uang < 0 ? 'is-negative' : ''}">
        ${showRunning ? formatRupiah(row.uang) : ''}
      </td>
    `;

    tr.addEventListener('click', () => selectRowForEdit(row.no));
    tbody.appendChild(tr);
  });
}

function renderPeriodRecap() {
  const participant = getSelectedParticipant();
  const listEl = document.getElementById('periodRecapList');
  listEl.innerHTML = '';
  if (!participant) return;

  document.getElementById('recapScopeLabel').textContent = `No. ${participant.no}`;
  const partMap = computePeriodRecap([participant]);
  const globalMap = computePeriodRecap(state.participants);

  let combinedIn = 0;
  let combinedOut = 0;

  Object.keys(partMap).forEach((pName) => {
    const d = partMap[pName];
    const g = globalMap[pName] || { pemasukan: 0, pengeluaran: 0, net: 0 };
    combinedIn += d.pemasukan;
    combinedOut += d.pengeluaran;

    const item = document.createElement('div');
    item.className = 'recap-item';
    item.innerHTML = `
      <div class="recap-top">
        <span>${escapeHtml(pName)}</span>
        <span class="${d.net < 0 ? 'text-rose' : 'text-emerald'}">${formatRupiah(d.net)}</span>
      </div>
      <div class="recap-nums">
        <span>Masuk: ${formatRupiah(d.pemasukan)}</span>
        <span>Keluar: ${formatRupiah(d.pengeluaran)}</span>
      </div>
      <div class="recap-nums">
        <span>Gabungan semua peserta:</span>
        <strong>${formatRupiah(g.net)}</strong>
      </div>
    `;
    listEl.appendChild(item);
  });

  const combinedEl = document.createElement('div');
  combinedEl.className = 'recap-item is-combined';
  combinedEl.innerHTML = `
    <div class="recap-top">
      <span>Gabungan Seluruh Sesi (No. ${participant.no})</span>
      <strong>${formatRupiah(combinedIn - combinedOut)}</strong>
    </div>
    <div class="recap-nums">
      <span>Masuk: ${formatRupiah(combinedIn)}</span>
      <span>Keluar: ${formatRupiah(combinedOut)}</span>
    </div>
  `;
  listEl.appendChild(combinedEl);
}

function renderPeriodManageList() {
  const ul = document.getElementById('periodManageList');
  ul.innerHTML = '';
  state.periods.forEach((per) => {
    const li = document.createElement('li');
    li.className = 'period-manage-item';
    li.innerHTML = `
      <span>${escapeHtml(per)}</span>
      <button type="button" class="btn btn-outline btn-sm">Hapus</button>
    `;
    li.querySelector('button').addEventListener('click', () => deletePeriod(per));
    ul.appendChild(li);
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ==========================================================================
   7. XLSX / CSV / JSON IMPORT & EXPORT (SheetJS)
   ========================================================================== */
function exportToXlsx() {
  if (typeof XLSX === 'undefined') {
    alert('Library SheetJS gagal dimuat. Periksa koneksi internet Anda.');
    return;
  }

  const wb = XLSX.utils.book_new();
  state.participants.forEach((p) => {
    const ledger = computeParticipantLedger(p);
    const aoa = [
      ['NAMA :', `${p.name} (No. ${p.no})`],
      [],
      ['NO', 'TANGGAL', 'KETERANGAN', 'PEMASUKAN', 'PENGELUARAN', 'UANG']
    ];

    ledger.rows.forEach((r, idx) => {
      const excelRowNum = idx + 4; // Header tabel di baris 3, data mulai baris 4
      const formula = idx === 0
        ? `D${excelRowNum}-E${excelRowNum}`
        : `F${excelRowNum - 1}+D${excelRowNum}-E${excelRowNum}`;

      aoa.push([
        r.no,
        r.tanggal || '',
        r.keterangan || '',
        r.pemasukan || 0,
        r.pengeluaran || 0,
        { t: 'n', f: formula, v: r.uang }
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 14 },
      { wch: 32 },
      { wch: 14 },
      { wch: 14 },
      { wch: 15 }
    ];
    // Nama sheet persis nomor peserta: "1", "2", ..., "20"
    XLSX.utils.book_append_sheet(wb, ws, String(p.no));
  });

  XLSX.writeFile(wb, `Uang_Saku_Sanlat_${new Date().toISOString().slice(0, 10)}.xlsx`);
  showToast('File XLSX berhasil di-export sesuai format.');
}

function importFromXlsx(file) {
  if (!file || typeof XLSX === 'undefined') return;
  const reader = new FileReader();
  reader.onload = (evt) => {
    try {
      const wb = XLSX.read(evt.target.result, { type: 'array' });
      const imported = [];
      const seenNumbers = new Set();

      wb.SheetNames.forEach((sheetName) => {
        const cleanSheet = sheetName.trim();
        // Abaikan sheet duplikat seperti "Copy of 10" atau sheet non-angka
        if (/^copy\s+of/i.test(cleanSheet) || !/^\d+$/.test(cleanSheet)) {
          return;
        }
        const partNo = parseInt(cleanSheet, 10);
        if (seenNumbers.has(partNo)) return;
        seenNumbers.add(partNo);

        const ws = wb.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

        // Cari nama peserta setelah label "NAMA :"
        let partName = `Peserta ${partNo}`;
        let headerIdx = -1;

        for (let i = 0; i < Math.min(rows.length, 15); i++) {
          const row = rows[i];
          const firstCell = String(row[0] || '').trim().toUpperCase();
          if (firstCell.startsWith('NAMA')) {
            const candidate = String(row[1] || row[0].replace(/NAMA\s*:?/i, '')).trim();
            if (candidate) partName = candidate;
          }
          if (firstCell === 'NO' && String(row[1] || '').trim().toUpperCase() === 'TANGGAL') {
            headerIdx = i;
            break;
          }
        }

        const parsedRows = [];
        const startIdx = headerIdx >= 0 ? headerIdx + 1 : 3;
        for (let i = startIdx; i < rows.length; i++) {
          const r = rows[i];
          if (!r || r.length === 0) continue;
          const rowNo = parseInt(r[0], 10);
          if (!rowNo && parsedRows.length >= DEFAULT_ROW_COUNT) continue;

          const tanggal = formatExcelDate(r[1]);
          const keterangan = String(r[2] || '').trim();
          const pemasukan = parseNumberCell(r[3]);
          const pengeluaran = parseNumberCell(r[4]);

          parsedRows.push({
            no: parsedRows.length + 1,
            tanggal,
            keterangan,
            pemasukan,
            pengeluaran,
            periode: state.periods[0] || 'Hari 1'
          });
        }

        while (parsedRows.length < DEFAULT_ROW_COUNT) {
          parsedRows.push({
            no: parsedRows.length + 1,
            tanggal: '',
            keterangan: '',
            pemasukan: 0,
            pengeluaran: 0,
            periode: state.periods[0] || 'Hari 1'
          });
        }

        imported.push({
          id: `p-${partNo}`,
          no: partNo,
          name: partName,
          archived: false,
          rows: parsedRows
        });
      });

      if (imported.length === 0) {
        alert('Tidak ditemukan sheet bernomor (1-20) yang valid pada file XLSX.');
        return;
      }

      imported.sort((a, b) => a.no - b.no);
      state.participants = imported;
      state.selectedParticipantId = imported[0].id;
      saveState();
      resetFormEditMode(imported[0]);
      renderAll();
      showToast(`Berhasil import ${imported.length} buku saku peserta dari XLSX.`);
    } catch (err) {
      console.error(err);
      alert('Gagal membaca file XLSX. Pastikan format file valid.');
    }
  };
  reader.readAsArrayBuffer(file);
}

function formatExcelDate(val) {
  if (!val) return '';
  if (typeof val === 'number' && typeof XLSX !== 'undefined' && XLSX.SSF) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed) {
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      return `${parsed.y}-${m}-${d}`;
    }
  }
  return String(val).trim();
}

function parseNumberCell(val) {
  if (typeof val === 'number') return val;
  const cleaned = String(val || '').replace(/[^0-9-]/g, '');
  return Number(cleaned) || 0;
}

function exportCurrentCsv() {
  const p = getSelectedParticipant();
  if (!p) return;
  const ledger = computeParticipantLedger(p);
  const lines = [
    `"NAMA :","${p.name.replace(/"/g, '""')}"`,
    'NO,TANGGAL,KETERANGAN,PEMASUKAN,PENGELUARAN,UANG'
  ];
  ledger.rows.forEach((r) => {
    lines.push([
      r.no,
      `"${r.tanggal || ''}"`,
      `"${(r.keterangan || '').replace(/"/g, '""')}"`,
      r.pemasukan,
      r.pengeluaran,
      r.uang
    ].join(','));
  });
  downloadTextFile(lines.join('\n'), `Buku_Saku_No_${p.no}_${p.name}.csv`, 'text/csv;charset=utf-8;');
  showToast('CSV peserta berhasil di-download.');
}

function exportAllCsv() {
  const lines = ['NO_PESERTA,NAMA_PESERTA,STATUS,PERIODE,NO,TANGGAL,KETERANGAN,PEMASUKAN,PENGELUARAN,UANG'];
  state.participants.forEach((p) => {
    const ledger = computeParticipantLedger(p);
    ledger.rows.forEach((r) => {
      if (!r.filled) return;
      lines.push([
        p.no,
        `"${p.name.replace(/"/g, '""')}"`,
        p.archived ? 'Arsip' : 'Aktif',
        `"${(r.periode || '').replace(/"/g, '""')}"`,
        r.no,
        `"${r.tanggal || ''}"`,
        `"${(r.keterangan || '').replace(/"/g, '""')}"`,
        r.pemasukan,
        r.pengeluaran,
        r.uang
      ].join(','));
    });
  });
  downloadTextFile(lines.join('\n'), `Sanlat_Semua_Transaksi_${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8;');
  showToast('Semua transaksi berhasil di-export ke CSV.');
}

function importAllCsv(file) {
  if (!file || typeof XLSX === 'undefined') return;
  const reader = new FileReader();
  reader.onload = (evt) => {
    try {
      const wb = XLSX.read(evt.target.result, { type: 'string' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws);
      if (rows.length === 0) return;

      const byNo = new Map();
      rows.forEach((r) => {
        const pNo = parseInt(r.NO_PESERTA, 10);
        if (!pNo) return;
        if (!byNo.has(pNo)) {
          byNo.set(pNo, {
            id: `p-${pNo}`,
            no: pNo,
            name: String(r.NAMA_PESERTA || `Peserta ${pNo}`),
            archived: String(r.STATUS || '').toLowerCase() === 'arsip',
            rows: createEmptyRows(DEFAULT_ROW_COUNT)
          });
        }
        const pObj = byNo.get(pNo);
        const rowNo = parseInt(r.NO, 10) || 1;
        ensureRowCapacity(pObj, rowNo);
        pObj.rows[rowNo - 1] = {
          no: rowNo,
          tanggal: String(r.TANGGAL || ''),
          keterangan: String(r.KETERANGAN || ''),
          pemasukan: Number(r.PEMASUKAN) || 0,
          pengeluaran: Number(r.PENGELUARAN) || 0,
          periode: String(r.PERIODE || state.periods[0])
        };
      });

      if (byNo.size > 0) {
        state.participants = Array.from(byNo.values()).sort((a, b) => a.no - b.no);
        state.selectedParticipantId = state.participants[0].id;
        saveState();
        renderAll();
        showToast(`Import CSV berhasil (${byNo.size} peserta).`);
      }
    } catch (err) {
      console.error(err);
      alert('Gagal membaca file CSV.');
    }
  };
  reader.readAsText(file);
}

function exportJsonBackup() {
  downloadTextFile(
    JSON.stringify(state, null, 2),
    `Backup_Uang_Saku_Sanlat_${new Date().toISOString().slice(0, 10)}.json`,
    'application/json'
  );
  showToast('Backup JSON berhasil di-download.');
}

function importJsonBackup(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (evt) => {
    try {
      const parsed = JSON.parse(evt.target.result);
      if (!Array.isArray(parsed.participants)) throw new Error('Invalid JSON');
      state = parsed;
      saveState();
      resetFormEditMode();
      renderAll();
      closeModal('modalSync');
      showToast('Data berhasil dipulihkan dari Backup JSON.');
    } catch (err) {
      alert('File JSON tidak valid.');
    }
  };
  reader.readAsText(file);
}

function downloadTextFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* ==========================================================================
   8. GOOGLE SHEETS SYNC (WEBHOOK OPSIONAL)
   ========================================================================== */
async function pushToGoogleSheets() {
  const url = localStorage.getItem(GSHEET_URL_KEY);
  const msgEl = document.getElementById('gsheetSyncMsg');
  if (!url) {
    msgEl.textContent = 'Simpan URL Web App Google Apps Script terlebih dahulu.';
    return;
  }
  msgEl.textContent = 'Mengirim snapshot data ke Google Sheets...';
  try {
    await fetch(url, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save', payload: state })
    });
    msgEl.textContent = 'Permintaan kirim terkirim ke Google Sheets.';
    showToast('Data dikirim ke Google Sheets.');
  } catch (err) {
    msgEl.textContent = 'Gagal terhubung ke URL Google Sheets.';
  }
}

async function pullFromGoogleSheets() {
  const url = localStorage.getItem(GSHEET_URL_KEY);
  const msgEl = document.getElementById('gsheetSyncMsg');
  if (!url) {
    msgEl.textContent = 'Simpan URL Web App Google Apps Script terlebih dahulu.';
    return;
  }
  msgEl.textContent = 'Mengambil data dari Google Sheets...';
  try {
    const res = await fetch(url);
    const data = await res.json();
    if (data && Array.isArray(data.participants)) {
      state = data;
      saveState();
      renderAll();
      msgEl.textContent = 'Data berhasil ditarik dari Google Sheets.';
      showToast('Sinkronisasi dari Google Sheets berhasil.');
    } else {
      msgEl.textContent = 'Format respons Google Sheets tidak sesuai.';
    }
  } catch (err) {
    msgEl.textContent = 'Gagal menarik data (pastikan CORS / akses publik Web App aktif).';
  }
}

/* ==========================================================================
   9. MODAL HELPERS, EVENT LISTENERS & INIT
   ========================================================================== */
function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  const btn = document.getElementById('btnToggleTheme');
  if (btn) {
    btn.textContent = isDark ? '☀️ Mode Terang' : '🌙 Mode Malam';
  }
}

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  const preferDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(saved || (preferDark ? 'dark' : 'light'));
}

function initEvents() {
  // Toggle Mode Malam / Mode Terang
  document.getElementById('btnToggleTheme').addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
  });

  // Tutup modal via backdrop atau tombol close
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.close));
  });
  document.querySelectorAll('.modal-backdrop').forEach((bg) => {
    bg.addEventListener('click', () => bg.closest('.modal').classList.add('hidden'));
  });

  // Search & Filter
  document.getElementById('searchParticipant').addEventListener('input', renderNavigation);
  document.querySelectorAll('.filter-pills .pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeFilter = btn.dataset.filter;
      saveState();
      renderNavigation();
    });
  });

  document.getElementById('cardMinusFilter').addEventListener('click', () => {
    state.activeFilter = state.activeFilter === 'minus' ? 'all' : 'minus';
    saveState();
    renderNavigation();
  });

  // Dropdown & Prev/Next
  document.getElementById('selectParticipant').addEventListener('change', (e) => {
    state.selectedParticipantId = e.target.value;
    resetFormEditMode();
    saveState();
    renderAll();
  });

  document.getElementById('btnPrevParticipant').addEventListener('click', () => {
    const idx = state.participants.findIndex((p) => p.id === state.selectedParticipantId);
    if (idx > 0) {
      state.selectedParticipantId = state.participants[idx - 1].id;
      resetFormEditMode();
      saveState();
      renderAll();
    }
  });

  document.getElementById('btnNextParticipant').addEventListener('click', () => {
    const idx = state.participants.findIndex((p) => p.id === state.selectedParticipantId);
    if (idx < state.participants.length - 1) {
      state.selectedParticipantId = state.participants[idx + 1].id;
      resetFormEditMode();
      saveState();
      renderAll();
    }
  });

  // Tambah & Edit Peserta
  document.getElementById('btnAddParticipant').addEventListener('click', () => {
    participantModalMode = 'add';
    const maxNo = state.participants.reduce((m, p) => Math.max(m, p.no), 0);
    document.getElementById('modalParticipantTitle').textContent = 'Tambah Peserta Baru';
    document.getElementById('partNoInput').value = maxNo + 1;
    document.getElementById('partNameInput').value = '';
    openModal('modalParticipant');
  });

  document.getElementById('btnEditParticipant').addEventListener('click', () => {
    const p = getSelectedParticipant();
    if (!p) return;
    participantModalMode = 'edit';
    document.getElementById('modalParticipantTitle').textContent = 'Edit Data Peserta';
    document.getElementById('partNoInput').value = p.no;
    document.getElementById('partNameInput').value = p.name;
    openModal('modalParticipant');
  });

  document.getElementById('participantForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const ok = addOrUpdateParticipant(
      document.getElementById('partNoInput').value,
      document.getElementById('partNameInput').value
    );
    if (ok) closeModal('modalParticipant');
  });

  // Arsip & Print
  document.getElementById('btnToggleArchive').addEventListener('click', toggleArchiveSelected);
  document.getElementById('btnPrint').addEventListener('click', () => window.print());

  // Form Transaksi
  document.getElementById('txParticipant').addEventListener('change', (e) => {
    state.selectedParticipantId = e.target.value;
    resetFormEditMode();
    saveState();
    renderAll();
  });
  document.getElementById('txForm').addEventListener('submit', saveTransactionFromForm);
  document.getElementById('btnCancelEdit').addEventListener('click', () => {
    resetFormEditMode();
    renderLedgerTable();
  });
  document.getElementById('btnDeleteTx').addEventListener('click', clearEditingRow);

  // Tambah baris baru pada buku saku
  document.getElementById('btnAddRow').addEventListener('click', () => {
    const p = getSelectedParticipant();
    if (!p) return;
    ensureRowCapacity(p, p.rows.length + 1);
    saveState();
    renderLedger();
    showToast(`Baris #${p.rows.length} ditambahkan.`);
  });

  // Kelola Sesi
  document.getElementById('btnManagePeriods').addEventListener('click', () => {
    renderPeriodManageList();
    openModal('modalPeriods');
  });
  document.getElementById('addPeriodForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('newPeriodName');
    addPeriod(input.value);
    input.value = '';
  });

  // Export / Import XLSX, CSV, JSON, Sync
  document.getElementById('btnExportXlsx').addEventListener('click', exportToXlsx);
  document.getElementById('importXlsxInput').addEventListener('change', (e) => {
    importFromXlsx(e.target.files[0]);
    e.target.value = '';
  });
  document.getElementById('btnExportCsv').addEventListener('click', exportCurrentCsv);

  document.getElementById('btnSyncModal').addEventListener('click', () => {
    document.getElementById('gsheetUrlInput').value = localStorage.getItem(GSHEET_URL_KEY) || '';
    openModal('modalSync');
  });
  document.getElementById('btnExportJson').addEventListener('click', exportJsonBackup);
  document.getElementById('importJsonInput').addEventListener('change', (e) => {
    importJsonBackup(e.target.files[0]);
    e.target.value = '';
  });
  document.getElementById('btnExportAllCsv').addEventListener('click', exportAllCsv);
  document.getElementById('importCsvInput').addEventListener('change', (e) => {
    importAllCsv(e.target.files[0]);
    e.target.value = '';
  });

  document.getElementById('btnSaveGsheetUrl').addEventListener('click', () => {
    const val = document.getElementById('gsheetUrlInput').value.trim();
    localStorage.setItem(GSHEET_URL_KEY, val);
    document.getElementById('gsheetSyncMsg').textContent = 'URL Google Sheets disimpan.';
  });
  document.getElementById('btnPushGsheet').addEventListener('click', pushToGoogleSheets);
  document.getElementById('btnPullGsheet').addEventListener('click', pullFromGoogleSheets);

  document.getElementById('btnResetDemo').addEventListener('click', () => {
    if (confirm('Reset seluruh data ke seed awal (20 peserta default)?')) {
      state = createSeedData();
      saveState();
      resetFormEditMode();
      renderAll();
      closeModal('modalSync');
      showToast('Data dikembalikan ke seed awal.');
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initEvents();
  resetFormEditMode();
  renderAll();
});
