/**
 * Konfigurasi Firebase Firestore untuk Sinkronisasi Lintas Perangkat
 *
 * CARA MENGAKTIFKAN SYNC FIREBASE:
 * 1. Buka https://console.firebase.google.com/ -> buat project baru (atau pakai yang ada).
 * 2. Tambahkan Web App (ikon </>), lalu salin object `firebaseConfig` ke bawah ini.
 * 3. Aktifkan Cloud Firestore (Build -> Firestore Database -> Create database).
 * 4. Tambahkan domain GitHub Pages Anda ke Authorized Domains:
 *    Firebase Console -> Authentication -> Settings -> Authorized domains
 *    Tambahkan: `haikal77muus-alt.github.io` (ganti sesuai username GitHub Anda).
 * 5. Contoh aturan Firestore Rules (sesuaikan keamanan jika memakai Firebase Auth):
 *
 *    rules_version = '2';
 *    service cloud.firestore {
 *      match /databases/{database}/documents {
 *        match /sanlat_events/{eventCode} {
 *          // Untuk produksi, batasi dengan request.auth != null atau kode rahasia
 *          allow read, write: if eventCode.size() >= 3 && eventCode.size() <= 64;
 *        }
 *      }
 *    }
 *
 * Catatan: Selama nilai apiKey/projectId masih placeholder "YOUR_...",
 * aplikasi otomatis berjalan aman dalam mode "Cache Lokal" (localStorage).
 */

export const COLLECTION_NAME = 'sanlat_events';
export const DEFAULT_EVENT_CODE = 'sanlat-2026';

export const firebaseConfig = {
  apiKey: 'YOUR_FIREBASE_API_KEY',
  authDomain: 'YOUR_PROJECT_ID.firebaseapp.com',
  projectId: 'YOUR_PROJECT_ID',
  storageBucket: 'YOUR_PROJECT_ID.firebasestorage.app',
  messagingSenderId: 'YOUR_SENDER_ID',
  appId: 'YOUR_APP_ID'
};
