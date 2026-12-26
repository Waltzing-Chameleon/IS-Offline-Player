// Rules engine. Knows how rolls, meters, tracks and "ops" work; knows nothing
// about any specific move. All game content comes from packs (see docs/PACKS.md).
(function (root) {
const IS = root.IS = root.IS || {};
const RANKS = ['troublesome', 'dangerous', 'formidable', 'extreme', 'epic'];
const RANK_TICKS = { troublesome: 12, dangerous: 8, formidable: 4, extreme: 2, epic: 1 };
IS.RANKS = RANKS; IS.RANK_TICKS = RANK_TICKS;
IS.rankValue = r => RANKS.indexOf(r) + 1;
IS.boxes = t => Math.floor(t.ticks / 4);
const clone = o => JSON.parse(JSON.stringify(o));
IS.clone = clone;
let seq = 0;
IS.uid = () => Date.now().toString(36) + (seq++ % 1296).toString(36).padStart(2, '0') + Math.floor(Math.random() * 1679616).toString(36);
IS.d = n => {
  const c = root.crypto;
  if (!c || !c.getRandomValues) return 1 + Math.floor(Math.random() * n);
  const lim = Math.floor(256 / n) * n, b = new Uint8Array(1);
  do c.getRandomValues(b); while (b[0] >= lim);
  return 1 + b[0] % n;
};
IS.d100 = () => IS.d(10) * 10 - 10 + IS.d(10);

/* ---------- packs ---------- */
const LISTS = ['moves', 'assets', 'oracles', 'foes', 'truths', 'regions', 'trackTypes', 'debilities', 'stats', 'rules', 'glossary'];
IS.checkPack = p => {
  const e = [];
  if (!p || typeof p !== 'object') return ['Not a rule pack.'];
  if (p.format !== 1) e.push('Unsupported pack format (expected 1).');
  if (!/^[a-z0-9-]+$/.test(p.id || '')) e.push('Pack needs an id of lowercase letters, digits and hyphens.');
  if (!p.name) e.push('Pack needs a name.');
  for (const l of LISTS) {
    if (p[l] && !Array.isArray(p[l])) e.push(l + ' must be a list.');
    else for (const x of p[l] || []) if (!x || !x.id || !x.name) { e.push(l + ' has an entry without an id or name.'); break; }
  }
  if (e.length) return e;
  for (const o of p.oracles || []) for (const rows of o.rows ? [o.rows] : o.parts || []) {
    let at = 0;
    for (const r of rows) { if (r[0] !== at + 1) { e.push(`Oracle "${o.name}" has a gap or overlap at ${at + 1}.`); break; } at = r[1]; }
    if (at !== 100 && !e.length) e.push(`Oracle "${o.name}" ends at ${at}, not 100.`);
  }
  for (const m of p.moves || []) if (['action', 'progress'].includes(m.kind) && !(m.outcomes && m.outcomes.strong && m.outcomes.weak && m.outcomes.miss)) e.push(`Move "${m.name}" needs strong, weak and miss outcomes.`);
  return e;
};
IS.registry = packs => {
  const reg = { packs, statArray: [3, 2, 2, 1, 1] };
  for (const l of LISTS) reg[l] = new Map();
  for (const p of packs) {
    if (p.statArray) reg.statArray = p.statArray;
    for (const l of LISTS) for (const x of p[l] || []) reg[l].set(x.id, { ...x, pack: p.id });
    // A pack may adjust another pack's entries without copying them.
    for (const [l, byId] of Object.entries(p.patches || {})) if (reg[l]) for (const [id, ch] of Object.entries(byId))
      if (reg[l].has(id)) reg[l].set(id, { ...reg[l].get(id), ...ch });
  }
  return reg;
};

/* ---------- random characters ---------- */
IS.shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = IS.d(i + 1) - 1; [a[i], a[j]] = [a[j], a[i]]; } return a; };
IS.randomStats = reg => { const v = IS.shuffle(reg.statArray); return Object.fromEntries([...reg.stats.keys()].map((k, i) => [k, v[i]])); };
// Fills up to n places. Skips assets that have to be earned in play, and ones already held.
IS.randomAssets = (reg, n, have = []) => IS.shuffle([...reg.assets.values()].filter(a => !a.earned && !have.includes(a.id))).slice(0, n).map(a => ({ id: a.id, k: a.abilities.some(b => b.on) ? 0 : IS.d(a.abilities.length) - 1, rnd: true }));

/* ---------- map ---------- */
const inside = (x, y, a) => { let r = false; for (let i = 0, j = a.length - 1; i < a.length; j = i++) if (a[i][1] > y !== a[j][1] > y && x < (a[j][0] - a[i][0]) * (y - a[i][1]) / (a[j][1] - a[i][1]) + a[i][0]) r = !r; return r; };
const extent = a => Math.abs(a.reduce((n, q, i) => { const b = a[(i + 1) % a.length]; return n + q[0] * b[1] - b[0] * q[1]; }, 0));
// Areas may overlap; the smallest one that holds the point wins.
IS.regionAt = (reg, x, y) => [...reg.regions.values()].filter(r => r.area && inside(x, y, r.area)).sort((a, b) => extent(a.area) - extent(b.area))[0] || null;
IS.MARKS = [['settlement', 'Settlement'], ['camp', 'Camp'], ['ruin', 'Ruin'], ['danger', 'Danger'], ['quest', 'Quest'], ['sacred', 'Sacred site'], ['wild', 'Natural feature'], ['other', 'Other']];
const NOMAP = { at: null, trail: [], marks: [] };
IS.mapOf = s => s.map || NOMAP;
const mapW = s => s.map || (s.map = { at: null, trail: [], marks: [] });
IS.moveTo = (s, x, y) => { const m = mapW(s); if (m.at) m.trail = [...m.trail, m.at].slice(-80); m.at = { x: Math.round(x), y: Math.round(y) }; };
// Corrects the marker's place: no trail point is added.
IS.placeAt = (s, x, y) => { mapW(s).at = { x: Math.round(x), y: Math.round(y) }; };
IS.clearTrail = s => { mapW(s).trail = []; };
// Moving a landmark takes along the character standing there and the trail points on it.
IS.setMark = (s, k) => { const m = mapW(s), i = m.marks.findIndex(x => x.id === k.id); if (i < 0) m.marks.push({ ...k, id: IS.uid() }); else { const o = m.marks[i], mv = q => q && q.x === o.x && q.y === o.y ? { x: k.x, y: k.y } : q; if (o.x !== k.x || o.y !== k.y) { m.at = mv(m.at); m.trail = m.trail.map(mv); } m.marks[i] = k; } return i < 0 ? m.marks.at(-1) : k; };
IS.dropMark = (s, id) => { const m = mapW(s); m.marks = m.marks.filter(x => x.id !== id); };
// The landmark the character is standing at, if any.
IS.markAt = s => { const m = IS.mapOf(s); return m.at && m.marks.find(k => k.x === m.at.x && k.y === m.at.y) || null; };

/* ---------- campaign state ---------- */
IS.newCampaign = (name, packIds) => ({
  v: 1, id: IS.uid(), name, created: Date.now(), updated: Date.now(), packs: packIds,
  char: { name: '', concept: '', notes: '', stats: { edge: 1, heart: 1, iron: 1, shadow: 1, wits: 1 }, health: 5, spirit: 5, supply: 5, momentum: 2,
    harm: 2, debs: {}, xp: 0, xpSpent: 0, assets: [], status: '' },
  bonds: { ticks: 0, list: [] }, tracks: [], truths: {}, notes: [], combat: null, next: [], pending: [], roll: null, log: [], undo: [],
});
const passives = (reg, s) => s.char.assets.flatMap(a => { const d = reg.assets.get(a.asset); return d ? d.abilities.filter((b, i) => a.on[i] && b.passive).map(b => b.passive) : []; });
IS.debCount = (reg, s) => {
  const ign = passives(reg, s).map(p => p.ignoreDebility);
  return Object.keys(s.char.debs).filter(d => s.char.debs[d] && !ign.includes(d)).length + s.char.assets.filter(a => a.debility).length;
};
IS.maxMomentum = (reg, s) => 10 - IS.debCount(reg, s);
IS.resetMomentum = (reg, s) => Math.max(0, 2 - IS.debCount(reg, s));
IS.maxMeter = (reg, s, m) => m === 'momentum' ? IS.maxMomentum(reg, s) : 5 + (m === 'health' ? passives(reg, s).reduce((n, p) => n + (p.maxHealth || 0), 0) : 0);
IS.xpFree = s => s.char.xp - s.char.xpSpent;
IS.asset = (s, uid) => s.char.assets.find(a => a.uid === uid);
IS.assetName = (reg, a) => { const d = reg.assets.get(a.asset); return a.fields && a.fields.Name ? `${a.fields.Name} (${d ? d.name : a.asset})` : d ? d.name : a.asset; };
IS.companions = (reg, s) => s.char.assets.filter(a => (reg.assets.get(a.asset) || {}).type === 'Companion');
IS.track = (s, id) => s.tracks.find(t => t.id === id);
IS.active = (s, type) => s.tracks.filter(t => t.type === type && !t.status);
IS.addAsset = (reg, s, id) => {
  const d = reg.assets.get(id), a = { uid: IS.uid(), asset: id, on: d.abilities.map(b => !!b.on), fields: {}, debility: !!d.debility };
  if (d.meter) a.meter = d.meter.start;
  s.char.assets.push(a); return a;
};
IS.addTrack = (s, type, name, rank, extra) => { const t = { id: IS.uid(), type, name, rank, ticks: 0, status: '', created: Date.now(), ...extra }; s.tracks.push(t); return t; };
IS.addPending = (s, p) => { s.pending.push({ id: IS.uid(), type: 'move', ...p }); };
const clampMomentum = (reg, s) => { const m = IS.maxMomentum(reg, s); if (s.char.momentum > m) s.char.momentum = m; };
IS.setDebility = (reg, s, d, on) => { s.char.debs[d] = on; clampMomentum(reg, s); };

const LABEL = { health: 'health', spirit: 'spirit', supply: 'supply', momentum: 'momentum' };
const BLOCK = { health: 'wounded', spirit: 'shaken', supply: 'unprepared' };
const sign = n => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n);
IS.sign = sign;
// Change a meter by n following the overflow rules. Returns the real change.
IS.change = (reg, s, m, n, out = []) => {
  const c = s.char;
  if (!n) return 0;
  if (n > 0) {
    if (BLOCK[m] && c.debs[BLOCK[m]]) { out.push(`${LABEL[m]} can’t rise while ${BLOCK[m]}`); return 0; }
    const g = Math.max(0, Math.min(n, IS.maxMeter(reg, s, m) - c[m]));
    c[m] += g; out.push(g ? `${sign(g)} ${LABEL[m]}` : `${LABEL[m]} already at max`); return g;
  }
  const lost = Math.min(-n, m === 'momentum' ? c[m] + 6 : c[m]), rem = -n - lost;
  const before = c[m]; c[m] -= lost;
  if (lost) out.push(`${sign(-lost)} ${LABEL[m]}`);
  if (m === 'supply') {
    if (rem || (before > 0 && c.supply === 0)) IS.addPending(s, { move: 'out-of-supply', amount: rem });
  } else if (m === 'momentum') { if (rem) IS.addPending(s, { move: 'face-a-setback', amount: rem }); }
  else if (rem) IS.change(reg, s, 'momentum', -rem, out);
  return -lost;
};
IS.mark = (t, ticks) => { const b = t.ticks; t.ticks = Math.max(0, Math.min(40, t.ticks + ticks)); return t.ticks - b; };
const ticksText = n => { const a = Math.abs(n), b = Math.floor(a / 4), k = a % 4; return [b && `${b} progress`, k && `${k} tick${k > 1 ? 's' : ''}`].filter(Boolean).join(' and ') || 'no progress'; };
IS.ticksText = ticksText;
IS.foeHarm = t => IS.rankValue(t.rank) + (t.harmBonus || 0);

/* ---------- conditions ---------- */
IS.test = (s, when, r) => !when || when.split(',').every(w => {
  let m;
  if ((m = /^(not|is):(.+)$/.exec(w))) return !!s.char.debs[m[2]] === (m[1] === 'is');
  if ((m = /^(\w+)([><=])(-?\d+)$/.exec(w))) { const v = s.char[m[1]], n = +m[3]; return m[2] === '>' ? v > n : m[2] === '<' ? v < n : v === n; }
  if (w === 'tide') return s.next.some(x => x.tide) || !!(r && r.tide);
  return true;
});

/* ---------- moves & rolls ---------- */
// Find a move by id, including moves printed on assets.
IS.move = (reg, id) => {
  if (reg.moves.has(id)) return reg.moves.get(id);
  for (const a of reg.assets.values()) for (const b of a.abilities) if (b.move && b.move.id === id) return { ...b.move, asset: a.id };
  return null;
};
IS.assetMoves = (reg, s) => s.char.assets.flatMap(a => { const d = reg.assets.get(a.asset); return d ? d.abilities.filter((b, i) => a.on[i] && b.move).map(b => ({ ...b.move, asset: a.asset, assetUid: a.uid })) : []; });
// Value of a stat expression: "wits", "health", "max:health,iron", "@meter", "@companion", "@field:Stat"
IS.statValue = (reg, s, expr, ctx = {}) => {
  let m;
  if ((m = /^(max|min):(.+)$/.exec(expr))) return Math[m[1]](...m[2].split(',').map(x => IS.statValue(reg, s, x, ctx)));
  if (expr === '@companion') { const a = IS.asset(s, ctx.companion); return a ? a.meter : 0; }
  if ((m = /^@meter(?::(.+))?$/.exec(expr))) { const a = IS.asset(s, m[1] || ctx.uid); return a ? a.meter || 0 : 0; }
  if ((m = /^@field:([^:]+)(?::(.+))?$/.exec(expr))) { const a = IS.asset(s, m[2] || ctx.uid), f = a && (a.fields[m[1]] || '').trim().toLowerCase(); return s.char.stats[f] || 0; }
  if (expr in s.char.stats) return s.char.stats[expr];
  if (typeof s.char[expr] === 'number') return s.char[expr];
  return 0;
};
IS.statName = (reg, s, expr, ctx = {}) => {
  let m;
  if ((m = /^(max|min):(.+)$/.exec(expr))) { const xs = m[2].split(','), v = IS.statValue(reg, s, expr, ctx); return IS.statName(reg, s, xs.find(x => IS.statValue(reg, s, x, ctx) === v), ctx); }
  if (expr === '@companion') return 'companion health';
  if ((m = /^@meter(?::(.+))?$/.exec(expr))) { const a = IS.asset(s, m[1] || ctx.uid), d = a && reg.assets.get(a.asset); return d && d.meter ? `${d.name} ${d.meter.name.toLowerCase()}` : 'asset'; }
  if ((m = /^@field:([^:]+)(?::(.+))?$/.exec(expr))) { const a = IS.asset(s, m[2] || ctx.uid); return (a && a.fields[m[1]] || 'your god’s stat').toLowerCase(); }
  return expr;
};
// Every asset bonus that could apply to a move. Whether it does is the player's call.
IS.modsFor = (reg, s, move) => {
  const out = [], isRit = move.id.startsWith('ritual:');
  for (const a of s.char.assets) {
    const d = reg.assets.get(a.asset); if (!d) continue;
    d.abilities.forEach((b, k) => a.on[k] && (b.mods || []).forEach((mod, i) => {
      const hit = mod.moves.includes(move.id) || (isRit && mod.moves.includes('ritual:*')) || (mod.moves.includes('*') && ['action'].includes(move.kind));
      if (!hit || !IS.test(s, mod.when)) return;
      const stats = (mod.stats || []).map(x => x.startsWith('@') ? x + ':' + a.uid : x);
      out.push({ key: `${a.uid}.${k}.${i}`, uid: a.uid, asset: d.name, ability: b.name || '', text: b.text, ...mod, stats, general: mod.moves.includes('*') });
    }));
  }
  return out.sort((x, y) => x.general - y.general);
};
const payCost = (reg, s, mod, out) => { for (const [k, n] of Object.entries(mod.cost || {})) {
  if (k === '@meter') { const a = IS.asset(s, mod.uid); a.meter = Math.max(0, a.meter - n); out.push(`−${n} ${reg.assets.get(a.asset).meter.name.toLowerCase()}`); }
  else IS.change(reg, s, k, -n, out); } };

IS.score = r => r.progress != null ? r.progress : Math.min(10, (r.cancelled ? 0 : r.die) + r.statValue + r.adds.reduce((n, a) => n + a.n, 0) + r.mods.reduce((n, m) => n + (m.add || 0), 0));
const beats = (r, i, burn) => IS.score(r) > r.ch[i] || (burn > 0 && burn > r.ch[i]);
const level = (r, burn) => {
  let n = beats(r, 0, burn) + beats(r, 1, burn);
  if (n === 1 && r.mods.some(m => m.weakIsMiss)) n = 0;
  if (n === 2 && r.mods.some(m => m.strongIsWeak)) n = 1;
  return n;
};
IS.outcome = r => ['miss', 'weak', 'strong'][level(r, r.burned || 0)];
IS.isMatch = r => r.ch[0] === r.ch[1];
IS.canBurn = (s, r) => r.progress == null && !r.burned && s.char.momentum > 0 && level(r, s.char.momentum) > level(r, 0) ? ['miss', 'weak', 'strong'][level(r, s.char.momentum)] : null;
IS.burn = (reg, s) => { const r = s.roll; if (!IS.canBurn(s, r)) return; r.burned = s.char.momentum; s.char.momentum = IS.resetMomentum(reg, s); r.changes.push(`burned ${r.burned} momentum, reset to ${sign(s.char.momentum)}`); r.picks = {}; };
IS.reroll = (s, which) => {
  const r = s.roll;
  for (const w of which) { if (w === 'die') r.die = IS.d(6); else r.ch[w] = IS.d(10); }
  if (which.includes('die')) r.cancelled = r.mom0 < 0 && r.die === -r.mom0;
  r.changes.push('rerolled ' + which.map(w => w === 'die' ? 'action die' : 'a challenge die').join(', ')); r.picks = {};
};
IS.lateMod = (reg, s, mod) => { const r = s.roll; if (r.mods.some(m => m.key === mod.key)) return; r.mods.push(mod); payCost(reg, s, mod, r.changes); r.picks = {}; };

// Start a move. p: {move, assetUid, stat, adds, mods, trackId, create, amount, companion, target, focus, bondName, bondId, next, pendingId, text, harm}
IS.begin = (reg, s, p) => {
  const mv = IS.move(reg, p.move), pend = p.pendingId && s.pending.find(x => x.id === p.pendingId), out = [];
  if (pend) s.pending = s.pending.filter(x => x !== pend);
  const r = { id: IS.uid(), move: mv.id, name: mv.name, text: p.text || '', adds: (p.adds || []).filter(a => a.n), mods: p.mods || [], picks: {}, changes: out, amount: p.amount || 0,
    companion: p.companion || null, uid: p.assetUid || null, target: p.target || null, bondName: p.bondName || '', bondId: p.bondId || null, focus: p.focus || null,
    gains: pend && pend.gains || null, deadly: pend && pend.deadly || null, trackId: p.trackId || null, mom0: 0 };
  if (p.harm) s.char.harm = p.harm;
  if (p.create) {
    const t = IS.addTrack(s, mv.track, p.create.name, p.create.rank, p.create.extra);
    r.trackId = t.id; r.created = true; out.push(`new ${mv.track}: ${t.name} (${t.rank})`);
    if (r.deadly) t.burden = r.deadly === 'dead' ? 'cursed' : 'tormented';
    if (mv.track === 'foe' && !s.combat) s.combat = { init: null, tide: false };
  }
  if (r.trackId === 'bonds') r.bondsTrack = true;
  for (const n of p.next || []) { const x = s.next.find(q => q.id === n); if (!x) continue; r.adds.push({ label: x.label, n: x.n }); if (x.momentum) r.hitMomentum = (r.hitMomentum || 0) + x.momentum; if (x.tide) r.tide = true; s.next = s.next.filter(q => q !== x); }
  if (pend && pend.add) r.adds.push({ label: pend.note || 'From the previous move', n: pend.add });
  applyOps(reg, s, mv.pre || [], r, 'pre');
  if (mv.amount && r.amount) {
    if (mv.amount === 'companion') { const a = IS.asset(s, r.companion); if (a) { const lost = Math.min(a.meter, r.amount); a.meter -= lost; if (lost) out.push(`${IS.assetName(reg, a)} −${lost} health`); if (r.amount > lost) IS.change(reg, s, 'momentum', lost - r.amount, out); } }
    else IS.change(reg, s, mv.amount, -r.amount, out);
  }
  for (const m of r.mods) payCost(reg, s, m, out);
  if (mv.kind === 'action') {
    r.stat = p.stat; const ctx = { companion: r.companion, uid: r.uid };
    r.statValue = IS.statValue(reg, s, p.stat, ctx); r.statName = IS.statName(reg, s, p.stat, ctx);
    r.die = IS.d(6); r.mom0 = s.char.momentum; r.cancelled = r.mom0 < 0 && r.die === -r.mom0;
    r.ch = [IS.d(10), IS.d(10)]; s.roll = r;
  } else if (mv.kind === 'progress') {
    const t = r.bondsTrack ? s.bonds : IS.track(s, r.trackId);
    r.progress = IS.boxes(t); r.ch = [IS.d(10), IS.d(10)]; s.roll = r;
  } else { r.plain = true; applyOps(reg, s, mv.ops || [], r, ''); finish(reg, s, r, mv, null); }
  return r;
};
const DEAD = r => [{ dead: r.deadly === 'dead' ? 'died' : 'was lost to desolation' }];
IS.rollOps = (reg, s, r) => { const o = IS.outcome(r); return r.deadly && o !== 'strong' && o !== 'weak' ? DEAD(r) : IS.move(reg, r.move).outcomes[o].ops || []; };
// The decisions the player still has to make for this roll.
IS.choices = (reg, s, r) => {
  const res = [];
  const walk = (ops, path) => ops.forEach((o, i) => {
    const k = path + i;
    if (o.if) { if (IS.test(s, o.if, r)) walk(o.then || [], k + '.'); else walk(o.else || [], k + '.e'); }
    if (o.options) {
      const opts = o.options.map((x, j) => ({ ...x, i: j, ok: IS.test(s, x.when, r) })), avail = opts.filter(x => x.ok).length;
      const max = Math.min(avail, o.choose + (o.bondExtra && r.adds.some(a => a.bond) ? o.bondExtra : 0));
      res.push({ path: k, max, min: Math.min(max, o.min == null ? max : o.min), options: opts });
    }
  });
  walk(IS.rollOps(reg, s, r), '');
  const mv = IS.move(reg, r.move);
  if (s.combat && mv.category === 'Suffer' && IS.outcome(r) === 'strong' && s.combat.init !== 'you') res.push({ path: 'init', max: 1, min: 0, options: [{ t: 'Take initiative, if the fiction allows', i: 0, ok: true }] });
  return res;
};
IS.ready = (reg, s, r) => IS.choices(reg, s, r).every(c => { const n = (r.picks[c.path] || []).length; return n >= c.min && n <= c.max; });

function applyOps(reg, s, ops, r, path) {
  const out = r.changes, T = () => IS.track(s, r.trackId);
  ops.forEach((o, i) => {
    const k = path + i;
    if (o.m) { const g = IS.change(reg, s, o.m, o.n, out); r.lastGain = g; }
    if (o.rest) {
      const g = { health: IS.change(reg, s, 'health', o.rest, out), comps: {} };
      for (const a of IS.companions(reg, s)) { const mx = reg.assets.get(a.asset).meter.max, d = Math.min(o.rest, mx - a.meter); if (d > 0) { a.meter += d; g.comps[a.uid] = d; out.push(`${IS.assetName(reg, a)} +${d} health`); } }
      r.lastGain = g;
    }
    if (o.heal) {
      const a = r.target && IS.asset(s, r.target);
      if (a) { const d = Math.min(o.heal, reg.assets.get(a.asset).meter.max - a.meter); a.meter += d; out.push(`${IS.assetName(reg, a)} +${d} health`); }
      else if (r.target === 'me') { if (s.char.debs.wounded) { s.char.debs.wounded = false; out.push('cleared wounded'); } IS.change(reg, s, 'health', o.heal, out); }
      else out.push('your patient recovers');
    }
    if (o.go) {
      const mv = IS.move(reg, o.go), t = T(), foe = t && t.type === 'foe' ? t : IS.active(s, 'foe')[0];
      const n = o.n === 'foe' ? (foe ? IS.foeHarm(foe) : 1) : o.n === 'rank' ? IS.rankValue(t.rank) : o.n;
      IS.addPending(s, { move: o.go, amount: n, add: o.add, optional: o.optional, note: o.note, deadly: o.deadly, trackId: t && mv.track === t.type && mv.create !== 'always' ? t.id : undefined });
    }
    if (o.next) s.next.push({ id: IS.uid(), n: o.next, label: o.label || 'Advantage', for: o.for, momentum: o.momentum, tide: o.tide });
    if (o.prog) { const t = T(); if (t) { const d = IS.mark(t, RANK_TICKS[t.rank] * o.prog); out.push(`${t.name}: marked ${ticksText(d)}`); } }
    if (o.ticks) { const t = T(); if (t) { const d = IS.mark(t, o.ticks); out.push(`${t.name}: ${d < 0 ? 'cleared' : 'marked'} ${ticksText(d)}`); } }
    if (o.init && s.combat) { s.combat.init = o.init; r.initSet = true; out.push(o.init === 'you' ? 'you have initiative' : 'your foe has initiative'); }
    if (o.tide && !o.next && s.combat) s.combat.tide = true;
    if (o.hit != null || o.extra) {
      const t = T(); if (t) {
        const oc = IS.outcome(r), set = r.mods.find(m => m.harmSet);
        const h = o.extra || (set ? set.harmSet : t.myHarm || s.char.harm) + o.hit + r.mods.reduce((n, m) => n + (m.harm && (m.harm.on === 'hit' || oc === 'strong') ? m.harm.n : 0), 0);
        const d = IS.mark(t, RANK_TICKS[t.rank] * h); out.push(`${o.extra ? 'extra ' : ''}${h} harm to ${t.name} (${ticksText(d)})`);
      }
    }
    if (o.foeHarm) { const t = T(); if (t) { t.harmBonus = (t.harmBonus || 0) + o.foeHarm; out.push(`${t.name} inflicts +${o.foeHarm} harm`); } }
    if (o.setHarm) { const t = T(); if (t) { t.myHarm = o.setHarm; out.push(`your harm is ${o.setHarm}`); } }
    if (o.mark) { IS.setDebility(reg, s, o.mark, true); out.push('marked ' + o.mark); }
    if (o.clear) { IS.setDebility(reg, s, o.clear, false); out.push('cleared ' + o.clear); }
    if (o.bond) { s.bonds.ticks = Math.min(40, s.bonds.ticks + 1); s.bonds.list.push({ id: IS.uid(), name: r.bondName || 'Unnamed bond' }); out.push(`bond marked: ${r.bondName || 'unnamed'}`); }
    if (o.unbond) { const b = s.bonds.list.find(x => x.id === r.bondId); if (b) { s.bonds.list = s.bonds.list.filter(x => x !== b); s.bonds.ticks = Math.max(0, s.bonds.ticks - 1); out.push(`bond cleared: ${b.name}`); } }
    if (o.xp != null) { const t = T(), n = Math.max(0, IS.rankValue(t.rank) + o.xp); s.char.xp += n; out.push(`+${n} experience`); }
    if (o.close) { const t = T(); if (t) { t.status = o.close; t.ended = Date.now(); out.push(`${t.name}: ${o.close}`); if (t.type === 'foe' && !IS.active(s, 'foe').length) { s.combat = null; s.next = s.next.filter(x => !x.tide); out.push('the fight is over'); } else if (t.type === 'foe' && s.combat && o.close === 'defeated') { s.combat.init = 'you'; r.initSet = true; } } }
    if (o.recommit) { const t = T(); t.ticks = Math.min(4, t.ticks); t.rank = RANKS[Math.min(4, RANKS.indexOf(t.rank) + 1)]; out.push(`${t.name}: progress cleared to ${ticksText(t.ticks)}, now ${t.rank}`); }
    if (o.clearBurden) { const t = T(); if (t && t.burden) { IS.setDebility(reg, s, t.burden, false); out.push('cleared ' + t.burden); } }
    if (o.table) { const id = typeof o.table === 'string' ? o.table : o.table.byStat[r.stat] || o.table.byStat.default; IS.addPending(s, { type: 'table', table: id, trackId: r.trackId }); }
    if (o.meter || o.meterSet) { const a = IS.asset(s, r.uid); if (a) { const d = reg.assets.get(a.asset).meter; a.meter = Math.min(d.max, o.meterSet || a.meter + (o.meter === 'die' ? r.die : o.meter)); out.push(`${d.name.toLowerCase()} now ${a.meter}`); } }
    if (o.comp) { const a = IS.asset(s, r.companion); if (a && a.meter < reg.assets.get(a.asset).meter.max) { a.meter += o.comp; out.push(`${IS.assetName(reg, a)} +${o.comp} health`); } }
    if (o.compDeath) { const a = IS.asset(s, r.companion); if (a && a.meter === 0) { if (r.die === 1) { const n = a.on.filter(Boolean).length; s.char.xp += n; s.char.assets = s.char.assets.filter(x => x !== a); out.push(`${IS.assetName(reg, a)} is dead`, `+${n} experience`); } else out.push(`${IS.assetName(reg, a)} is gravely wounded; without aid they die in an hour or two`); } }
    if (o.focus && r.rec && Object.keys(r.rec).length) IS.addPending(s, { move: 'sojourn-focus', optional: true, gains: r.rec, note: 'Once, on one recover action you chose' });
    if (o.focusGain) { if (r.focus === 'health') applyOps(reg, s, [{ rest: o.focusGain }], r, 'f'); else IS.change(reg, s, r.focus, o.focusGain, out); }
    if (o.focusLose) { const g = (r.gains || {})[r.focus]; if (typeof g === 'object') { IS.change(reg, s, 'health', -g.health, out); for (const [u, n] of Object.entries(g.comps)) { const a = IS.asset(s, u); if (a) { a.meter = Math.max(0, a.meter - n); out.push(`${IS.assetName(reg, a)} −${n} health`); } } } else if (g) IS.change(reg, s, r.focus, -g, out); }
    if (o.dead) { s.char.status = o.dead; out.push(`${s.char.name || 'Your character'} ${o.dead}`); }
    if (o.retire) { s.char.status = 'retired'; out.push('retired from life as Ironsworn'); }
    if (o.if) { if (IS.test(s, o.if, r)) applyOps(reg, s, o.then || [], r, k + '.'); else applyOps(reg, s, o.else || [], r, k + '.e'); }
    if (o.options) for (const j of r.picks[k] || []) { const x = o.options[j]; r.chosen = (r.chosen || []).concat(x.t); r.lastGain = null; applyOps(reg, s, x.ops || [], r, `${k}#${j}.`); if (x.rec && r.lastGain) (r.rec = r.rec || {})[x.rec] = r.lastGain; }
  });
}
// Accept the roll: apply every effect, queue follow-ups, write the journal entry.
IS.commit = (reg, s) => {
  const r = s.roll, mv = IS.move(reg, r.move), oc = IS.outcome(r);
  const deadNow = r.deadly && oc === 'miss';
  applyOps(reg, s, IS.rollOps(reg, s, r), r, '');
  if ((r.picks.init || []).length) { s.combat.init = 'you'; r.initSet = true; r.changes.push('you have initiative'); }
  if (oc !== 'miss' && r.hitMomentum) IS.change(reg, s, 'momentum', r.hitMomentum, r.changes);
  for (const m of r.mods) {
    if (m.momentum && (oc === 'strong' || (oc === 'weak' && m.momentum.on === 'hit'))) IS.change(reg, s, 'momentum', m.momentum.n, r.changes);
    for (const t of m.then || []) IS.addPending(s, { move: t.go, amount: t.n, note: t.note, optional: t.optional, companion: r.companion });
  }
  if (r.tide && oc === 'miss' && !deadNow) { const p = s.pending.find(x => x.move === 'pay-the-price'); if (p) p.note = 'You risked it all: make it dire'; else IS.addPending(s, { move: 'pay-the-price', note: 'You risked it all: make it dire' }); }
  if (s.combat && !r.initSet && mv.kind === 'action' && !['Suffer', 'Quest'].includes(mv.category)) { const w = oc === 'strong' ? 'you' : 'foe'; if (s.combat.init !== w) { s.combat.init = w; r.changes.push(w === 'you' ? 'you have initiative' : 'your foe has initiative'); } }
  clampMomentum(reg, s);
  s.roll = null; s.lastOutcome = oc;
  finish(reg, s, r, mv, oc);
};
function finish(reg, s, r, mv, oc) {
  const t = r.bondsTrack ? { name: 'Bonds' } : IS.track(s, r.trackId);
  const e = { id: IS.uid(), ts: Date.now(), kind: 'move', move: r.move, name: mv.name, text: r.text, changes: r.changes, chosen: r.chosen || [] };
  if (t) e.on = t.name;
  if (oc) Object.assign(e, { outcome: oc, match: IS.isMatch(r), ch: r.ch, score: IS.score(r), burned: r.burned || 0 });
  if (r.die) Object.assign(e, { die: r.die, cancelled: r.cancelled, stat: r.statName, statValue: r.statValue, adds: [...r.adds.map(a => ({ label: a.label || a.t, n: a.n })), ...r.mods.map(m => ({ label: m.asset + (m.ability ? ': ' + m.ability : ''), n: m.add || 0 }))] });
  if (r.progress != null) e.progress = r.progress;
  s.log.push(e);
}
// Out of Supply / Face a Setback: distribute a loss across meters or progress.
IS.spread = (reg, s, pendingId, parts, prog) => {
  const p = s.pending.find(x => x.id === pendingId), mv = IS.move(reg, p.move), out = [];
  s.pending = s.pending.filter(x => x !== p);
  const r = { id: IS.uid(), move: mv.id, text: '', adds: [], mods: [], picks: {}, changes: out };
  applyOps(reg, s, mv.ops || [], r, '');
  for (const [m, n] of Object.entries(parts || {})) if (n) IS.change(reg, s, m, -n, out);
  if (prog && prog.n) { const t = IS.track(s, prog.trackId); out.push(`${t.name}: cleared ${ticksText(IS.mark(t, -RANK_TICKS[t.rank] * prog.n))}`); r.trackId = t.id; }
  finish(reg, s, r, mv, null);
};

// Pay the Price: record what happened and apply the consequences the player chose.
IS.price = (reg, s, p) => {
  const mv = reg.moves.get('pay-the-price'), out = []; s.pending = s.pending.filter(x => x.id !== p.pendingId);
  const r = { id: IS.uid(), move: mv.id, text: p.text || '', adds: [], mods: [], picks: {}, changes: out, chosen: p.rolled || [] };
  for (const m of ['momentum', 'supply']) if (p[m]) IS.change(reg, s, m, -p[m], out);
  if (p.harm) IS.addPending(s, { move: 'endure-harm', amount: p.harm });
  if (p.stress) IS.addPending(s, { move: 'endure-stress', amount: p.stress });
  if (p.comp) IS.addPending(s, { move: 'companion-endure-harm', amount: p.comp });
  if (p.foe) IS.addPending(s, { move: 'enter-the-fray', note: 'A new danger' });
  finish(reg, s, r, mv, null);
};

/* ---------- oracles ---------- */
const pick = (rows, n) => rows.find(r => n >= r[0] && n <= r[1]);
IS.oracleRows = (reg, s, o, track) => {
  if (!o.compose) return o.rows;
  const tt = reg.trackTypes.get(track.type), rows = [];
  for (const c of o.compose) {
    if (c.rows) rows.push(...c.rows);
    else for (const v of [].concat((track.fields || {})[c.field] || []).slice(0, 1)) {
      const opt = ((tt.fields || []).find(f => f.id === c.field).options || []).find(x => x.id === v);
      if (opt) rows.push(...opt.tables[c.set]);
    }
  }
  return rows.sort((a, b) => a[0] - b[0]);
};
IS.rollOracle = (reg, s, id, track, depth = 0) => {
  const o = reg.oracles.get(id);
  if (o.parts) { const x = o.parts.map(p => { const n = IS.d100(); return { n, t: pick(p, n)[2] }; }); const base = x[0].t.replace(/-$/, ''), suf = x[1].t.replace(/^-/, '').replace('(s)', ''); return [{ roll: x.map(y => y.n).join(' / '), text: base + suf }]; }
  const n = IS.d100(), row = pick(IS.oracleRows(reg, s, o, track), n);
  if (!row) return [{ roll: n, text: 'No result: this table has no entry for ' + n }];
  const res = [{ roll: n, text: row[2] }], x = row[3];
  if (Array.isArray(x)) { const m = IS.d100(); res[0].sub = { roll: m, text: pick(x, m)[2] }; }
  else if (x) { if (x.ops) res[0].ops = x.ops; if (x.reroll && depth < 3) for (let i = 0; i < x.reroll; i++) res.push(...IS.rollOracle(reg, s, id, track, depth + 1)); }
  return res;
};
IS.logOracle = (reg, s, id, res, extra = {}) => {
  s.log.push({ id: IS.uid(), ts: Date.now(), kind: 'oracle', oracle: id, name: extra.name || reg.oracles.get(id).name, results: res.map(({ ops, ...x }) => x), text: extra.text || '' });
  for (const x of res) for (const o of x.ops || []) { const r = { changes: [], picks: {}, adds: [], mods: [], trackId: extra.trackId }; applyOps(reg, s, [o], r, ''); }
};
IS.ODDS = [['Almost certain', 11], ['Likely', 26], ['50/50', 51], ['Unlikely', 76], ['Small chance', 91]];
IS.askYesNo = (s, question, odds) => {
  const n = IS.d100(), yes = n >= IS.ODDS[odds][1], extreme = n === 100 || n % 11 === 0;
  s.log.push({ id: IS.uid(), ts: Date.now(), kind: 'ask', text: question, odds: IS.ODDS[odds][0], roll: n, yes, extreme });
  return { n, yes, extreme };
};
IS.addStory = (s, text) => s.log.push({ id: IS.uid(), ts: Date.now(), kind: 'story', text });
IS.addNote = (s, text) => s.log.push({ id: IS.uid(), ts: Date.now(), kind: 'note', text });

/* ---------- undo ---------- */
IS.snapshot = (s, label) => {
  const { undo, log, ...rest } = s;
  s.undo.push({ label, n: log.length, s: JSON.stringify(rest) });
  if (s.undo.length > 25) s.undo.shift();
};
IS.undo = s => {
  const u = s.undo.pop(); if (!u) return null;
  const old = JSON.parse(u.s), log = s.log.slice(0, u.n), undo = s.undo;
  for (const k of Object.keys(s)) delete s[k];
  Object.assign(s, old, { log, undo }); return u.label;
};
})(typeof globalThis !== 'undefined' ? globalThis : self);
