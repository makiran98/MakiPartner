import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: "AIzaSyD7rr4OQ_QK0UDG2HQryqm0Lk_0ASfs05I",
  authDomain: "makipartner.firebaseapp.com",
  projectId: "makipartner",
  storageBucket: "makipartner.firebasestorage.app",
  messagingSenderId: "542918868673",
  appId: "1:542918868673:web:a62e3d3fa54e58b8128362"
};

// Initialize Firebase once
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();

export default app;
