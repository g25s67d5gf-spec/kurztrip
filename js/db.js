// Lokale Datenhaltung in IndexedDB. Nichts davon landet im GitHub-Repository.
//
// Jeder Trip hat seine eigene Datenbank. Die erste (ursprüngliche) heißt „kurztrip“,
// weitere „kurztrip-<id>“. Welcher Trip gerade offen ist, steht in localStorage.
export const LEGACY_DB = 'kurztrip';
const DB_VERSION = 2;
const CURRENT_KEY = 'kurztrip-current-db';
const REGISTRY_KEY = 'kurztrip-dbs';
export const STORES = ['meta', 'days', 'entries', 'images', 'files', 'packing'];

let currentName = localStorage.getItem(CURRENT_KEY) || LEGACY_DB;
let dbPromise;
let dbHandle;

export function currentDb() {
  return currentName;
}

/** Schlüssel für Geräte-Einstellungen, die pro Trip gelten (Enthüllung gesehen usw.). */
export function tripKey(base) {
  return currentName === LEGACY_DB ? base : `${base}:${currentName}`;
}

function registry() {
  try { return JSON.parse(localStorage.getItem(REGISTRY_KEY) || '[]'); } catch { return []; }
}
function register(name) {
  const list = registry();
  if (!list.includes(name)) { list.push(name); localStorage.setItem(REGISTRY_KEY, JSON.stringify(list)); }
}
function unregister(name) {
  localStorage.setItem(REGISTRY_KEY, JSON.stringify(registry().filter((n) => n !== name)));
}

/** Alle Trip-Datenbanken auf diesem Gerät. */
export async function listDbNames() {
  const names = new Set(registry());
  if (indexedDB.databases) {
    try {
      for (const d of await indexedDB.databases()) {
        if (d.name && (d.name === LEGACY_DB || d.name.startsWith(LEGACY_DB + '-'))) names.add(d.name);
      }
    } catch { /* nicht unterstützt */ }
  }
  names.add(currentName);
  return [...names];
}

/** Wechselt den geöffneten Trip. */
export async function switchDb(name) {
  if (dbHandle) { dbHandle.close(); dbHandle = null; }
  dbPromise = null;
  currentName = name;
  localStorage.setItem(CURRENT_KEY, name);
  register(name);
}

export function newDbName(uid) {
  return `${LEGACY_DB}-${uid}`;
}

function openNamed(name) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const store of STORES) {
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
}

/** Führt fn mit einer anderen Trip-Datenbank aus (ohne den aktuellen Trip zu wechseln). */
export async function withDb(name, fn) {
  if (name === currentName) return fn(await open());
  const db = await openNamed(name);
  try { return await fn(db); } finally { db.close(); }
}

export async function readFrom(db, store, id) {
  return reqP(id === undefined ? db.transaction(store).objectStore(store).getAll() : db.transaction(store).objectStore(store).get(id));
}

export async function replaceAllIn(db, data) {
  const tx = db.transaction(STORES, 'readwrite');
  for (const name of STORES) {
    const store = tx.objectStore(name);
    store.clear();
    for (const item of data[name] || []) store.put(item);
  }
  return done(tx);
}

export async function deleteDb(name) {
  if (name === currentName && dbHandle) { dbHandle.close(); dbHandle = null; dbPromise = null; }
  unregister(name);
  await new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
}

function open() {
  if (dbPromise) return dbPromise;
  register(currentName);
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(currentName, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // Öffnet eine neuere App-Version die Datenbank, gibt diese Seite sie frei.
      db.onversionchange = () => { db.close(); location.reload(); };
      dbHandle = db;
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    // Eine ältere, noch offene App-Instanz blockiert das Update der Datenbank.
    req.onblocked = () => {
      window.dispatchEvent(new CustomEvent('kurztrip-db-blocked'));
    };
  });
  return dbPromise;
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function reqP(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAll(store) {
  const db = await open();
  return reqP(db.transaction(store).objectStore(store).getAll());
}

export async function get(store, id) {
  const db = await open();
  return reqP(db.transaction(store).objectStore(store).get(id));
}

export async function put(store, value) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
  return done(tx);
}

export async function remove(store, id) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(id);
  return done(tx);
}

/** Ersetzt alle Daten in einer einzigen Transaktion (für Import und Zurücksetzen). */
export async function replaceAll(data) {
  return replaceAllIn(await open(), data);
}

export async function dumpAll() {
  const out = {};
  for (const name of STORES) out[name] = await getAll(name);
  return out;
}

/** Bittet den Browser, die Daten nicht automatisch zu löschen. */
export async function requestPersistence() {
  if (navigator.storage && navigator.storage.persist) {
    try { return await navigator.storage.persist(); } catch { return false; }
  }
  return false;
}
