/* ---------- FIREBASE CONFIG ----------
   Isi nilai di bawah dengan konfigurasi dari Firebase Console:
   Project settings → Your apps → Web app → "firebaseConfig".
   Nilai ini memang publik (aman ada di repo); keamanan data diatur
   oleh Firestore Rules, bukan oleh kerahasiaan config ini.
   Selama apiKey masih kosong, fitur Sinkron Cloud nonaktif dan
   website tetap berjalan normal memakai penyimpanan lokal. */
const FIREBASE_CONFIG = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};
