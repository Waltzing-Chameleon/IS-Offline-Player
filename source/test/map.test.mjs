import fs from 'node:fs'; import test from 'node:test'; import assert from 'node:assert/strict';
import '../src/engine.js'; import '../src/pdf-widths.js'; import '../src/export.js';
const IS = globalThis.IS, reg = IS.registry([JSON.parse(fs.readFileSync(new URL('../packs/ironsworn.json', import.meta.url)))]);
const at = (x, y) => IS.regionAt(reg, x, y)?.id;
test('every region is reachable at its place on the map', () => {
  for (const [id, x, y] of [['shattered-wastes', 1000, 200], ['veiled-mountains', 800, 430], ['tempest-hills', 700, 600], ['hinterlands', 700, 800], ['ragged-coast', 560, 1330], ['deep-wilds', 700, 1250], ['havens', 1040, 1200], ['flooded-lands', 1255, 1450], ['barrier-islands', 290, 1155]]) assert.equal(at(x, y), id);
  assert.equal(at(50, 1200), undefined);
});
test('a campaign without a map reads as empty and stays untouched', () => { const s = IS.newCampaign('x', ['ironsworn']); delete s.map; assert.deepEqual(IS.mapOf(s).marks, []); assert.equal(IS.markAt(s), null); assert.ok(!('map' in s)); });
test('travel leaves a trail, and undo restores it', () => {
  const s = IS.newCampaign('x', ['ironsworn']); IS.moveTo(s, 10, 10); IS.snapshot(s, 'travel'); IS.moveTo(s, 20.4, 20);
  assert.deepEqual(s.map, { at: { x: 20, y: 20 }, trail: [{ x: 10, y: 10 }], marks: [] }); IS.undo(s); assert.deepEqual(s.map.at, { x: 10, y: 10 }); assert.equal(s.map.trail.length, 0);
  for (let i = 0; i < 200; i++) IS.moveTo(s, i, i); assert.equal(s.map.trail.length, 80);
});
test('landmarks add, edit, delete and export', () => {
  const s = IS.newCampaign('x', ['ironsworn']), k = IS.setMark(s, { x: 1040, y: 1200, kind: 'ruin', name: 'Cinderhome', note: 'Burned\nlong ago' }); IS.setMark(s, { ...k, name: 'Ashhome' });
  assert.equal(s.map.marks.length, 1); IS.moveTo(s, k.x, k.y); assert.equal(IS.markAt(s).name, 'Ashhome');
  const m = IS.toMarkdown(IS.document(reg, s, { world: true })); assert.match(m, /Now at Ashhome, Havens\./); assert.match(m, /\*\*Ashhome\*\* \(ruin, Havens\): Burned long ago/);
  assert.ok(!/Ashhome/.test(IS.toMarkdown(IS.document(reg, s, {})))); IS.dropMark(s, k.id); assert.equal(s.map.marks.length, 0);
});
test('correcting a place adds no trail, and a landmark carries you with it', () => {
  const s = IS.newCampaign('x', ['ironsworn']), k = IS.setMark(s, { x: 50, y: 60, kind: 'camp', name: 'Camp', note: '' }); IS.moveTo(s, 50, 60); IS.moveTo(s, 90, 90); IS.placeAt(s, 95, 99);
  assert.deepEqual(s.map.at, { x: 95, y: 99 }); assert.equal(s.map.trail.length, 1); IS.setMark(s, { ...k, x: 55, y: 66 }); assert.deepEqual(s.map.trail, [{ x: 55, y: 66 }]); assert.deepEqual(s.map.at, { x: 95, y: 99 });
  IS.moveTo(s, 55, 66); IS.setMark(s, { ...s.map.marks[0], x: 70, y: 70 }); assert.equal(IS.markAt(s).name, 'Camp');
});
