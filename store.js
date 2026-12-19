// Merkwort – Ereignisprotokoll (IndexedDB). Nur anhängen, nie überschreiben.
// Eigene Schicht: später kann hier ein anderes Backend (Sync, Capacitor) dahinter.
(function(){
'use strict';
const DB = 'merkwort', STORE = 'events', DEV_KEY = 'merkwort.device';
const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
function deviceId(){
  let d = null; try { d = localStorage.getItem(DEV_KEY); } catch(e){}
  if (!d){ d = uuid(); try { localStorage.setItem(DEV_KEY, d); } catch(e){} }
  return d;
}
let dbp = null;
function db(){
  if (!dbp) dbp = new Promise((res, rej) => {
    if (!('indexedDB' in window)) return rej(new Error('no indexedDB'));
    const rq = indexedDB.open(DB, 1);
    rq.onupgradeneeded = () => { const s = rq.result.createObjectStore(STORE, {keyPath:'id'}); s.createIndex('ts', 'ts'); };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
  return dbp;
}
const tx = (mode, fn) => db().then(d => new Promise((res, rej) => {
  const t = d.transaction(STORE, mode), s = t.objectStore(STORE); let out;
  const r = fn(s); if (r) r.onsuccess = () => { out = r.result; };
  t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
}));
const DEVICE = deviceId();
window.MerkLog = {
  device: DEVICE,
  uuid,
  // ev: {type, ...}; ergänzt id, ts, tz, device, user (bis zum Login: null)
  add(ev){
    const e = {id: uuid(), ts: Date.now(), tz: -new Date().getTimezoneOffset(), device: DEVICE, user: null, ...ev};
    return tx('readwrite', s => s.add(e)).then(() => e).catch(err => { console.warn('MerkLog', err); return e; });
  },
  all(){ return tx('readonly', s => s.getAll()).then(a => (a || []).sort((x, y) => x.ts - y.ts)); },
  count(){ return tx('readonly', s => s.count()); },
  importMany(list){ return tx('readwrite', s => { list.forEach(e => e && e.id && s.put(e)); }); }
};
})();
