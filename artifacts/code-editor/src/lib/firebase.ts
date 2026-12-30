import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  GoogleAuthProvider,
  type Auth,
} from "firebase/auth";
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentSingleTabManager,
  type Firestore,
} from "firebase/firestore";
import { Capacitor } from "@capacitor/core";

// Project: drevix-ai-b1513 (web app config is public by design)
const firebaseConfig = {
  apiKey: "AIzaSyCQWmbl68rkxrO6PFX8dalygo-8j5nlM1I",
  authDomain: "drevix-ai-b1513.firebaseapp.com",
  databaseURL: "https://drevix-ai-b1513-default-rtdb.firebaseio.com",
  projectId: "drevix-ai-b1513",
  storageBucket: "drevix-ai-b1513.firebasestorage.app",
  messagingSenderId: "250148268483",
  appId: "1:250148268483:web:5b140de589de288bec7576",
};

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

function makeAuth(): Auth {
  if (Capacitor.isNativePlatform()) {
    try {
      // Inside the Android WebView we sign in natively and only need token storage.
      return initializeAuth(app, { persistence: indexedDBLocalPersistence });
    } catch {
      return getAuth(app);
    }
  }
  return getAuth(app);
}

function makeDb(): Firestore {
  try {
    // Offline cache: projects open instantly from the phone, then sync in background.
    return initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentSingleTabManager(undefined) }),
      ignoreUndefinedProperties: true,
    });
  } catch {
    return getFirestore(app);
  }
}

export const auth = makeAuth();
export const db = makeDb();
export const googleProvider = new GoogleAuthProvider();
