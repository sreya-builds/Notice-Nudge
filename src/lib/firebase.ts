import { initializeApp } from "firebase/app";
import {
  getAuth,
  signInAnonymously,
  type User,
} from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// Replace this block with the real firebaseConfig copied from
// your NoticeNudge Firebase project.
const firebaseConfig = {
  apiKey: "AIzaSyD4Gs2SrtPPciVbAlfo0Za__fcvcAsV4-w",
  authDomain: "notice-nudge.firebaseapp.com",
  projectId: "notice-nudge",
  storageBucket: "notice-nudge.firebasestorage.app",
  messagingSenderId: "221108413499",
  appId: "1:221108413499:web:7f71ca91f89fc8235d281e"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

let anonymousUserPromise: Promise<User> | null = null;

async function createAnonymousUser(): Promise<User> {
  await auth.authStateReady();

  if (auth.currentUser) {
    return auth.currentUser;
  }

  const credential = await signInAnonymously(auth);
  return credential.user;
}

export function ensureAnonymousUser(): Promise<User> {
  if (!anonymousUserPromise) {
    anonymousUserPromise = createAnonymousUser().catch((error) => {
      anonymousUserPromise = null;
      throw error;
    });
  }

  return anonymousUserPromise;
}