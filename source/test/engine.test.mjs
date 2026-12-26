import fs from 'node:fs'; import test from 'node:test'; import assert from 'node:assert/strict';
import '../src/engine.js'; import '../src/parser.js';
const IS = globalThis.IS, core = JSON.parse(fs.readFileSync(new URL('../packs/ironsworn.json', import.meta.url)));
const reg = IS.registry([core]);
const fresh = () => { const s = IS.newCampaign('t', ['ironsworn']); s.char.stats = { edge: 2, heart: 2, iron: 3, shadow: 1, wits: 1 }; return s; };
const dice = (die, a, b) => { const q = [die, a, b].filter(x => x != null); IS.d = () => q.shift(); };
const real = IS.d;
const go = (s, p, d, picks = {}) => { dice(...d); IS.begin(reg, s, { stat: 'iron', ...p }); IS.d = real; if (s.roll) { s.roll.picks = picks; assert.ok(IS.ready(reg, s, s.roll), 'choices complete'); IS.commit(reg, s); } };
const last = s => s.log.at(-1);

test('pack is valid and every reference resolves', () => {
  assert.deepEqual(IS.checkPack(core), []);
  assert.equal(core.assets.length, 78);
  const mods = core.assets.flatMap(a => a.abilities.flatMap(b => b.mods.flatMap(m => m.moves)));
  for (const m of mods) assert.ok(m === '*' || m === 'ritual:*' || m === 'check-your-gear' || IS.move(reg, m), m);
});
test('outcomes: ties go to the challenge dice, score caps at 10', () => {
  const s = fresh(); go(s, { move: 'face-danger' }, [2, 5, 4], { 0: [0] }); assert.equal(last(s).outcome, 'weak'); assert.equal(s.char.momentum, 1);
  go(s, { move: 'face-danger', adds: [{ n: 5 }] }, [6, 10, 9], { 0: [0] }); assert.equal(last(s).score, 10); assert.equal(last(s).outcome, 'weak');
});
test('burn momentum cancels dice below momentum and resets', () => {
  const s = fresh(); s.char.momentum = 6; dice(1, 5, 8); IS.begin(reg, s, { move: 'face-danger', stat: 'iron' }); IS.d = real;
  assert.equal(IS.outcome(s.roll), 'miss'); assert.equal(IS.canBurn(s, s.roll), 'weak'); IS.burn(reg, s); assert.equal(IS.outcome(s.roll), 'weak'); assert.equal(s.char.momentum, 2);
});
test('negative momentum cancels a matching action die', () => {
  const s = fresh(); s.char.momentum = -4; dice(4, 5, 6); IS.begin(reg, s, { move: 'face-danger', stat: 'iron' }); IS.d = real; assert.equal(s.roll.cancelled, true); assert.equal(IS.score(s.roll), 3);
});
test('debilities lower max momentum and reset, and block recovery', () => {
  const s = fresh(); s.char.momentum = 10; IS.setDebility(reg, s, 'wounded', true); assert.equal(s.char.momentum, 9); assert.equal(IS.resetMomentum(reg, s), 1);
  IS.setDebility(reg, s, 'shaken', true); assert.equal(IS.resetMomentum(reg, s), 0); s.char.health = 1; IS.change(reg, s, 'health', 2); assert.equal(s.char.health, 1);
});
test('harm overflow goes to momentum, then to a setback', () => {
  const s = fresh(); s.char.health = 1; s.char.momentum = -5; IS.change(reg, s, 'health', -4); assert.equal(s.char.health, 0); assert.equal(s.char.momentum, -6);
  const p = s.pending.find(x => x.move === 'face-a-setback'); assert.equal(p.amount, 2); IS.spread(reg, s, p.id, { spirit: 2 }); assert.equal(s.char.spirit, 3); assert.equal(s.pending.length, 0);
});
test('supply hitting 0 marks unprepared through Out of Supply', () => {
  const s = fresh(); s.char.supply = 1; IS.change(reg, s, 'supply', -2); const p = s.pending[0]; assert.equal(p.move, 'out-of-supply'); assert.equal(p.amount, 1);
  IS.spread(reg, s, p.id, { health: 1 }); assert.equal(s.char.debs.unprepared, true); assert.equal(s.char.health, 4);
});
test('endure harm: rolls after loss, higher of health/iron, table at 0', () => {
  const s = fresh(); s.char.health = 2; go(s, { move: 'endure-harm', stat: 'max:health,iron', amount: 2 }, [1, 9, 8], { '1.0': [2] });
  assert.equal(s.char.health, 0); assert.equal(s.char.momentum, 1); assert.equal(last(s).stat, 'iron'); assert.equal(s.pending[0].table, 'endure-harm-table');
});
test('a whole fight: enter, strike, clash, end', () => {
  const s = fresh(); go(s, { move: 'enter-the-fray', stat: 'heart', create: { name: 'Raider', rank: 'dangerous' } }, [6, 1, 2]); assert.equal(s.combat.init, 'you'); assert.equal(s.char.momentum, 4);
  const id = s.tracks[0].id; go(s, { move: 'strike', trackId: id }, [6, 1, 2]); assert.equal(s.tracks[0].ticks, 24, '3 harm x 2 boxes');
  go(s, { move: 'strike', trackId: id }, [1, 9, 3]); assert.equal(s.combat.init, 'foe'); assert.equal(s.tracks[0].ticks, 40);
  go(s, { move: 'clash', trackId: id }, [6, 1, 2], { 2: [0] }); assert.equal(s.combat.init, 'you');
  go(s, { move: 'end-the-fight', trackId: id }, [null, 3, 9]); assert.equal(s.combat, null); assert.equal(s.tracks[0].status, 'defeated');
});
test('losing fights queues harm at foe rank', () => {
  const s = fresh(); go(s, { move: 'enter-the-fray', stat: 'heart', create: { name: 'Bear', rank: 'formidable' } }, [6, 1, 2]);
  s.tracks[0].ticks = 20; go(s, { move: 'end-the-fight', trackId: s.tracks[0].id }, [null, 3, 9], { 1: [0] }); assert.equal(s.pending[0].move, 'endure-harm'); assert.equal(s.pending[0].amount, 3);
});
test('turn the tide adds +1, +1 momentum on a hit, only next move', () => {
  const s = fresh(); go(s, { move: 'enter-the-fray', stat: 'heart', create: { name: 'X', rank: 'dangerous' } }, [1, 9, 9]); assert.equal(s.combat.init, 'foe'); s.pending = [];
  IS.begin(reg, s, { move: 'turn-the-tide' }); assert.equal(s.combat.init, 'you'); assert.equal(s.combat.tide, true); assert.equal(s.next.length, 1);
  const m = s.char.momentum; go(s, { move: 'strike', trackId: s.tracks[0].id, next: [s.next[0].id] }, [3, 6, 2]); assert.equal(last(s).score, 7); assert.equal(s.char.momentum, m + 1); assert.equal(s.next.length, 0);
});
test('vow: progress, fulfilment xp, recommit', () => {
  const s = fresh(); go(s, { move: 'swear-an-iron-vow', stat: 'heart', create: { name: 'V', rank: 'formidable' } }, [6, 1, 9]); const t = s.tracks[0];
  IS.begin(reg, s, { move: 'reach-a-milestone', trackId: t.id }); assert.equal(t.ticks, 4); t.ticks = 30;
  go(s, { move: 'fulfill-your-vow', trackId: t.id }, [null, 9, 10], { 0: [0] }); assert.equal(t.rank, 'extreme'); assert.equal(t.ticks, 4);
  t.ticks = 40; go(s, { move: 'fulfill-your-vow', trackId: t.id }, [null, 1, 10]); assert.equal(s.char.xp, 3, 'weak extreme = 3'); assert.equal(t.status, 'fulfilled');
});
test('forsaking costs spirit equal to rank', () => { const s = fresh(); const t = IS.addTrack(s, 'vow', 'V', 'epic'); IS.begin(reg, s, { move: 'forsake-your-vow', trackId: t.id }); assert.equal(s.pending[0].amount, 5); });
test('death bargain: weak hit curses, a miss on the vow kills, success then clears', () => {
  const a = fresh(); go(a, { move: 'face-death', stat: 'heart' }, [3, 4, 9], { 0: [1] }); assert.ok(a.char.debs.cursed); const p = a.pending[0];
  const b = IS.clone(a); go(b, { move: 'swear-an-iron-vow', stat: 'heart', pendingId: p.id, create: { name: 'D', rank: 'extreme' } }, [1, 9, 9]); assert.equal(b.char.status, 'died');
  go(a, { move: 'swear-an-iron-vow', stat: 'heart', pendingId: p.id, create: { name: 'D', rank: 'extreme' } }, [6, 1, 1]); assert.equal(a.char.status, ''); a.tracks[0].ticks = 40;
  go(a, { move: 'fulfill-your-vow', trackId: a.tracks[0].id }, [null, 1, 2]); assert.equal(a.char.debs.cursed, false);
});
test('sojourn: bond grants an extra pick; focus miss removes the benefit', () => {
  const s = fresh(); Object.assign(s.char, { health: 2, spirit: 2, supply: 2 }); go(s, { move: 'sojourn', stat: 'heart', adds: [{ t: 'bond', n: 1, bond: true }] }, [6, 1, 2], { 0: [3, 4, 5] });
  assert.deepEqual([s.char.health, s.char.spirit, s.char.supply], [4, 4, 4]); const p = s.pending[0]; go(s, { move: 'sojourn-focus', stat: 'heart', focus: 'health', pendingId: p.id }, [1, 9, 9]); assert.equal(s.char.health, 2);
});
test('asset bonuses: adds, momentum, harm, cost', () => {
  const s = fresh(); const h = IS.addAsset(reg, s, 'hound'); h.on = [true, true, true]; const m = IS.modsFor(reg, s, reg.moves.get('gather-information')); assert.equal(m.length, 1);
  go(s, { move: 'gather-information', stat: 'wits', mods: m }, [6, 1, 2]); assert.equal(last(s).score, 8); assert.equal(s.char.momentum, 5);
  assert.equal(IS.modsFor(reg, s, reg.moves.get('strike')).length, 2);
});
test('companion death gives xp per ability', () => { const s = fresh(); const h = IS.addAsset(reg, s, 'hound'); h.on = [true, true, false]; go(s, { move: 'companion-endure-harm', stat: 'max:heart,@companion', companion: h.uid, amount: 4 }, [1, 9, 9]); assert.equal(s.char.assets.length, 0); assert.equal(s.char.xp, 2); });
test('journey and camp preparation', () => {
  const s = fresh(); go(s, { move: 'make-camp', stat: 'supply' }, [6, 1, 2], { 0: [2, 4] }); assert.equal(s.next[0].for[0], 'undertake-a-journey');
  go(s, { move: 'undertake-a-journey', stat: 'wits', next: [s.next[0].id], create: { name: 'North', rank: 'dangerous' } }, [6, 1, 2], { 0: [1] }); assert.equal(s.tracks[0].ticks, 8); assert.equal(s.char.supply, 4);
});
test('duel boasts', () => { const s = fresh(); go(s, { move: 'draw-the-circle', stat: 'heart', create: { name: 'K', rank: 'dangerous' } }, [6, 1, 2], { 2: [0, 2] }); assert.equal(s.combat.init, 'foe'); assert.equal(s.char.momentum, 5); assert.equal(s.tracks[0].myHarm, 1); });
test('every move and asset move resolves at every outcome without throwing', () => {
  const all = [...reg.moves.values(), ...core.assets.flatMap(a => a.abilities.filter(b => b.move).map(b => ({ ...b.move, asset: a.id })))]; let n = 0;
  for (const mv of all) if (['action', 'progress', 'none'].includes(mv.kind)) for (const d of [[6, 1, 1], [4, 1, 10], [1, 10, 10]]) for (const low of [0, 1]) for (const ro of mv.rolls || [{ stat: 'heart' }]) for (let pickAt = 0; pickAt < 8; pickAt++) {
    const s = fresh(); if (low) Object.assign(s.char, { health: 0, spirit: 0, supply: 0, momentum: -6 }); s.combat = mv.track === 'foe' ? { init: 'you' } : null;
    const c = IS.addAsset(reg, s, mv.asset || 'hound'), h = IS.addAsset(reg, s, 'hound'); s.bonds.list.push({ id: 'b', name: 'B' });
    let tid = mv.track === 'bonds' ? 'bonds' : mv.track ? IS.addTrack(s, mv.track, 'T', 'dangerous', { ticks: 20 }).id : null;
    dice(...(mv.kind === 'progress' ? [null, d[1], d[2]] : d)); IS.begin(reg, s, { move: mv.id, stat: ro.stat, trackId: tid, amount: mv.amount ? 2 : 0, companion: h.uid, assetUid: c.uid, bondId: 'b', bondName: 'N', target: 'me', focus: 'health' }); IS.d = real;
    if (s.roll) { for (const ch of IS.choices(reg, s, s.roll)) { const ok = ch.options.filter(o => o.ok).map(o => o.i); s.roll.picks[ch.path] = ok.slice(pickAt % Math.max(1, ok.length)).concat(ok).filter((x, i, a) => a.indexOf(x) === i).slice(0, ch.max); } assert.ok(IS.ready(reg, s, s.roll), mv.id); IS.commit(reg, s); }
    const k = s.char; assert.ok(k.health >= 0 && k.health <= 5 && k.spirit >= 0 && k.supply >= 0 && k.supply <= 5 && k.momentum >= -6 && k.momentum <= 10, mv.id); n++;
  }
  assert.ok(n > 500);
});
test('oracles and undo', () => {
  const s = fresh(); for (const o of reg.oracles.values()) for (let i = 0; i < 60; i++) for (const r of IS.rollOracle(reg, s, o.id)) assert.ok(r.text && !/undefined/.test(r.text));
  IS.snapshot(s, 'x'); const before = JSON.stringify({ ...s, undo: 0 }); go(s, { move: 'face-danger' }, [6, 1, 1]); IS.undo(s); assert.equal(JSON.stringify({ ...s, undo: 0 }), before);
});
test('expansion pack: new track type, patches, composed oracles, stat tables', () => {
  const x = JSON.parse(fs.readFileSync(new URL('./sample-pack.json', import.meta.url))); assert.deepEqual(IS.checkPack(x), []); const r2 = IS.registry([core, x]), s = fresh();
  dice(4, 1, 10); IS.begin(r2, s, { move: 'sample-explore', stat: 'wits', create: { name: 'Old Mine', rank: 'dangerous', extra: { fields: { theme: 'haunted' } } } }); IS.d = real; IS.commit(r2, s);
  assert.equal(s.tracks[0].ticks, 8); assert.equal(s.pending[0].table, 'sample-event'); const res = IS.rollOracle(r2, s, 'sample-event', s.tracks[0]); assert.ok(res[0].text);
  assert.equal(r2.moves.get('make-camp').note, 'patched'); assert.equal(reg.moves.get('make-camp').note, undefined);
});
const S = (over = {}) => { const s = fresh(); return Object.assign(s, over); };
test('parser: plain phrasing', () => {
  const cases = [['I creep past the sleeping guards', 'face-danger', 'shadow'], ['I climb the icy cliff', 'face-danger', 'edge'], ['I search the ruins for clues', 'gather-information'], ['I question the innkeeper about the missing child', 'gather-information'], ['I try to convince the overseer to let us in', 'compel', 'heart'], ['I threaten the raider with my axe', 'compel', 'iron'], ['I lie to the guard about who I am', 'compel', 'shadow'], ['I bandage my wounds', 'heal'], ['I hunt for deer in the woods', 'resupply'], ['We make camp under a rock shelf', 'make-camp'], ['I set out for the village of Highmount', 'undertake-a-journey'], ['I swear to avenge my brother', 'swear-an-iron-vow'], ['I draw my sword and charge at the bandits', 'enter-the-fray'], ['I study the terrain and plan my approach', 'secure-an-advantage', 'wits'], ['I challenge him to a duel', 'draw-the-circle'], ['Are there wolves nearby?', 'ask-the-oracle'], ['I crept through the shadows', 'face-danger', 'shadow'], ['I stay in the village and rest for a few days', 'sojourn'], ['I barter with the trader for a better price', 'compel', 'heart'], ['I swim across the raging river', 'face-danger', 'iron'], ['I set a trap for the wolves', 'secure-an-advantage']];
  const bad = []; for (const [t, m, st] of cases) { const r = IS.suggest(reg, S(), t)[0]; if (!r || r.move.id !== m || (st && r.stat.stat !== st)) bad.push([t, r && r.move.id, r && r.stat.stat]); } assert.deepEqual(bad, []);
});
test('parser: combat context and plain narration', () => {
  const f = init => { const s = S({ combat: { init } }); IS.addTrack(s, 'foe', 'Raider', 'dangerous', { ticks: 30 }); return s; };
  assert.equal(IS.suggest(reg, f('you'), 'I swing my axe at him')[0].move.id, 'strike'); assert.equal(IS.suggest(reg, f('foe'), 'I swing my axe at him')[0].move.id, 'clash'); assert.equal(IS.suggest(reg, f('foe'), 'I dodge the spear')[0].move.id, 'face-danger'); assert.equal(IS.suggest(reg, f('you'), 'I deliver the killing blow')[0].move.id, 'end-the-fight');
  const n = IS.suggest(reg, S(), 'The morning is cold and grey.'); assert.ok(!n.length || n[0].score < 2);
});
test('parser learns corrections', () => { const L = {}; const t = 'I parley beside the standing stone'; for (let i = 0; i < 2; i++) IS.learn(L, t, 'compel', 'face-danger'); assert.equal(IS.suggest(reg, S(), 'I parley again', L)[0].move.id, 'compel'); });
