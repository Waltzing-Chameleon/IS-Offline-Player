import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import '../src/engine.js'; import '../src/pdf-widths.js'; import '../src/export.js'; import '../src/import.js';
const IS = globalThis.IS, reg = IS.registry([JSON.parse(fs.readFileSync(new URL('../packs/ironsworn.json', import.meta.url)))]);
const camp = () => {
  const s = IS.newCampaign('The *Long* Winter', []), c = s.char; Object.assign(c, { name: 'Kára', concept: 'A hunter.', stats: { edge: 2, heart: 1, iron: 3, shadow: 1, wits: 2 }, health: 3, momentum: -2, xp: 4, xpSpent: 2, notes: 'Rope' }); c.debs.wounded = true;
  const a = IS.addAsset(reg, s, 'cave-lion'); a.fields.Name = 'Ash'; a.on = [false, true, false]; IS.addTrack(s, 'vow', 'Find my sister', 'epic').ticks = 8; IS.addTrack(s, 'journey', 'North', 'dangerous').status = 'reached';
  s.bonds.list.push({ id: '1', name: 'Old Marra' }); const t = reg.truths.get('iron'); s.truths.iron = { i: 1, text: t.options[1].text }; s.truths.beasts = { i: -1, text: 'My own beasts.' }; s.notes.push({ title: 'Tarn', text: 'A smith.\nOwes me.' });
  s.log.push({ id: 'a', ts: Date.parse('December 24, 2026'), kind: 'session', text: 'Session 1' }); IS.addStory(s, 'It snowed.\nI walked 3 miles.'); IS.addNote(s, 'Check the well'); return s;
};
const check = d => {
  assert.equal(d.name, 'The *Long* Winter'); assert.equal(d.char, 'Kára'); assert.equal(d.concept, 'A hunter.'); assert.deepEqual(d.stats, { edge: 2, heart: 1, iron: 3, shadow: 1, wits: 2 }); assert.equal(d.meters.health, 3); assert.equal(d.meters.momentum, -2); assert.equal(d.xp, 4); assert.equal(d.xpSpent, 2); assert.equal(d.debs.wounded, true); assert.equal(d.charNotes, 'Rope');
  assert.deepEqual(d.assets.map(a => [a.id, a.called, a.on]), [['cave-lion', 'Ash', [false, true, false]]]); assert.deepEqual(d.tracks.map(t => [t.type, t.name, t.rank, t.ticks, t.status]), [['vow', 'Find my sister', 'epic', 8, ''], ['journey', 'North', 'dangerous', 0, 'reached']]); assert.deepEqual(d.bonds, ['Old Marra']);
  assert.equal(d.truths.iron.i, 1); assert.deepEqual(d.truths.beasts, { i: -1, text: 'My own beasts.' }); assert.deepEqual(d.notes, [{ title: 'Tarn', text: 'A smith.\nOwes me.' }]);
  assert.deepEqual(d.log.map(e => [e.kind, e.text]), [['session', 'Session 1'], ['story', 'It snowed.'], ['story', 'I walked 3 miles.'], ['note', 'Check the well']]);
};
const full = { mechanics: true, sheet: true, world: true };
test('its own Markdown export reads back', () => check(IS.readCampaign(reg, IS.toMarkdown(IS.document(reg, camp(), full))).draft));
test('its own ODT export reads back', async () => check(IS.readCampaign(reg, await IS.fileText(IS.toOdt(IS.document(reg, camp(), full)))).draft));
test('loose pasted notes', () => {
  const d = IS.readCampaign(reg, `Name: Tova\nEdge 1, Heart 2, Iron 1, Shadow 2, Wits 3\nHealth: 4\nSpirit: 5\nSupply 2\nMomentum +3\nAssets: Archer, Healer, Hound, Nonsense\nVow: Avenge the village (extreme)\nBond: Hild\n\nSession 1\nWe left at dawn. I had 3 arrows.\n\nThe bridge was gone.\n\nSession 2 - The Fens\nMud everywhere.`).draft;
  assert.equal(d.char, 'Tova'); assert.equal(d.stats.wits, 3); assert.deepEqual(d.meters, { health: 4, spirit: 5, supply: 2, momentum: 3 }); assert.ok(d.assets.length >= 2, JSON.stringify(d.assets)); assert.equal(d.tracks[0].rank, 'extreme'); assert.deepEqual(d.bonds, ['Hild']);
  assert.deepEqual(d.log.map(e => [e.kind, e.text]), [['session', 'Session 1'], ['story', 'We left at dawn. I had 3 arrows.'], ['story', 'The bridge was gone.'], ['session', 'Session 2 - The Fens'], ['story', 'Mud everywhere.']]);
});
test('plain prose keeps every word', () => { const t = 'The snow fell.\n\nI had iron in my hand, and wits 2 spare.\n\n- one\n- two'; const d = IS.readCampaign(reg, t).draft; assert.deepEqual(d.log.map(e => e.text), ['The snow fell.', 'I had iron in my hand, and wits 2 spare.', '• one\n• two']); assert.deepEqual(d.stats, {}); });
test('backups pass through, damaged ones say so', () => { assert.equal(IS.readCampaign(reg, '{"format":"x"}').backup.format, 'x'); assert.throws(() => IS.readCampaign(reg, '{"format":'), /damaged/); });
test('PDFs are refused with advice', async () => { await assert.rejects(IS.fileText(new TextEncoder().encode('%PDF-1.4')), /paste/); });
test('hand-typed labelled notes', () => {
  const d = IS.readCampaign(reg, `Kara's campaign\n\nCharacter: Kara\nEdge: 2\nHeart - 1\nIron: 3\nShadow = 1\nWits: 2\nHealth 4/5\nSpirit 5\nMomentum -2\nXP: 4 (2 spent)\n\nAssets\n- Hound (Ash)\n- Archer, abilities 1 and 3\n- Herbalist - second ability\n\nVows\n- Find my sister (epic) 3/10\n- Bring back the healer, dangerous, 2 boxes\n- Burn the bridge - formidable - done\n- Avenge the ten, extreme\n\nBonds\nOld Marra\n\nSession 1\nWe left.`).draft;
  assert.equal(d.name, "Kara's campaign"); assert.deepEqual(d.stats, { edge: 2, heart: 1, iron: 3, shadow: 1, wits: 2 }); assert.deepEqual(d.meters, { health: 4, spirit: 5, momentum: -2 }); assert.equal(d.xp, 4); assert.equal(d.xpSpent, 2);
  assert.deepEqual(d.assets.map(a => [a.id, a.called, a.on.map(Number).join('')]), [['hound', 'Ash', '000'], ['archer', undefined, '101'], ['herbalist', undefined, '010']]);
  assert.deepEqual(d.tracks.map(t => [t.name, t.rank, t.ticks, t.status]), [['Find my sister', 'epic', 12, ''], ['Bring back the healer', 'dangerous', 8, ''], ['Burn the bridge', 'formidable', 0, 'done'], ['Avenge the ten', 'extreme', 0, '']]); assert.deepEqual(d.log.map(e => e.text), ['Session 1', 'We left.']);
});
test('casual notes: numbers read, prose becomes suggestions only', () => {
  const d = IS.readCampaign(reg, `Kara - ironsworn game\nstats: edge 2 heart 1 iron 3 shadow 1 wits 2\nhp 4, spirit 5, supply 3, momentum 4\nmy vow is to find my sister, its epic\nI have a hound called Ash\n3/12 - left redcrest, rolled a weak hit on the journey, lost 1 supply\n3/19 - wolves! killed two. Forged a bond with Old Marra.`).draft;
  assert.equal(Object.keys(d.stats).length, 5); assert.equal(d.meters.health, 4); assert.equal(d.tracks.length + d.assets.length + d.bonds.length, 0);
  assert.deepEqual(d.hints.map(h => h.label), ['Character name: Kara', 'Vow: Find my sister (epic)', 'Asset: Hound (Ash)', 'Bond: Old Marra']);
  assert.equal(d.log.length, 3); while (d.hints.length) IS.applyHint(reg, d, d.hints[0]); assert.equal(d.char, 'Kara'); assert.equal(d.assets[0].called, 'Ash'); assert.equal(d.tracks[0].rank, 'epic');
});
test('story prose does not raise false suggestions', () => { const d = IS.readCampaign(reg, 'The hound barked at us.\n\nI went to the river to drink.\n\nA hunter gave me bread. He had 3 arrows and little health.\n\nWe vowed nothing.').draft; assert.deepEqual(d.hints, []); });
test('last mention of a meter wins', () => { const d = IS.readCampaign(reg, 'My health is 4.\n\nNow I am down to 2 health.').draft; assert.deepEqual(d.hints.map(h => h.label), ['Health: 2']); });
test('AI reply in a code block', () => { const d = IS.readCampaign(reg, 'Here you go:\n\n```markdown\n# Winter\n\nName: Tova\nEdge 1, Heart 2, Iron 1, Shadow 2, Wits 3\n\n## Assets\n- Hound (Ash)\n\n## The story\n\n### Session 1\nWe left at dawn.\n```').draft; assert.equal(d.name, 'Winter'); assert.equal(d.char, 'Tova'); assert.equal(d.assets.length, 1); assert.equal(d.log.length, 2); });
