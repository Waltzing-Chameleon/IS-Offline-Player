// Browser checks on the built app. Build first, then: npm run test:browser
import { test, before, after } from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url)), OLD = JSON.parse(fs.readFileSync(new URL('first-version-backup.json', import.meta.url), 'utf8'));
const PHONE = { width: 390, height: 844 }, SMALL = { width: 320, height: 568 }, DESK = { width: 1440, height: 900 };
const TYPES = { html: 'text/html', js: 'text/javascript', webmanifest: 'application/manifest+json', png: 'image/png', webp: 'image/webp' };
const swap = {}; // path -> replacement text, or null for a missing file
let browser, server, url;
before(async () => {
  server = http.createServer((q, r) => {
    const p = new URL(q.url, 'http://x').pathname.replace(/\/$/, '/index.html'), f = path.join(ROOT, path.normalize(p));
    if (swap[p] === null || (swap[p] === undefined && !fs.existsSync(f))) { r.statusCode = 404; return r.end(); }
    r.setHeader('content-type', TYPES[p.split('.').pop()] || 'text/plain'); r.end(swap[p] ?? fs.readFileSync(f));
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok)); url = `http://127.0.0.1:${server.address().port}/`; browser = await chromium.launch();
});
after(async () => { await browser.close(); server.closeAllConnections(); server.close(); });

const copy = o => JSON.parse(JSON.stringify(o));
const camp = (id, name, change = () => {}) => { const c = copy(OLD.campaign); c.id = id; c.name = name; change(c); return c; };
const until = async (p, fn, arg) => { for (let i = 0; i < 250; i++) { if (await p.evaluate(fn, arg)) return; await p.waitForTimeout(40); } assert.fail('timed out: ' + fn); }; // unlike waitForFunction, waits on promises too
const ready = p => p.waitForFunction(() => globalThis.__app);
const load = async p => { await p.goto(url); await ready(p); return p; };
// Fills storage directly, the way an earlier version of the app would have left it.
const seed = (p, camps, current) => p.evaluate(async ([camps, current]) => { for (const c of camps) await IS.store.set('c:' + c.id, c); await IS.store.set('meta', { current }); }, [camps, current]);
const scene = async (t, { size = PHONE, camps = [], current = camps[0] && camps[0].id, errors = true } = {}) => {
  const cx = await browser.newContext({ viewport: size, acceptDownloads: true }); t.after(() => cx.close()); cx.setDefaultTimeout(8000);
  const seen = []; cx.on('weberror', e => seen.push(e.error().message));
  const p = await cx.newPage(); await load(p); if (camps.length) { await seed(p, camps, current); await load(p); }
  t.after(() => { if (errors) assert.deepEqual(seen, []); }); return { cx, p };
};
const write = async (p, text) => { await p.fill('#draft', text); await p.click('.go'); await p.click('.sheet [data-a=story]'); await p.waitForSelector(`#main >> text=${text}`); };
const stored = (p, id) => p.evaluate(id => IS.store.all().then(o => o['c:' + id] && o['c:' + id].log.filter(e => e.kind === 'story').map(e => e.text)), id);
const saved = async (p, id, text) => { for (let i = 0; i < 100; i++) { if ((await stored(p, id) || []).includes(text)) return; await p.waitForTimeout(30); } assert.fail('not saved: ' + text); };
const shown = (p, text) => p.waitForFunction(t => document.body.innerText.includes(t), text);
const paste = async (p, o) => { await p.click('nav [data-v=more]'); await p.click('[data-a=restore]'); await p.fill('.sheet textarea', JSON.stringify(o)); await p.click('.sheet [data-a=readpaste]'); };
const breakStorage = p => p.evaluate(() => { IDBDatabase.prototype.realTx = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = () => { throw new DOMException('The connection is closing', 'InvalidStateError'); }; IDBFactory.prototype.realOpen = IDBFactory.prototype.open; IDBFactory.prototype.open = () => { throw Error('blocked'); }; });
const fixStorage = p => p.evaluate(() => { IDBDatabase.prototype.transaction = IDBDatabase.prototype.realTx; IDBFactory.prototype.open = IDBFactory.prototype.realOpen; });

test('create a campaign, make a move, close and reopen', async t => {
  const { cx, p } = await scene(t); await p.click('[data-a=create]'); await p.fill('#i-n\\.char', 'Kara'); await p.click('[data-a=nnext]'); await p.click('[data-a=nrstats]'); await p.click('[data-a=nnext]'); await p.click('[data-a=nrassets]');
  for (let i = 0; i < 30 && await p.$('[data-a=nnext]'); i++) await p.click('[data-a=nnext]');
  await p.fill('#draft', 'I climb the icy cliff'); await p.click('.go'); await p.click('.sheet [data-a=sug]'); await p.click('.sheet [data-a=roll]');
  await p.waitForFunction(() => __app.s.roll); const roll = await p.evaluate(() => __app.s.roll.ch.join()); const id = await p.evaluate(() => __app.s.id);
  await until(p, id => IS.store.all().then(o => !!o['c:' + id].roll), id); await p.close();
  const q = await load(await cx.newPage()); assert.equal(await q.evaluate(() => __app.s.roll.ch.join()), roll); assert.equal(await q.evaluate(() => __app.s.char.name), 'Kara');
  await q.click('[data-a=resume]'); while (await q.$('.sheet [data-a=accept]:disabled')) await q.click('.sheet [data-a=choose]:not([aria-pressed=true]):not(:disabled)'); await q.click('.sheet [data-a=accept]');
  assert.equal(await q.evaluate(() => __app.s.log.at(-1).kind), 'move');
});
for (const [n, size] of Object.entries({ phone: PHONE, 'small phone': SMALL, desktop: DESK })) test(`a first-version campaign opens on every screen: ${n}`, async t => {
  const { p } = await scene(t, { size, camps: [OLD.campaign] }); assert.equal(await p.evaluate(() => __app.s.name), 'The First Winter');
  for (const v of ['char', 'quests', 'map', 'oracles', 'more']) { await p.click(`nav [data-v=${v}]`); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), v + ' overflows'); assert.ok(!await p.evaluate(() => document.querySelector('#toast').classList.contains('show')), v); }
});
test('backup and restore', async t => {
  const { p } = await scene(t, { camps: [OLD.campaign] }); await write(p, 'Before the backup.'); await p.click('nav [data-v=more]');
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-a=backup]')]); const b = JSON.parse(fs.readFileSync(await d.path(), 'utf8'));
  await p.click('nav [data-v=play]'); await write(p, 'After the backup.'); await paste(p, b); await p.click('.sheet [data-a=yes]'); await shown(p, 'Before the backup.');
  await until(p, () => IS.store.all().then(o => !JSON.stringify(o['c:firstwinter'].log).includes('After the backup.'))); await write(p, 'Playing on.'); await saved(p, 'firstwinter', 'Playing on.'); assert.ok(!(await stored(p, 'firstwinter')).includes('After the backup.'));
});
// A campaign with `n` journal entries, all written `days` days ago.
const played = (id, n, days) => camp(id, id, c => { const ts = Date.now() - days * 864e5; c.created = c.updated = ts; c.combat = c.roll = null; c.log = Array.from({ length: n }, (_, i) => ({ id: 'e' + i, ts, kind: 'story', text: 'Entry ' + i })); });
const record = (p, id) => p.evaluate(id => IS.store.all().then(o => ((o.meta || {}).backup || {})[id]), id);
const bar = p => p.locator('.remind').count();
test('the backup reminder follows play, not the calendar', async t => {
  for (const [n, days, due] of [[29, 0, 0], [30, 0, 1], [4, 60, 0], [5, 6, 0], [5, 8, 1]]) { const { p } = await scene(t, { camps: [played('a', n, days)] }); assert.equal(await bar(p), due, `${n} entries, ${days} days`); }
});
test('backing up clears the reminder until there is enough new play', async t => {
  for (const size of [SMALL, PHONE, DESK]) {
    const { p } = await scene(t, { size, camps: [played('a', 40, 1)] }); await shown(p, 'No backup recorded yet.'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#main').clientHeight > 100 && document.querySelector('nav').getBoundingClientRect().bottom <= innerHeight + 1));
    await p.focus('#draft'); assert.equal(await p.locator('.remind').isVisible(), size === DESK, 'in the way of typing'); await p.evaluate(() => document.activeElement.blur());
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('.remind [data-a=backup]')]); const b = JSON.parse(fs.readFileSync(await d.path(), 'utf8')); assert.equal(b.campaign.log.length, 40);
    await p.waitForFunction(() => !document.querySelector('.remind')); await until(p, () => IS.store.all().then(o => !!(o.meta.backup || {}).a)); await load(p); assert.equal(await bar(p), 0);
    await write(p, 'One more.'); await p.click('nav [data-v=more]'); await shown(p, '1 new entry since');
    await p.evaluate(() => { for (let i = 0; i < 29; i++) IS.addStory(__app.s, 'More ' + i); }); if (size !== DESK) await p.click('nav [data-v=play]'); assert.equal(await bar(p), 0, 'appears mid-session');
    await p.click('nav [data-v=more]'); await p.click('[data-a=session]'); await shown(p, '31 new entries since your last backup.');
  }
});
test('Later hides the backup reminder for three days', async t => {
  const { p } = await scene(t, { camps: [played('a', 40, 1)] }); await p.click('[data-a=later]'); assert.equal(await bar(p), 0); await until(p, () => IS.store.all().then(o => !!(o.meta.backup || {}).a)); await load(p); assert.equal(await bar(p), 0);
  await p.evaluate(() => IS.store.set('meta', { current: 'a', backup: { a: { later: Date.now() - 4 * 864e5 } } })); await load(p); assert.equal(await bar(p), 1);
});
test('a cancelled share does not count as a backup, a finished one does', async t => {
  const { cx, p } = await scene(t, { camps: [played('a', 40, 1)] }); await p.close(); const q = await cx.newPage();
  await q.addInitScript(() => { const mm = globalThis.matchMedia.bind(globalThis); globalThis.matchMedia = x => x.includes('coarse') ? { matches: true } : mm(x); navigator.canShare = () => true; navigator.share = async () => { if (!globalThis.agree) throw new DOMException('no', 'AbortError'); globalThis.shared = true; }; });
  await load(q); await q.click('.remind [data-a=backup]'); await q.waitForTimeout(150); assert.equal(await bar(q), 1); assert.equal(await record(q, 'a'), undefined);
  await q.evaluate(() => { globalThis.agree = true; }); await q.click('.remind [data-a=backup]'); await q.waitForFunction(() => globalThis.shared && !document.querySelector('.remind')); await until(q, () => IS.store.all().then(o => !!(o.meta.backup || {}).a));
});
test('restoring a backup counts it as one, and deleting the campaign forgets it', async t => {
  const { p } = await scene(t, { camps: [camp('b', 'B')] }); await paste(p, { format: 'ironsworn-campaign', campaign: played('a', 40, 1), packs: [] }); await shown(p, 'Entry 39'); assert.equal(await bar(p), 0); await until(p, () => IS.store.all().then(o => !!(o.meta.backup || {}).a));
  await p.click('nav [data-v=more]'); await p.click('[data-a=sheet][data-v=camps]'); await p.click('[data-a=delcamp][data-v=a]'); await p.click('.sheet [data-a=yes]'); await until(p, () => IS.store.all().then(o => !(o.meta.backup || {}).a && !o['c:a']));
});
test('the backup reminder stays out of a fight and an unfinished roll', async t => {
  for (const x of [c => { c.combat = { init: 'you', tide: false }; }, c => { c.roll = { move: 'face-danger', name: 'Face Danger', picks: {}, ch: [1, 2] }; }]) { const c = played('a', 40, 1); x(c); const { p } = await scene(t, { camps: [c] }); assert.equal(await p.evaluate(() => __app.ui.remind), true); assert.equal(await bar(p), 0); }
});
test('a damaged campaign is set aside and the others still open', async t => {
  for (const change of [c => { c.log = [null]; }, c => { delete c.char.debs; }, c => { c.pending = [{ id: 'q', type: 'move', move: 'nope' }]; }, c => { delete c.char; }]) {
    const { p } = await scene(t, { camps: [camp('bad', 'Broken One', change), camp('good', 'Healthy One')] });
    await shown(p, 'Broken One'); await shown(p, 'couldn’t be opened'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-a=rescue]')]); assert.equal(JSON.parse(fs.readFileSync(await d.path(), 'utf8')).campaign.id, 'bad');
    await p.click('[data-a=open][data-v=bad]'); await shown(p, 'couldn’t be opened'); await p.click('[data-a=open][data-v=good]'); await shown(p, 'Snow fell on the pass.');
    assert.ok(await p.evaluate(() => IS.store.all().then(o => !!o['c:bad'])));
  }
});
test('a damaged backup is refused and the campaign it would replace is kept', async t => {
  const { p } = await scene(t, { camps: [camp('good', 'Healthy One')] }); await paste(p, { format: 'ironsworn-campaign', campaign: camp('good', 'Healthy One', c => { c.log = [null]; }), packs: [] });
  await shown(p, 'Nothing was changed'); await load(p); await shown(p, 'Snow fell on the pass.');
});
test('a dropped storage connection is reopened without losing anything', async t => {
  const { p } = await scene(t, { camps: [camp('a', 'A')] });
  await p.evaluate(() => { const o = IDBDatabase.prototype.transaction; let n = 0; IDBDatabase.prototype.transaction = function (...a) { if (!n++) throw new DOMException('closing', 'InvalidStateError'); return o.apply(this, a); }; });
  await write(p, 'Across the gap.'); await saved(p, 'a', 'Across the gap.'); assert.equal(await p.textContent('#alert'), '');
});
test('failed saves stay visible and are written once storage returns', async t => {
  for (const size of [SMALL, DESK]) {
    const { p } = await scene(t, { size, camps: [camp('a', 'A')] }); await breakStorage(p); await write(p, 'Unsaved one.'); await shown(p, 'Not saving.'); await p.waitForTimeout(3200); await write(p, 'Unsaved two.'); assert.match(await p.textContent('#alert'), /Not saving/);
    const box = await p.evaluate(() => [document.querySelector('#alert').getBoundingClientRect().bottom, document.querySelector('#app').getBoundingClientRect().top, document.querySelector('#app').getBoundingClientRect().bottom, innerHeight]); assert.ok(box[1] >= box[0] - 1 && box[2] <= box[3] + 1, box.join());
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('#alert [data-b=backup]')]); assert.match(fs.readFileSync(await d.path(), 'utf8'), /Unsaved two/);
    await fixStorage(p); await p.evaluate(() => { const b = document.querySelector('#alert [data-b=retry]'); if (b) b.click(); }); await p.waitForFunction(() => !document.querySelector('#alert').textContent); await load(p); await shown(p, 'Unsaved one.'); await shown(p, 'Unsaved two.');
  }
});
test('campaigns that can’t be reached are reported, not shown as missing', async t => {
  const { cx, p } = await scene(t, { camps: [camp('a', 'A')] }); await p.close(); const q = await cx.newPage(); await q.addInitScript(() => { IDBFactory.prototype.open = () => { throw Error('blocked'); }; }); await load(q); await shown(q, 'haven’t been deleted');
});
test('two open windows keep each other’s entries', async t => {
  const { cx, p } = await scene(t, { camps: [camp('a', 'A')] }); const q = await load(await cx.newPage());
  await write(p, 'From the first.'); await shown(q, 'From the first.'); await write(q, 'From the second.'); await shown(p, 'From the second.'); await write(p, 'And again.'); await saved(p, 'a', 'And again.'); await shown(q, 'And again.');
  assert.deepEqual((await stored(p, 'a')).slice(-3), ['From the first.', 'From the second.', 'And again.']);
  await q.click('[data-a=undo]'); await p.waitForFunction(() => !document.querySelector('#main').innerText.includes('And again.'));
});
test('a window that missed an update cannot overwrite it', async t => {
  const { cx, p } = await scene(t, { camps: [camp('a', 'A')] }); await p.close(); const quiet = () => { delete globalThis.BroadcastChannel; };
  const a = await cx.newPage(), b = await cx.newPage(); for (const w of [a, b]) { await w.addInitScript(quiet); await load(w); }
  await write(a, 'Newer entry.'); await saved(a, 'a', 'Newer entry.'); await b.fill('#draft', 'Stale entry.'); await b.click('.go'); await b.click('.sheet [data-a=story]');
  await shown(b, 'changed in another window'); await shown(b, 'Newer entry.'); assert.ok((await stored(b, 'a')).includes('Newer entry.')); await write(b, 'Now it works.'); await saved(b, 'a', 'Now it works.');
});
test('deleting in one window closes it in the other', async t => {
  const { cx, p } = await scene(t, { camps: [camp('a', 'A')] }); const q = await load(await cx.newPage()); await p.click('nav [data-v=more]'); await p.click('[data-a=sheet][data-v=camps]'); await p.click('[data-a=delcamp]'); await p.click('.sheet [data-a=yes]'); await q.waitForFunction(() => !__app.s); await load(q); assert.equal(await q.evaluate(() => __app.s), null);
});
test('plays offline, updates, and survives an update that fails halfway', async t => {
  t.after(() => { for (const k of Object.keys(swap)) delete swap[k]; });
  const { cx, p } = await scene(t, { camps: [OLD.campaign] }), html = fs.readFileSync(ROOT + 'index.html', 'utf8'), sw = fs.readFileSync(ROOT + 'sw.js', 'utf8');
  const version = (n, extra = {}) => Object.assign(swap, { '/index.html': html.replace('<body>', `<body data-v="${n}">`), '/sw.js': sw.replace(/ironsworn-[0-9a-f]{12}/, 'ironsworn-' + n), ...extra }), now = () => p.evaluate(() => document.body.dataset.v || 'first');
  await p.evaluate(() => navigator.serviceWorker.ready); await cx.setOffline(true); await load(p); await write(p, 'Written offline.'); await saved(p, 'firstwinter', 'Written offline.');
  await cx.setOffline(false); version('second'); await load(p); await until(p, () => caches.keys().then(k => k.length === 1 && k[0].endsWith('second'))); await cx.setOffline(true); await load(p); assert.equal(await now(), 'second'); await shown(p, 'Written offline.'); assert.equal(await p.evaluate(() => fetch('map.webp').then(r => r.status)), 200);
  await cx.setOffline(false); version('third', { '/map.webp': null }); await p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()).then(r => new Promise(ok => { const w = r.installing; if (!w || w.state === 'redundant') return ok(); w.onstatechange = () => w.state === 'redundant' && ok(); }))); await cx.setOffline(true); await load(p); assert.equal(await now(), 'second'); await shown(p, 'Written offline.');
});
