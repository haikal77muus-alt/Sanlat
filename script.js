/**
 * Aplikasi Manajemen Uang Saku & Laundry Sanlat — Web Bendahara
 * Arsitektur modular ES Module: Firebase Firestore Sync + Local Cache + SheetJS Export
 */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import {
  getFirestore,
  doc,
  setDoc,
  onSnapshot
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';
import {
  firebaseConfig,
  DEFAULT_EVENT_CODE,
  COLLECTION_NAME
} from './firebase-config.js';

/* ==========================================================================
   1. CONSTANTS & DEFAULT SEED
   ========================================================================== */
const STORAGE_KEY = 'sanlat_uang_saku_v2';
const LEGACY_STORAGE_KEY = 'sanlat_uang_saku_v1';
const GSHEET_URL_KEY = 'sanlat_gsheet_webhook_url';
const EVENT_CODE_KEY = 'sanlat_event_code_v1';
const THEME_KEY = 'sanlat_theme_v1';
const DEFAULT_ROW_COUNT = 20;
const CLIENT_ID = `cli-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

let db = null;
let unsubscribeSnapshot = null;
let cloudSaveTimer = null;
let activeEventCode = (localStorage.getItem(EVENT_CODE_KEY) || DEFAULT_EVENT_CODE).trim();

/** Membuat slot baris kosong default 1..count */
function createEmptyRows(count = DEFAULT_ROW_COUNT, pos = 'SAKU') {
  const cleanPos = normalizePos(pos);
  return Array.from({ length: count }, (_, idx) => ({
    no: idx + 1,
    tanggal: '',
    keterangan: '',
    pemasukan: 0,
    pengeluaran: 0,
    pos: cleanPos
  }));
}

/** Data awal dari Uang Saku sanlat (1).xlsx (hanya 24 peserta bernama; sheet 4, 5, 20, 26 dilewati) */
const INITIAL_PARTICIPANTS_DATA = [
  { no: 1, name: 'Aditya Naufal Dary Abbiyu', saku: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Kedatangan Awal', pemasukan: 100000, pengeluaran: 0 }, { no: 2, tanggal: '', keterangan: 'jajan kantin', pemasukan: 0, pengeluaran: 3000 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 50000, pengeluaran: 0 }] },
  { no: 2, name: 'Ahmad alighazi Fakhrullah', saku: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Kedatangan Awal', pemasukan: 200000, pengeluaran: 0 }, { no: 2, tanggal: '', keterangan: 'jajan kantin', pemasukan: 0, pengeluaran: 9000 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 3, name: 'Anggoro sayekti', saku: [{ no: 1, tanggal: '2026-06-22', keterangan: 'Kedatangan Awal', pemasukan: 70000, pengeluaran: 0 }, { no: 2, tanggal: '', keterangan: '', pemasukan: 0, pengeluaran: 1000 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 4, name: 'Asit Khobir Ar Rafif', saku: [{ no: 1, tanggal: '2026-06-22', keterangan: 'Kedatangan Awal', pemasukan: 100000, pengeluaran: 0 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 5, name: 'Atha Maulidiy Falahy', saku: [{ no: 1, tanggal: '2026-06-22', keterangan: 'Kedatangan Awal', pemasukan: 100000, pengeluaran: 0 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 6, name: 'Athallah Pradipta Putranta', saku: [{ no: 1, tanggal: '2026-06-22', keterangan: 'Kedatangan Awal', pemasukan: 100000, pengeluaran: 0 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 7, name: 'Avicenna Faqih Bachtiar', saku: [{ no: 1, tanggal: '2026-06-22', keterangan: 'Kedatangan Awal', pemasukan: 100000, pengeluaran: 0 }, { no: 2, tanggal: '', keterangan: 'jajan kantin', pemasukan: 0, pengeluaran: 5000 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 8, name: 'Dearzaquna Kiyano Prayogo', saku: [{ no: 1, tanggal: '2026-06-22', keterangan: 'Kedatangan Awal', pemasukan: 200000, pengeluaran: 0 }, { no: 2, tanggal: '', keterangan: 'jajan kantin', pemasukan: 0, pengeluaran: 6000 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 9, name: 'Djoan Albarik', saku: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Kedatangan Awal', pemasukan: 0, pengeluaran: 0 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 20000, pengeluaran: 0 }] },
  { no: 10, name: 'El Mauza Abizar Putra', saku: [{ no: 1, tanggal: '2026-06-22', keterangan: 'Kedatangan Awal', pemasukan: 100000, pengeluaran: 0 }, { no: 2, tanggal: '', keterangan: 'jajan kantin', pemasukan: 0, pengeluaran: 5000 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 20000, pengeluaran: 0 }] },
  { no: 11, name: 'Fazil Aksa rohman', saku: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Kedatangan Awal', pemasukan: 180000, pengeluaran: 0 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 12, name: 'Gilang Azka Arrasyid', saku: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Kedatangan Awal', pemasukan: 100000, pengeluaran: 0 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 13, name: 'Muhammad syabil Ar-Ridho', saku: [{ no: 1, tanggal: '2026-12-24', keterangan: '', pemasukan: 0, pengeluaran: 0 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 14, name: 'M. Arsyanendra alfatih', saku: [{ no: 1, tanggal: '2026-12-24', keterangan: '', pemasukan: 10000, pengeluaran: 1000 }, { no: 2, tanggal: '', keterangan: '', pemasukan: 0, pengeluaran: 2000 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 15, name: 'Mohammad Faiz Tajudin', saku: [{ no: 1, tanggal: '2026-06-22', keterangan: 'Kedatangan Awal', pemasukan: 100000, pengeluaran: 0 }, { no: 2, tanggal: '', keterangan: 'jajan kantin', pemasukan: 0, pengeluaran: 6000 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 16, name: 'Muhammad Absar Firdan', saku: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Kedatangan Awal', pemasukan: 100000, pengeluaran: 0 }, { no: 2, tanggal: '', keterangan: 'jajan kantin', pemasukan: 0, pengeluaran: 11000 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 17, name: 'Muhammad Azafaza Azami', saku: [{ no: 1, tanggal: '2026-06-22', keterangan: '', pemasukan: 0, pengeluaran: 0 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 18, name: 'Muhammad fauzun Adzim Abdillah', saku: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Kedatangan Awal', pemasukan: 100000, pengeluaran: 0 }, { no: 2, tanggal: '', keterangan: 'jajan kantin', pemasukan: 0, pengeluaran: 4000 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 19, name: 'Muhammad Iqbal Hafiz', saku: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Kedatangan Awal', pemasukan: 100000, pengeluaran: 0 }, { no: 2, tanggal: '', keterangan: 'jajan kantin', pemasukan: 0, pengeluaran: 10000 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 20, name: 'Muhammad Jihadiy', saku: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Kedatangan Awal', pemasukan: 100000, pengeluaran: 0 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 21, name: 'Muhammad Muhsin Ubaidillah', saku: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Kedatangan Awal', pemasukan: 80000, pengeluaran: 0 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 22, name: 'Hafsy Abzari', saku: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Kedatangan Awal', pemasukan: 100000, pengeluaran: 0 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 23, name: 'Sultan Fauzan daroini', saku: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Kedatangan Awal', pemasukan: 200000, pengeluaran: 0 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] },
  { no: 24, name: 'Zakir Nur Ibrahim', saku: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Kedatangan Awal', pemasukan: 200000, pengeluaran: 0 }], laundry: [{ no: 1, tanggal: '2026-12-24', keterangan: 'Laundry', pemasukan: 0, pengeluaran: 0 }] }
];

/** Seed awal mengikuti 24 peserta bernama dari Uang Saku sanlat (1).xlsx */
function createSeedData() {
  const participants = INITIAL_PARTICIPANTS_DATA.map((item) => {
    const rows = createEmptyRows(DEFAULT_ROW_COUNT, 'SAKU');
    const laundryRows = createEmptyRows(DEFAULT_ROW_COUNT, 'LAUNDRY');

    (item.saku || []).forEach((sr) => {
      if (sr.no >= 1 && sr.no <= rows.length) {
        rows[sr.no - 1] = {
          no: sr.no,
          tanggal: sr.tanggal || '',
          keterangan: sr.keterangan || '',
          pemasukan: Number(sr.pemasukan) || 0,
          pengeluaran: Number(sr.pengeluaran) || 0,
          pos: 'SAKU'
        };
      }
    });

    (item.laundry || []).forEach((lr) => {
      if (lr.no >= 1 && lr.no <= laundryRows.length) {
        laundryRows[lr.no - 1] = {
          no: lr.no,
          tanggal: lr.tanggal || '',
          keterangan: lr.keterangan || '',
          pemasukan: Number(lr.pemasukan) || 0,
          pengeluaran: Number(lr.pengeluaran) || 0,
          pos: 'LAUNDRY'
        };
      }
    });

    return {
      id: `p-${item.no}`,
      no: item.no,
      name: item.name,
      archived: false,
      rows,
      laundryRows
    };
  });

  return {
    participants,
    selectedParticipantId: 'p-1',
    activeFilter: 'all', // all | active | archived | minus
    activeView: 'ledger' // ledger | laundry | rekap
  };
}

/* ==========================================================================
   2. STATE MANAGEMENT & LOCALSTORAGE
   ========================================================================== */
let state = loadState();
let editingRowNo = null; // Menyimpan nomor baris yang sedang diedit
let participantModalMode = 'add'; // 'add' | 'edit'

/** Normalize kategori pos agar hanya 'SAKU' atau 'LAUNDRY' */
function normalizePos(val) {
  return String(val || '').toUpperCase() === 'LAUNDRY' ? 'LAUNDRY' : 'SAKU';
}

/** Mengambil pos buku yang sedang aktif di tab Buku Saku / Buku Laundry */
function getActiveBookPos() {
  return state.activeView === 'laundry' ? 'LAUNDRY' : 'SAKU';
}

/** Mengambil array baris sesuai pos ('SAKU' -> rows, 'LAUNDRY' -> laundryRows) */
function getBookRows(participant, pos = 'SAKU') {
  const cleanPos = normalizePos(pos);
  if (cleanPos === 'LAUNDRY') {
    if (!Array.isArray(participant.laundryRows)) {
      participant.laundryRows = createEmptyRows(DEFAULT_ROW_COUNT, 'LAUNDRY');
    }
    return participant.laundryRows;
  }
  if (!Array.isArray(participant.rows)) {
    participant.rows = createEmptyRows(DEFAULT_ROW_COUNT, 'SAKU');
  }
  return participant.rows;
}

/** Migrasi aman data lama: abaikan sesi/periode & pisahkan transaksi LAUNDRY ke laundryRows */
function sanitizeState(parsed) {
  const participants = parsed.participants.map((p, idx) => {
    const rawRows = Array.isArray(p.rows) ? p.rows : [];
    const rawLaundry = Array.isArray(p.laundryRows) ? p.laundryRows : [];

    const sakuRows = [];
    const laundryRows = rawLaundry.map((r, rIdx) => ({
      no: Number(r.no) || rIdx + 1,
      tanggal: r.tanggal ? String(r.tanggal) : '',
      keterangan: r.keterangan ? String(r.keterangan) : '',
      pemasukan: Number(r.pemasukan) || 0,
      pengeluaran: Number(r.pengeluaran) || 0,
      pos: 'LAUNDRY'
    }));

    rawRows.forEach((r) => {
      const normalized = {
        no: Number(r.no) || 1,
        tanggal: r.tanggal ? String(r.tanggal) : '',
        keterangan: r.keterangan ? String(r.keterangan) : '',
        pemasukan: Number(r.pemasukan) || 0,
        pengeluaran: Number(r.pengeluaran) || 0,
        pos: normalizePos(r.pos)
      };
      if (normalized.pos === 'LAUNDRY' && !Array.isArray(p.laundryRows)) {
        if (isRowFilled(normalized)) {
          laundryRows.push({ ...normalized, no: laundryRows.length + 1 });
        }
      } else {
        sakuRows.push({ ...normalized, pos: 'SAKU', no: sakuRows.length + 1 });
      }
    });

    while (sakuRows.length < DEFAULT_ROW_COUNT) {
      sakuRows.push({
        no: sakuRows.length + 1,
        tanggal: '',
        keterangan: '',
        pemasukan: 0,
        pengeluaran: 0,
        pos: 'SAKU'
      });
    }
    while (laundryRows.length < DEFAULT_ROW_COUNT) {
      laundryRows.push({
        no: laundryRows.length + 1,
        tanggal: '',
        keterangan: '',
        pemasukan: 0,
        pengeluaran: 0,
        pos: 'LAUNDRY'
      });
    }

    return {
      id: p.id || `p-${p.no || idx + 1}`,
      no: Number(p.no) || idx + 1,
      name: String(p.name || `Peserta ${idx + 1}`),
      archived: Boolean(p.archived),
      rows: sakuRows,
      laundryRows
    };
  });

  const validView = ['ledger', 'laundry', 'rekap'].includes(parsed.activeView)
    ? parsed.activeView
    : 'ledger';

  return {
    participants,
    selectedParticipantId: parsed.selectedParticipantId || participants[0].id,
    activeFilter: parsed.activeFilter || 'all',
    activeView: validView
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return createSeedData();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.participants) || parsed.participants.length === 0) {
      return createSeedData();
    }
    return sanitizeState(parsed);
  } catch (err) {
    console.warn('Gagal membaca localStorage, memakai seed awal:', err);
    return createSeedData();
  }
}

function setSyncStatus(mode, text) {
  const pill = document.getElementById('saveStatus');
  if (!pill) return;
  pill.classList.remove('sync-synced', 'sync-saving', 'sync-offline', 'sync-local');
  pill.classList.add(`sync-${mode}`);
  pill.textContent = `● ${text}`;
}

function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig &&
    firebaseConfig.apiKey &&
    !String(firebaseConfig.apiKey).startsWith('YOUR_') &&
    firebaseConfig.projectId &&
    !String(firebaseConfig.projectId).startsWith('YOUR_')
  );
}

function initFirebase() {
  const msgEl = document.getElementById('firebaseSyncMsg');
  if (!isFirebaseConfigured()) {
    setSyncStatus('local', 'Cache Lokal');
    if (msgEl) {
      msgEl.textContent = 'Firebase belum dikonfigurasi. Isi firebase-config.js untuk mengaktifkan sync lintas perangkat.';
    }
    return false;
  }
  try {
    const app = initializeApp(firebaseConfig);
    db = getFirestore(app);
    return true;
  } catch (err) {
    console.warn('Gagal inisialisasi Firebase:', err);
    setSyncStatus('offline', 'Offline/Cache');
    if (msgEl) msgEl.textContent = 'Gagal menginisialisasi Firebase. Berjalan di mode Offline/Cache.';
    return false;
  }
}

function sanitizeEventCode(code) {
  return String(code || '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '').slice(0, 64);
}

function connectEventCode(code, showNotice = false) {
  const cleanCode = sanitizeEventCode(code) || DEFAULT_EVENT_CODE;
  activeEventCode = cleanCode;
  localStorage.setItem(EVENT_CODE_KEY, cleanCode);

  const input = document.getElementById('eventCodeInput');
  if (input) input.value = cleanCode;

  const msgEl = document.getElementById('firebaseSyncMsg');

  if (!db) {
    if (!initFirebase()) return;
  }

  if (typeof unsubscribeSnapshot === 'function') {
    unsubscribeSnapshot();
    unsubscribeSnapshot = null;
  }

  setSyncStatus('saving', 'Menghubungkan...');
  const eventRef = doc(db, COLLECTION_NAME, cleanCode);

  unsubscribeSnapshot = onSnapshot(
    eventRef,
    (snapshot) => {
      if (snapshot.metadata && snapshot.metadata.hasPendingWrites) {
        return;
      }
      if (!snapshot.exists()) {
        // Dokumen acara baru: dorong state lokal sebagai data awal
        pushStateToFirestore();
        if (msgEl) msgEl.textContent = `Kode "${cleanCode}" dibuat & tersinkron.`;
        if (showNotice) showToast(`Kode Acara "${cleanCode}" terhubung.`);
        return;
      }

      const data = snapshot.data();
      if (data && data.updatedBy === CLIENT_ID) {
        setSyncStatus('synced', `Tersinkron (${cleanCode})`);
        return;
      }
      if (data && data.payload && Array.isArray(data.payload.participants)) {
        state = sanitizeState(data.payload);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        resetFormEditMode();
        renderAll();
        setSyncStatus('synced', `Tersinkron (${cleanCode})`);
        if (msgEl) msgEl.textContent = `Tersinkron real-time dengan "${cleanCode}".`;
        if (showNotice) showToast(`Tersinkron dengan Kode Acara "${cleanCode}".`);
      }
    },
    (err) => {
      console.warn('Firestore onSnapshot error:', err);
      setSyncStatus('offline', 'Offline/Cache');
      if (msgEl) {
        msgEl.textContent = 'Koneksi Firestore terputus atau izin ditolak. Data tetap aman di cache lokal.';
      }
    }
  );
}

async function pushStateToFirestore() {
  if (!db || !activeEventCode) return;
  setSyncStatus('saving', 'Menyimpan...');
  try {
    const eventRef = doc(db, COLLECTION_NAME, activeEventCode);
    await setDoc(eventRef, {
      payload: state,
      updatedBy: CLIENT_ID,
      updatedAt: new Date().toISOString()
    });
    setSyncStatus('synced', `Tersinkron (${activeEventCode})`);
    const msgEl = document.getElementById('firebaseSyncMsg');
    if (msgEl) msgEl.textContent = `Tersinkron real-time dengan "${activeEventCode}".`;
  } catch (err) {
    console.warn('Gagal menyimpan ke Firestore:', err);
    setSyncStatus('offline', 'Offline/Cache');
  }
}

function scheduleCloudSave() {
  if (!db) return;
  setSyncStatus('saving', 'Menyimpan...');
  clearTimeout(cloudSaveTimer);
  cloudSaveTimer = setTimeout(() => {
    pushStateToFirestore();
  }, 500);
}

function saveState(skipCloud = false) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (!skipCloud) {
    if (db) scheduleCloudSave();
    else setSyncStatus('local', 'Cache Lokal');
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
function computeParticipantLedger(participant, pos = 'SAKU') {
  const bookRows = getBookRows(participant, pos);
  let running = 0;
  let totalIn = 0;
  let totalOut = 0;
  let lastFilledIndex = -1;

  const computedRows = bookRows.map((row, idx) => {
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

/** Ringkasan per pos (SAKU vs LAUNDRY) dari buku terpisah tanpa dobel hitung */
function computeParticipantPosSummary(participant) {
  const saku = computeParticipantLedger(participant, 'SAKU');
  const laundry = computeParticipantLedger(participant, 'LAUNDRY');
  return {
    sakuIn: saku.totalIn,
    sakuOut: saku.totalOut,
    sakuSisa: saku.balance,
    laundryIn: laundry.totalIn,
    laundryOut: laundry.totalOut,
    laundrySisa: laundry.balance
  };
}

/**
 * Sinkronisasi balik dari Rekap Saku & Laundry -> Buku Saku / Buku Laundry:
 * Menyesuaikan pemasukan awal/penyesuaian pada buku terkait tanpa dobel hitung.
 */
function adjustPosOpeningBalance(participant, pos, targetTotalIn) {
  const cleanPos = normalizePos(pos);
  const target = Math.max(0, Number(targetTotalIn) || 0);
  const summary = computeParticipantPosSummary(participant);
  const current = cleanPos === 'LAUNDRY' ? summary.laundryIn : summary.sakuIn;
  const diff = target - current;
  if (diff === 0) return;

  const bookRows = getBookRows(participant, cleanPos);
  const initPattern = cleanPos === 'LAUNDRY'
    ? /laundry awal|saldo awal|penyesuaian laundry/i
    : /saku awal|saldo awal|penyesuaian saku/i;

  let targetRow = bookRows.find((r) => initPattern.test(r.keterangan || ''));

  if (!targetRow) {
    targetRow = bookRows.find((r) => Number(r.pemasukan) > 0 && Number(r.pengeluaran) === 0);
  }

  if (targetRow) {
    targetRow.pemasukan = Math.max(0, (Number(targetRow.pemasukan) || 0) + diff);
  } else if (diff > 0) {
    const emptyNo = getNextEmptyRowNo(participant, cleanPos);
    ensureRowCapacity(participant, emptyNo, cleanPos);
    bookRows[emptyNo - 1] = {
      no: emptyNo,
      tanggal: new Date().toISOString().slice(0, 10),
      keterangan: cleanPos === 'LAUNDRY' ? 'Uang Laundry Awal' : 'Uang Saku Awal',
      pemasukan: diff,
      pengeluaran: 0,
      pos: cleanPos
    };
  } else {
    let remaining = -diff;
    for (let i = bookRows.length - 1; i >= 0 && remaining > 0; i--) {
      const r = bookRows[i];
      const curIn = Number(r.pemasukan) || 0;
      if (curIn > 0) {
        const take = Math.min(curIn, remaining);
        r.pemasukan = curIn - take;
        remaining -= take;
      }
    }
  }

  saveState();
  renderAll();
  showToast(`${cleanPos === 'LAUNDRY' ? 'Uang Laundry' : 'Uang Saku'} #${participant.no} disesuaikan ke ${formatRupiah(target)}.`);
}

function getSelectedParticipant() {
  let found = state.participants.find((p) => p.id === state.selectedParticipantId);
  if (!found && state.participants.length > 0) {
    found = state.participants[0];
    state.selectedParticipantId = found.id;
  }
  return found;
}

function getNextEmptyRowNo(participant, pos = getActiveBookPos()) {
  const bookRows = getBookRows(participant, pos);
  const emptyRow = bookRows.find((r) => !isRowFilled(r));
  return emptyRow ? emptyRow.no : bookRows.length + 1;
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
      rows: createEmptyRows(DEFAULT_ROW_COUNT, 'SAKU'),
      laundryRows: createEmptyRows(DEFAULT_ROW_COUNT, 'LAUNDRY')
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

/* ==========================================================================
   5. TRANSACTION CRUD & RUNNING BALANCE
   ========================================================================== */
function ensureRowCapacity(participant, targetRowNo, pos = getActiveBookPos()) {
  const cleanPos = normalizePos(pos);
  const bookRows = getBookRows(participant, cleanPos);
  while (bookRows.length < targetRowNo) {
    bookRows.push({
      no: bookRows.length + 1,
      tanggal: '',
      keterangan: '',
      pemasukan: 0,
      pengeluaran: 0,
      pos: cleanPos
    });
  }
}

function saveTransactionFromForm(e) {
  e.preventDefault();
  const partId = document.getElementById('txParticipant').value;
  const pos = normalizePos(document.getElementById('txPos').value);
  const rowNo = parseInt(document.getElementById('txRowNo').value, 10);
  const tanggal = document.getElementById('txDate').value;
  const keterangan = document.getElementById('txDesc').value.trim();
  const pemasukan = Math.max(0, Number(document.getElementById('txIn').value) || 0);
  const pengeluaran = Math.max(0, Number(document.getElementById('txOut').value) || 0);

  const participant = state.participants.find((p) => p.id === partId);
  if (!participant || !rowNo || rowNo < 1) return;

  const bookRows = getBookRows(participant, pos);
  ensureRowCapacity(participant, rowNo, pos);
  bookRows[rowNo - 1] = {
    no: rowNo,
    tanggal,
    keterangan,
    pemasukan,
    pengeluaran,
    pos
  };

  state.selectedParticipantId = participant.id;
  state.activeView = pos === 'LAUNDRY' ? 'laundry' : 'ledger';
  resetFormEditMode(participant);
  saveState();
  renderAll();
  showToast(`Baris #${rowNo} (${participant.name} - ${pos === 'LAUNDRY' ? 'Buku Laundry' : 'Buku Saku'}) tersimpan.`);
}

function selectRowForEdit(rowNo) {
  const participant = getSelectedParticipant();
  if (!participant) return;
  const pos = getActiveBookPos();
  const row = getBookRows(participant, pos)[rowNo - 1];
  if (!row) return;

  editingRowNo = rowNo;
  document.getElementById('txParticipant').value = participant.id;
  document.getElementById('txPos').value = pos;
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
  const pos = getActiveBookPos();
  const bookRows = getBookRows(participant, pos);
  const idx = editingRowNo - 1;
  if (bookRows[idx]) {
    bookRows[idx] = {
      no: editingRowNo,
      tanggal: '',
      keterangan: '',
      pemasukan: 0,
      pengeluaran: 0,
      pos
    };
  }
  const clearedNo = editingRowNo;
  resetFormEditMode(participant);
  saveState();
  renderAll();
  showToast(`Baris #${clearedNo} dikosongkan & saldo dihitung ulang.`);
}

function resetFormEditMode(participant = getSelectedParticipant()) {
  const pos = getActiveBookPos();
  editingRowNo = null;
  document.getElementById('editingBadge').classList.add('hidden');
  document.getElementById('btnCancelEdit').classList.add('hidden');
  document.getElementById('btnDeleteTx').classList.add('hidden');
  document.getElementById('btnSaveTx').textContent = 'Simpan Transaksi';
  document.getElementById('txPos').value = pos;
  document.getElementById('txDesc').value = '';
  document.getElementById('txIn').value = '';
  document.getElementById('txOut').value = '';
  if (participant) {
    document.getElementById('txParticipant').value = participant.id;
    document.getElementById('txRowNo').value = getNextEmptyRowNo(participant, pos);
  }
  if (!document.getElementById('txDate').value) {
    document.getElementById('txDate').value = new Date().toISOString().slice(0, 10);
  }
}

/* ==========================================================================
   6. RENDERING (Dashboard, Navigation, Buku Saku, Buku Laundry, Rekap)
   ========================================================================== */
function setActiveView(view) {
  const validView = ['ledger', 'laundry', 'rekap'].includes(view) ? view : 'ledger';
  state.activeView = validView;
  saveState();
  const isRekap = validView === 'rekap';
  document.getElementById('ledgerView').classList.toggle('hidden', isRekap);
  document.getElementById('rekapView').classList.toggle('hidden', !isRekap);
  document.querySelectorAll('.view-tabs .view-tab').forEach((btn) => {
    const active = btn.dataset.view === validView;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
}

function renderAll() {
  setActiveView(state.activeView);
  renderDashboard();
  renderNavigation();
  renderFormDropdowns();
  renderLedger();
  renderRekapSakuLaundry();
}

function renderDashboard() {
  let totalIn = 0;
  let totalOut = 0;
  let totalBalance = 0;
  let activeCount = 0;
  let archivedCount = 0;
  let minusCount = 0;

  state.participants.forEach((p) => {
    const s = computeParticipantPosSummary(p);
    totalIn += s.sakuIn + s.laundryIn;
    totalOut += s.sakuOut + s.laundryOut;
    totalBalance += s.sakuSisa + s.laundrySisa;
    if (p.archived) archivedCount += 1;
    else activeCount += 1;
    if (s.sakuSisa < 0 || s.laundrySisa < 0) minusCount += 1;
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
  const pos = getActiveBookPos();
  return state.participants.filter((p) => {
    const s = computeParticipantPosSummary(p);
    const hasMinus = pos === 'LAUNDRY' ? s.laundrySisa < 0 : s.sakuSisa < 0;
    if (state.activeFilter === 'active' && p.archived) return false;
    if (state.activeFilter === 'archived' && !p.archived) return false;
    if (state.activeFilter === 'minus' && !(hasMinus || s.sakuSisa < 0 || s.laundrySisa < 0)) return false;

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
    const s = computeParticipantPosSummary(p);
    const totalRekap = s.sakuSisa + s.laundrySisa;
    const isRekapView = state.activeView === 'rekap';
    const isLaundryView = state.activeView === 'laundry';

    let displayBal = s.sakuSisa;
    let isMinus = s.sakuSisa < 0;
    let subHtml = '';
    let tooltip = `Saku: ${formatRupiah(s.sakuSisa)} | Laundry: ${formatRupiah(s.laundrySisa)}`;

    if (isLaundryView) {
      displayBal = s.laundrySisa;
      isMinus = s.laundrySisa < 0;
      tooltip = `Saldo Laundry: ${formatRupiah(s.laundrySisa)} (Saku: ${formatRupiah(s.sakuSisa)})`;
    } else if (isRekapView) {
      displayBal = totalRekap;
      isMinus = s.sakuSisa < 0 || s.laundrySisa < 0 || totalRekap < 0;
      const minusBadge = isMinus ? '<span class="p-chip-minus-badge" title="Ada saldo minus">!</span>' : '';
      subHtml = `<span class="p-chip-sub">S: ${formatRupiah(s.sakuSisa)} · L: ${formatRupiah(s.laundrySisa)}${minusBadge}</span>`;
      tooltip = `Total Rekap: ${formatRupiah(totalRekap)} (Saku: ${formatRupiah(s.sakuSisa)} · Laundry: ${formatRupiah(s.laundrySisa)})`;
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'p-chip';
    btn.title = tooltip;
    if (p.id === state.selectedParticipantId) btn.classList.add('active');
    if (isMinus) btn.classList.add('is-minus');
    if (p.archived) btn.classList.add('is-archived');

    btn.innerHTML = `
      <span class="p-chip-top">
        <span class="p-chip-name">#${p.no} ${escapeHtml(p.name)}</span>
        <span class="p-chip-bal">${formatRupiah(displayBal)}</span>
      </span>
      ${subHtml}
    `;
    btn.addEventListener('click', () => {
      state.selectedParticipantId = p.id;
      saveState();
      if (state.activeView === 'rekap') {
        renderNavigation();
        renderFormDropdowns();
        renderRekapSakuLaundry();
        const rowEl = document.querySelector(`#rekapBody tr[data-participant-id="${p.id}"]`);
        if (rowEl) {
          rowEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      } else {
        resetFormEditMode(p);
        renderAll();
      }
    });
    chipsEl.appendChild(btn);
  });
}

function renderFormDropdowns() {
  const partSelect = document.getElementById('txParticipant');
  const pos = getActiveBookPos();
  const currentPartVal = state.selectedParticipantId;

  partSelect.innerHTML = '';
  state.participants.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `${p.no}. ${p.name}${p.archived ? ' (Arsip)' : ''}`;
    partSelect.appendChild(opt);
  });
  partSelect.value = currentPartVal;

  if (!editingRowNo) {
    document.getElementById('txPos').value = pos;
    const p = getSelectedParticipant();
    if (p) document.getElementById('txRowNo').value = getNextEmptyRowNo(p, pos);
  }
}

function renderLedger() {
  const participant = getSelectedParticipant();
  if (!participant) return;
  const pos = getActiveBookPos();
  const isLaundry = pos === 'LAUNDRY';
  const ledger = computeParticipantLedger(participant, pos);

  // Header NAMA :
  document.getElementById('ledgerParticipantName').textContent = participant.name;
  document.getElementById('ledgerParticipantNo').textContent = `No. ${participant.no}`;

  const bookBadge = document.getElementById('ledgerBookBadge');
  if (bookBadge) {
    bookBadge.textContent = isLaundry ? 'Buku Laundry' : 'Buku Uang Saku';
    bookBadge.className = 'badge ' + (isLaundry ? 'badge-archived' : 'badge-info');
  }

  const statusBadge = document.getElementById('ledgerStatusBadge');
  statusBadge.className = 'badge ' + (participant.archived ? 'badge-archived' : 'badge-active');
  statusBadge.textContent = participant.archived ? 'Arsip' : 'Aktif';

  const btnArchive = document.getElementById('btnToggleArchive');
  btnArchive.textContent = participant.archived ? 'Pulihkan' : 'Arsipkan';

  document.getElementById('ledgerPeriodSummary').textContent =
    `${isLaundry ? 'Buku transaksi laundry' : 'Buku saku transaksi'} • ${ledger.rows.length} slot baris`;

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
    div.innerHTML = `<span>⚠ Perhatian: Saldo ${isLaundry ? 'laundry' : 'uang saku'} minus / ada tunggakan sebesar <strong>${formatRupiah(ledger.balance)}</strong>.</span>`;
    alertsEl.appendChild(div);
  }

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
  const ledger = precomputedLedger || computeParticipantLedger(participant, getActiveBookPos());
  const tbody = document.getElementById('ledgerBody');
  tbody.innerHTML = '';

  ledger.rows.forEach((row, idx) => {
    const tr = document.createElement('tr');
    if (!row.filled) tr.classList.add('row-empty');
    if (editingRowNo === row.no) tr.classList.add('row-selected');

    const showRunning = row.filled || idx <= ledger.lastFilledIndex;

    tr.innerHTML = `
      <td class="cell-no">${row.no}</td>
      <td>${row.tanggal ? escapeHtml(row.tanggal) : ''}</td>
      <td>${escapeHtml(row.keterangan || '')}</td>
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

function renderRekapSakuLaundry() {
  const tbody = document.getElementById('rekapBody');
  const tfoot = document.getElementById('rekapFoot');
  if (!tbody || !tfoot) return;

  tbody.innerHTML = '';
  let sumSakuIn = 0;
  let sumSakuOut = 0;
  let sumSakuSisa = 0;
  let sumLaundryIn = 0;
  let sumLaundryOut = 0;
  let sumLaundrySisa = 0;

  state.participants.forEach((p) => {
    const s = computeParticipantPosSummary(p);
    sumSakuIn += s.sakuIn;
    sumSakuOut += s.sakuOut;
    sumSakuSisa += s.sakuSisa;
    sumLaundryIn += s.laundryIn;
    sumLaundryOut += s.laundryOut;
    sumLaundrySisa += s.laundrySisa;

    const tr = document.createElement('tr');
    tr.dataset.participantId = p.id;
    if (p.archived) tr.classList.add('row-empty');
    if (p.id === state.selectedParticipantId) tr.classList.add('row-selected');

    tr.innerHTML = `
      <td class="cell-no">${p.no}</td>
      <td>
        <button type="button" class="rekap-name-btn" title="Buka buku saku">${escapeHtml(p.name)}</button>
        ${p.archived ? '<span class="badge badge-archived" style="margin-left:6px;">Arsip</span>' : ''}
      </td>
      <td class="cell-num">
        <input type="number" class="rekap-input" min="0" step="100" value="${s.sakuIn}" data-pos="SAKU" aria-label="Uang Saku ${escapeHtml(p.name)}" />
      </td>
      <td class="cell-num text-rose">${formatRupiah(s.sakuOut)}</td>
      <td class="cell-balance ${s.sakuSisa < 0 ? 'is-negative' : ''}">${formatRupiah(s.sakuSisa)}</td>
      <td class="cell-num">
        <input type="number" class="rekap-input" min="0" step="100" value="${s.laundryIn}" data-pos="LAUNDRY" aria-label="Uang Laundry ${escapeHtml(p.name)}" />
      </td>
      <td class="cell-num text-rose">${formatRupiah(s.laundryOut)}</td>
      <td class="cell-balance ${s.laundrySisa < 0 ? 'is-negative' : ''}">${formatRupiah(s.laundrySisa)}</td>
    `;

    tr.querySelector('.rekap-name-btn').addEventListener('click', () => {
      state.selectedParticipantId = p.id;
      setActiveView('ledger');
      resetFormEditMode(p);
      renderAll();
    });

    tr.querySelectorAll('.rekap-input').forEach((input) => {
      input.addEventListener('change', () => {
        adjustPosOpeningBalance(p, input.dataset.pos, input.value);
      });
    });

    tr.addEventListener('click', (e) => {
      if (e.target.closest('input, button')) return;
      state.selectedParticipantId = p.id;
      saveState();
      renderNavigation();
      renderFormDropdowns();
      renderRekapSakuLaundry();
    });

    tbody.appendChild(tr);
  });

  tfoot.innerHTML = `
    <tr>
      <td colspan="2" style="text-align:center;">TOTAL</td>
      <td class="cell-num text-emerald">${formatRupiah(sumSakuIn)}</td>
      <td class="cell-num text-rose">${formatRupiah(sumSakuOut)}</td>
      <td class="cell-balance ${sumSakuSisa < 0 ? 'is-negative' : ''}">${formatRupiah(sumSakuSisa)}</td>
      <td class="cell-num text-emerald">${formatRupiah(sumLaundryIn)}</td>
      <td class="cell-num text-rose">${formatRupiah(sumLaundryOut)}</td>
      <td class="cell-balance ${sumLaundrySisa < 0 ? 'is-negative' : ''}">${formatRupiah(sumLaundrySisa)}</td>
    </tr>
  `;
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
function sanitizeSheetName(raw) {
  return String(raw).replace(/[:\\/?*\[\]]/g, '').trim().slice(0, 31);
}

function formatCleanDate(val) {
  if (!val) return '';
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return str.slice(0, 10);
}

function exportToXlsx() {
  if (typeof XLSX === 'undefined') {
    alert('Library SheetJS gagal dimuat. Periksa koneksi internet Anda.');
    return;
  }

  const wb = XLSX.utils.book_new();

  // 1. Sheet pertama: REKAP (ringkasan peserta aktif vs arsip)
  const activeCount = state.participants.filter((p) => !p.archived).length;
  const archivedCount = state.participants.length - activeCount;
  const minusCount = state.participants.filter((p) => computeParticipantLedger(p).isMinus).length;

  const rekapAoa = [
    ['REKAP PESERTA UANG SAKU SANLAT'],
    ['Peserta Aktif', activeCount, 'Peserta Arsip', archivedCount, 'Saldo Minus', minusCount],
    [],
    ['NO', 'NAMA', 'STATUS', 'TOTAL PEMASUKAN', 'TOTAL PENGELUARAN', 'SALDO AKHIR']
  ];
  state.participants.forEach((p) => {
    const ledger = computeParticipantLedger(p);
    rekapAoa.push([
      Number(p.no),
      p.name,
      p.archived ? 'Arsip' : 'Aktif',
      { t: 'n', v: ledger.totalIn, z: '#,##0' },
      { t: 'n', v: ledger.totalOut, z: '#,##0' },
      { t: 'n', v: ledger.balance, z: '#,##0' }
    ]);
  });

  const wsRekap = XLSX.utils.aoa_to_sheet(rekapAoa);
  wsRekap['!cols'] = [
    { wch: 6 },
    { wch: 28 },
    { wch: 12 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 }
  ];
  XLSX.utils.book_append_sheet(wb, wsRekap, 'REKAP');

  // 2. Sheet SAKU & LAUNDRY (layout persis SAKU & LAUNDRY.xlsx dengan rumus =D4-E4, =G4-H4, SUM)
  const slAoa = [
    ['', 'REKAP UANG SAKU & LAUNDRY SANLAT'],
    [],
    ['', 'No', 'Nama', 'Uang Saku', 'Keluar', 'Sisa', 'Uang Laundry', 'Keluar', 'Sisa']
  ];

  const startSlRow = 4;
  state.participants.forEach((p, idx) => {
    const rowNum = startSlRow + idx;
    const s = computeParticipantPosSummary(p);
    slAoa.push([
      '',
      Number(p.no),
      p.name,
      { t: 'n', v: s.sakuIn, z: '#,##0' },
      { t: 'n', v: s.sakuOut, z: '#,##0' },
      { t: 'n', f: `D${rowNum}-E${rowNum}`, v: s.sakuSisa, z: '#,##0' },
      { t: 'n', v: s.laundryIn, z: '#,##0' },
      { t: 'n', v: s.laundryOut, z: '#,##0' },
      { t: 'n', f: `G${rowNum}-H${rowNum}`, v: s.laundrySisa, z: '#,##0' }
    ]);
  });

  const lastSlRow = startSlRow + state.participants.length - 1;
  if (state.participants.length > 0) {
    slAoa.push([
      '',
      '',
      'TOTAL',
      { t: 'n', f: `SUM(D${startSlRow}:D${lastSlRow})`, v: 0, z: '#,##0' },
      { t: 'n', f: `SUM(E${startSlRow}:E${lastSlRow})`, v: 0, z: '#,##0' },
      { t: 'n', f: `SUM(F${startSlRow}:F${lastSlRow})`, v: 0, z: '#,##0' },
      { t: 'n', f: `SUM(G${startSlRow}:G${lastSlRow})`, v: 0, z: '#,##0' },
      { t: 'n', f: `SUM(H${startSlRow}:H${lastSlRow})`, v: 0, z: '#,##0' },
      { t: 'n', f: `SUM(I${startSlRow}:I${lastSlRow})`, v: 0, z: '#,##0' }
    ]);
  }

  const wsSL = XLSX.utils.aoa_to_sheet(slAoa);
  wsSL['!cols'] = [
    { wch: 3 },  // Kolom A (margin)
    { wch: 6 },  // Kolom B (No)
    { wch: 26 }, // Kolom C (Nama)
    { wch: 15 }, // Kolom D (Uang Saku)
    { wch: 14 }, // Kolom E (Keluar)
    { wch: 15 }, // Kolom F (Sisa)
    { wch: 15 }, // Kolom G (Uang Laundry)
    { wch: 14 }, // Kolom H (Keluar)
    { wch: 15 }  // Kolom I (Sisa)
  ];
  XLSX.utils.book_append_sheet(wb, wsSL, 'SAKU & LAUNDRY');

  // 3. Satu sheet per peserta aktif (layout berdampingan Saku B-G & Laundry I-N persis Uang Saku sanlat (1).xlsx)
  const usedSheetNames = new Set(['REKAP', 'SAKU & LAUNDRY']);
  state.participants
    .filter((p) => !p.archived)
    .forEach((p) => {
      let sheetName = sanitizeSheetName(p.name || p.no);
      if (!sheetName) sheetName = String(p.no);
      if (usedSheetNames.has(sheetName)) {
        sheetName = sanitizeSheetName(`${p.no}_${p.name}`);
      }
      if (!sheetName || usedSheetNames.has(sheetName)) return;
      usedSheetNames.add(sheetName);

      const sakuLedger = computeParticipantLedger(p, 'SAKU');
      const laundryLedger = computeParticipantLedger(p, 'LAUNDRY');
      const rowCount = Math.max(DEFAULT_ROW_COUNT, sakuLedger.rows.length, laundryLedger.rows.length);

      const aoa = [
        [], // Baris 1
        [], // Baris 2
        ['', '', `Nama: ${p.name}`], // Baris 3, Kolom C
        [], // Baris 4
        [
          '', 'NO', 'TANGGAL', 'KETERANGAN', 'PEMASUKAN', 'PENGELUARAN', 'UANG',
          '', 'NO', 'TANGGAL', 'KETERANGAN', 'PEMASUKAN', 'PENGELUARAN', 'UANG'
        ] // Baris 5: Saku (B-G), spacer (H), Laundry (I-N)
      ];

      for (let idx = 0; idx < rowCount; idx++) {
        const sr = sakuLedger.rows[idx] || {
          no: idx + 1, tanggal: '', keterangan: '', pemasukan: 0, pengeluaran: 0, uang: idx === 0 ? 0 : (sakuLedger.rows[idx - 1]?.uang || 0)
        };
        const lr = laundryLedger.rows[idx] || {
          no: idx + 1, tanggal: '', keterangan: '', pemasukan: 0, pengeluaran: 0, uang: idx === 0 ? 0 : (laundryLedger.rows[idx - 1]?.uang || 0)
        };
        const excelRow = idx + 6;
        const sakuFormula = idx === 0
          ? `E${excelRow}-F${excelRow}`
          : `G${excelRow - 1}+E${excelRow}-F${excelRow}`;
        const laundryFormula = idx === 0
          ? `L${excelRow}-M${excelRow}`
          : `N${excelRow - 1}+L${excelRow}-M${excelRow}`;

        aoa.push([
          '',
          idx + 1,
          formatCleanDate(sr.tanggal),
          sr.keterangan ? String(sr.keterangan).trim() : '',
          { t: 'n', v: Number(sr.pemasukan) || 0, z: '#,##0' },
          { t: 'n', v: Number(sr.pengeluaran) || 0, z: '#,##0' },
          { t: 'n', f: sakuFormula, v: Number(sr.uang) || 0, z: '#,##0' },
          '',
          idx + 1,
          formatCleanDate(lr.tanggal),
          lr.keterangan ? String(lr.keterangan).trim() : '',
          { t: 'n', v: Number(lr.pemasukan) || 0, z: '#,##0' },
          { t: 'n', v: Number(lr.pengeluaran) || 0, z: '#,##0' },
          { t: 'n', f: laundryFormula, v: Number(lr.uang) || 0, z: '#,##0' }
        ]);
      }

      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [
        { wch: 3 },  // A margin
        { wch: 5 },  // B NO Saku
        { wch: 14 }, // C TANGGAL Saku
        { wch: 24 }, // D KETERANGAN Saku
        { wch: 14 }, // E PEMASUKAN Saku
        { wch: 14 }, // F PENGELUARAN Saku
        { wch: 14 }, // G UANG Saku
        { wch: 3 },  // H spacer
        { wch: 5 },  // I NO Laundry
        { wch: 14 }, // J TANGGAL Laundry
        { wch: 20 }, // K KETERANGAN Laundry
        { wch: 14 }, // L PEMASUKAN Laundry
        { wch: 14 }, // M PENGELUARAN Laundry
        { wch: 14 }  // N UANG Laundry
      ];

      XLSX.utils.book_append_sheet(wb, ws, sheetName);
    });

  XLSX.writeFile(wb, `Uang_Saku_Sanlat_${new Date().toISOString().slice(0, 10)}.xlsx`);
  showToast('File XLSX berhasil di-export (format berdampingan Saku & Laundry).');
}

function importFromXlsx(file) {
  if (!file || typeof XLSX === 'undefined') return;
  const reader = new FileReader();
  reader.onload = (evt) => {
    try {
      const wb = XLSX.read(evt.target.result, { type: 'array' });
      const imported = [];
      let autoNo = 1;

      wb.SheetNames.forEach((sheetName) => {
        const cleanSheet = sheetName.trim();
        const upperSheet = cleanSheet.toUpperCase();
        // Lewati sheet tanpa nama (hanya angka seperti 4, 5, 20, 26), REKAP, SAKU & LAUNDRY, atau Copy of ...
        if (
          !cleanSheet ||
          /^\d+$/.test(cleanSheet) ||
          /^copy\s+of/i.test(cleanSheet) ||
          upperSheet === 'REKAP' ||
          upperSheet === 'SAKU & LAUNDRY'
        ) {
          return;
        }

        const ws = wb.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

        let partName = cleanSheet;
        let headerIdx = -1;
        let sakuCol = 1;    // Default B
        let laundryCol = -1; // Default I (8)

        for (let i = 0; i < Math.min(rows.length, 15); i++) {
          const row = rows[i];
          for (let c = 0; c < Math.min(row.length, 12); c++) {
            const cell = String(row[c] || '').trim();
            if (/^NAMA\s*:/i.test(cell)) {
              const inlineName = cell.replace(/^NAMA\s*:\s*/i, '').trim();
              const nextCell = String(row[c + 1] || '').trim();
              if (inlineName) partName = inlineName;
              else if (nextCell) partName = nextCell;
            }
            if (cell.toUpperCase() === 'NO' && String(row[c + 1] || '').trim().toUpperCase() === 'TANGGAL') {
              if (headerIdx < 0) {
                headerIdx = i;
                sakuCol = c;
              } else if (laundryCol < 0 && c > sakuCol + 4) {
                laundryCol = c;
              }
            }
          }
        }

        const sakuRows = [];
        const laundryRows = [];
        const startIdx = headerIdx >= 0 ? headerIdx + 1 : 5;

        for (let i = startIdx; i < rows.length; i++) {
          const r = rows[i];
          if (!r || r.length === 0) continue;

          // Saku
          const sTgl = formatExcelDate(r[sakuCol + 1]);
          const sKet = String(r[sakuCol + 2] || '').trim();
          const sIn = parseNumberCell(r[sakuCol + 3]);
          const sOut = parseNumberCell(r[sakuCol + 4]);
          if (sTgl || sKet || sIn > 0 || sOut > 0) {
            sakuRows.push({
              no: sakuRows.length + 1,
              tanggal: sTgl,
              keterangan: sKet,
              pemasukan: sIn,
              pengeluaran: sOut,
              pos: 'SAKU'
            });
          }

          // Laundry (kolom I-N bila ada)
          if (laundryCol >= 0) {
            const lTgl = formatExcelDate(r[laundryCol + 1]);
            const lKet = String(r[laundryCol + 2] || '').trim();
            const lIn = parseNumberCell(r[laundryCol + 3]);
            const lOut = parseNumberCell(r[laundryCol + 4]);
            if (lTgl || lKet || lIn > 0 || lOut > 0) {
              laundryRows.push({
                no: laundryRows.length + 1,
                tanggal: lTgl,
                keterangan: lKet,
                pemasukan: lIn,
                pengeluaran: lOut,
                pos: 'LAUNDRY'
              });
            }
          }
        }

        while (sakuRows.length < DEFAULT_ROW_COUNT) {
          sakuRows.push({ no: sakuRows.length + 1, tanggal: '', keterangan: '', pemasukan: 0, pengeluaran: 0, pos: 'SAKU' });
        }
        while (laundryRows.length < DEFAULT_ROW_COUNT) {
          laundryRows.push({ no: laundryRows.length + 1, tanggal: '', keterangan: '', pemasukan: 0, pengeluaran: 0, pos: 'LAUNDRY' });
        }

        const partNo = autoNo++;
        imported.push({
          id: `p-${partNo}`,
          no: partNo,
          name: partName,
          archived: false,
          rows: sakuRows,
          laundryRows
        });
      });

      if (imported.length === 0) {
        alert('Tidak ditemukan sheet peserta bernama yang valid pada file XLSX.');
        return;
      }

      state.participants = imported;
      state.selectedParticipantId = imported[0].id;
      saveState();
      resetFormEditMode(imported[0]);
      renderAll();
      showToast(`Berhasil import ${imported.length} peserta bernama (sheet tanpa nama dilewati).`);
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
  const pos = getActiveBookPos();
  const ledger = computeParticipantLedger(p, pos);
  const lines = ['NO_PESERTA,NAMA,POS,NO,TANGGAL,KETERANGAN,PEMASUKAN,PENGELUARAN,UANG'];
  ledger.rows.forEach((r) => {
    lines.push([
      Number(p.no),
      `"${p.name.replace(/"/g, '""')}"`,
      pos,
      r.no,
      `"${formatCleanDate(r.tanggal)}"`,
      `"${(r.keterangan || '').replace(/"/g, '""')}"`,
      Number(r.pemasukan) || 0,
      Number(r.pengeluaran) || 0,
      Number(r.uang) || 0
    ].join(','));
  });
  const prefix = pos === 'LAUNDRY' ? 'Buku_Laundry' : 'Buku_Saku';
  downloadTextFile(lines.join('\n'), `${prefix}_No_${p.no}_${p.name}.csv`, 'text/csv;charset=utf-8;');
  showToast(`CSV ${pos === 'LAUNDRY' ? 'Buku Laundry' : 'Buku Saku'} berhasil di-download.`);
}

function exportRekapCsv() {
  const lines = ['NO,NAMA,UANG_SAKU,KELUAR_SAKU,SISA_SAKU,UANG_LAUNDRY,KELUAR_LAUNDRY,SISA_LAUNDRY'];
  state.participants.forEach((p) => {
    const s = computeParticipantPosSummary(p);
    lines.push([
      Number(p.no),
      `"${p.name.replace(/"/g, '""')}"`,
      s.sakuIn,
      s.sakuOut,
      s.sakuSisa,
      s.laundryIn,
      s.laundryOut,
      s.laundrySisa
    ].join(','));
  });
  downloadTextFile(lines.join('\n'), `Rekap_Saku_Laundry_${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8;');
  showToast('CSV Rekap Saku & Laundry berhasil di-download.');
}

function exportAllCsv() {
  const lines = ['NO_PESERTA,NAMA,POS,NO,TANGGAL,KETERANGAN,PEMASUKAN,PENGELUARAN,UANG'];
  state.participants.forEach((p) => {
    ['SAKU', 'LAUNDRY'].forEach((pos) => {
      const ledger = computeParticipantLedger(p, pos);
      ledger.rows.forEach((r) => {
        if (!r.filled) return;
        lines.push([
          Number(p.no),
          `"${p.name.replace(/"/g, '""')}"`,
          pos,
          r.no,
          `"${formatCleanDate(r.tanggal)}"`,
          `"${(r.keterangan || '').replace(/"/g, '""')}"`,
          Number(r.pemasukan) || 0,
          Number(r.pengeluaran) || 0,
          Number(r.uang) || 0
        ].join(','));
      });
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
            name: String(r.NAMA || r.NAMA_PESERTA || `Peserta ${pNo}`),
            archived: String(r.STATUS || '').toLowerCase() === 'arsip',
            rows: createEmptyRows(DEFAULT_ROW_COUNT, 'SAKU'),
            laundryRows: createEmptyRows(DEFAULT_ROW_COUNT, 'LAUNDRY')
          });
        }
        const pObj = byNo.get(pNo);
        const pos = normalizePos(r.POS);
        const bookRows = getBookRows(pObj, pos);
        const rowNo = parseInt(r.NO, 10) || 1;
        ensureRowCapacity(pObj, rowNo, pos);
        bookRows[rowNo - 1] = {
          no: rowNo,
          tanggal: formatCleanDate(r.TANGGAL || ''),
          keterangan: String(r.KETERANGAN || ''),
          pemasukan: Number(r.PEMASUKAN) || 0,
          pengeluaran: Number(r.PENGELUARAN) || 0,
          pos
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
      state = sanitizeState(parsed);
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
      state = sanitizeState(data);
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
  // Tab Utama: Buku Saku vs Buku Laundry vs Rekap Saku & Laundry
  document.querySelectorAll('.view-tabs .view-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      setActiveView(btn.dataset.view);
      if (btn.dataset.view === 'ledger' || btn.dataset.view === 'laundry') {
        resetFormEditMode();
      }
      renderAll();
    });
  });

  // Tombol Rekap Saku & Laundry
  document.getElementById('btnExportRekapCsv').addEventListener('click', exportRekapCsv);
  document.getElementById('btnPrintRekap').addEventListener('click', () => window.print());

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

  // Sinkronkan dropdown Buku/Pos di form dengan tab yang ditampilkan
  document.getElementById('txPos').addEventListener('change', (e) => {
    const targetPos = normalizePos(e.target.value);
    const p = getSelectedParticipant();
    if (!editingRowNo && p) {
      document.getElementById('txRowNo').value = getNextEmptyRowNo(p, targetPos);
    }
  });

  // Tambah baris baru pada buku yang sedang aktif (Saku atau Laundry)
  document.getElementById('btnAddRow').addEventListener('click', () => {
    const p = getSelectedParticipant();
    if (!p) return;
    const pos = getActiveBookPos();
    const bookRows = getBookRows(p, pos);
    ensureRowCapacity(p, bookRows.length + 1, pos);
    saveState();
    renderLedger();
    showToast(`Baris #${bookRows.length} ditambahkan ke ${pos === 'LAUNDRY' ? 'Buku Laundry' : 'Buku Saku'}.`);
  });

  // Export / Import XLSX, CSV, JSON, Sync
  document.getElementById('btnExportXlsx').addEventListener('click', exportToXlsx);
  document.getElementById('importXlsxInput').addEventListener('change', (e) => {
    importFromXlsx(e.target.files[0]);
    e.target.value = '';
  });
  document.getElementById('btnExportCsv').addEventListener('click', exportCurrentCsv);

  document.getElementById('saveStatus').addEventListener('click', () => {
    document.getElementById('gsheetUrlInput').value = localStorage.getItem(GSHEET_URL_KEY) || '';
    document.getElementById('eventCodeInput').value = activeEventCode;
    openModal('modalSync');
  });

  document.getElementById('btnSyncModal').addEventListener('click', () => {
    document.getElementById('gsheetUrlInput').value = localStorage.getItem(GSHEET_URL_KEY) || '';
    document.getElementById('eventCodeInput').value = activeEventCode;
    openModal('modalSync');
  });

  document.getElementById('btnConnectEvent').addEventListener('click', () => {
    const code = document.getElementById('eventCodeInput').value;
    connectEventCode(code, true);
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
    if (confirm('Reset seluruh data ke 24 peserta awal dari Uang Saku sanlat (1).xlsx?')) {
      state = createSeedData();
      saveState();
      resetFormEditMode();
      renderAll();
      closeModal('modalSync');
      showToast('Data dikembalikan ke 24 peserta awal.');
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initEvents();
  document.getElementById('eventCodeInput').value = activeEventCode;
  resetFormEditMode();
  renderAll();
  if (initFirebase()) {
    connectEventCode(activeEventCode, false);
  }
  window.addEventListener('offline', () => {
    if (db) setSyncStatus('offline', 'Offline/Cache');
  });
  window.addEventListener('online', () => {
    if (db) connectEventCode(activeEventCode, false);
  });
});
