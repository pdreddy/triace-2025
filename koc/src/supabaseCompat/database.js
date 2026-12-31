// Stands in for firebase/database (see ../supabaseDb.js for what is and is not supported).
import { database } from './client.js';
export const getDatabase = () => database;
export const { ref, child, get, onValue, set, update, remove, push, runTransaction, query, orderByChild, equalTo, endBefore, limitToLast, serverTimestamp } = database;
