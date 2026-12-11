import { initializeApp, getApps } from 'firebase/app';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from './firebase-erp-config.json' with { type: 'json' };

const ERP_SERVER_APP_NAME = 'jhf-erp-server';
const app =
  getApps().find((existing) => existing.name === ERP_SERVER_APP_NAME) ||
  initializeApp(firebaseConfig, ERP_SERVER_APP_NAME);

export const firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  serverTimestamp,
};

export default firestore;
