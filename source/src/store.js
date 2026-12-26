// Storage: IndexedDB, falling back to localStorage, then memory (with a warning).
(function (root) {
const IS = root.IS = root.IS || {};
let db = null, mode = 'memory'; const mem = new Map();
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const st = m => db.transaction('kv', m).objectStore('kv');
IS.store = {
  get mode() { return mode; },
  async open() {
    try { const r = indexedDB.open('ironsworn', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); db = await req(r); await req(st('readonly').count()); mode = 'idb'; navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); return; } catch (e) { db = null; }
    try { localStorage.setItem('is:t', '1'); localStorage.removeItem('is:t'); mode = 'local'; } catch (e) { mode = 'memory'; }
  },
  async all() {
    if (mode === 'idb') { const s = st('readonly'), [k, v] = await Promise.all([req(s.getAllKeys()), req(s.getAll())]); return Object.fromEntries(k.map((x, i) => [x, v[i]])); }
    if (mode === 'local') { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('is:')) o[k.slice(3)] = JSON.parse(localStorage.getItem(k)); } return o; }
    return Object.fromEntries(mem);
  },
  async set(k, v) { if (mode === 'idb') return req(st('readwrite').put(JSON.parse(JSON.stringify(v)), k)); if (mode === 'local') return localStorage.setItem('is:' + k, JSON.stringify(v)); mem.set(k, v); },
  async del(k) { if (mode === 'idb') return req(st('readwrite').delete(k)); if (mode === 'local') return localStorage.removeItem('is:' + k); mem.delete(k); },
};
})(typeof globalThis !== 'undefined' ? globalThis : self);
