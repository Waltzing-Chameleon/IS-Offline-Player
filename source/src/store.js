// Storage: IndexedDB, falling back to localStorage, then memory (with a warning).
(function (root) {
const IS = root.IS = root.IS || {};
const WAIT = 10000;
let db = null, mode = 'memory', opening = null; const mem = new Map(), turn = {};
const clone = v => JSON.parse(JSON.stringify(v));
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const timed = p => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(Error('Storage did not answer.')), WAIT); })]).finally(() => clearTimeout(t)); };
// Phones can drop the connection while the app is in the background, so it is reopened whenever it is needed.
const connect = () => opening || (opening = timed((async () => {
  const r = indexedDB.open('ironsworn', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv');
  const d = await req(r), gone = () => { if (db === d) db = null; };
  d.onclose = gone; d.onversionchange = () => { d.close(); gone(); }; db = d;
})()).finally(() => { opening = null; }));
// Settles when the transaction does: a request can succeed and still be lost if its transaction fails.
const tx = (m, fn) => timed(new Promise((ok, no) => { const t = db.transaction('kv', m); let out; t.oncomplete = () => ok(out); t.onabort = () => out === false ? ok(out) : no(t.error || Error('Storage failed.')); fn(t.objectStore('kv'), v => { out = v; }); }));
const run = async (m, fn) => {
  const d = db;
  if (d) try { return await tx(m, fn); } catch (e) { if (db === d) { db = null; try { d.close(); } catch (_) {} } }
  if (!db) await connect();
  return tx(m, fn);
};
const stale = (now, known) => !!(known && now && !known.has(now.updated));
IS.store = {
  get mode() { return mode; },
  async open() {
    try { await run('readonly', o => { o.count(); }); mode = 'idb'; navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); return; } catch (e) { db = null; }
    try { localStorage.setItem('is:t', '1'); localStorage.removeItem('is:t'); mode = 'local'; } catch (e) { mode = 'memory'; }
  },
  async all() {
    if (mode === 'idb') return run('readonly', (o, done) => { const k = o.getAllKeys(), v = o.getAll(); v.onsuccess = () => done(Object.fromEntries(k.result.map((x, i) => [x, v.result[i]]))); });
    if (mode === 'local') { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('is:')) try { o[k.slice(3)] = JSON.parse(localStorage.getItem(k)); } catch (e) {} } return o; }
    return Object.fromEntries(mem);
  },
  // With `known` (the versions this window has seen), refuses to replace a version it hasn't seen and returns false.
  async set(k, v, known) {
    const data = clone(v), n = turn[k] = (turn[k] || 0) + 1; let again = false;
    if (mode === 'idb') return run('readwrite', (o, done) => {
      if (again && turn[k] !== n) return done(true); // a newer save of the same thing has gone ahead of this retry
      again = true; done(true);
      // The write is queued at once and rolled back if the check fails, so closing the app straight after a save rarely loses it.
      if (known) { const g = o.get(k); g.onsuccess = () => { if (stale(g.result, known)) { done(false); o.transaction.abort(); } }; }
      o.put(data, k);
    });
    if (mode === 'local') { let now = null; try { now = JSON.parse(localStorage.getItem('is:' + k)); } catch (e) {} if (stale(now, known)) return false; localStorage.setItem('is:' + k, JSON.stringify(data)); return true; }
    mem.set(k, data); return true;
  },
  async del(k) { turn[k] = (turn[k] || 0) + 1; if (mode === 'idb') return run('readwrite', o => { o.delete(k); }); if (mode === 'local') return localStorage.removeItem('is:' + k); mem.delete(k); },
};
})(typeof globalThis !== 'undefined' ? globalThis : self);
