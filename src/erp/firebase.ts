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
import firebaseConfig from './firebase-erp-config.json';

const ERP_CLIENT_APP_NAME = 'jhf-erp-client';
const app =
  getApps().find((existing) => existing.name === ERP_CLIENT_APP_NAME) ||
  initializeApp(firebaseConfig, ERP_CLIENT_APP_NAME);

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
