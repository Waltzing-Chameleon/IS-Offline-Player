// Turns a sentence into move suggestions. It only suggests; the player decides.
(function (root) {
const IS = root.IS = root.IS || {};
const IRR = { swam: 'swim', crept: 'creep', snuck: 'sneak', ran: 'run', fought: 'fight', shot: 'shoot', struck: 'strike', swore: 'swear', sworn: 'swear', hid: 'hide', hidden: 'hide', fled: 'flee', slept: 'sleep', drew: 'draw', drawn: 'draw', threw: 'throw', rode: 'ride', sought: 'seek', told: 'tell', stole: 'steal', lying: 'lie', lied: 'lie', made: 'make', took: 'take', went: 'go', leapt: 'leap', swung: 'swing', built: 'build', broke: 'break', bound: 'bind', dove: 'dive', slid: 'slip', spoke: 'speak', asked: 'ask', begged: 'beg', found: 'find', held: 'hold', felt: 'feel', dying: 'die', gave: 'give', kept: 'keep', left: 'leave', caught: 'catch', kneel: 'kneel', wounds: 'wound', bows: 'bow', "i'm": 'i am', 'i’m': 'i am' };
const STOP = new Set(['the', 'a', 'an', 'my', 'his', 'her', 'their', 'our', 'its', 'to', 'at', 'of', 'and', 'then', 'i', 'we', 'this', 'that']);
const stem = w => {
  if (IRR[w]) w = IRR[w];
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3); else if (w.length > 4 && w.endsWith('ied')) w = w.slice(0, -3) + 'y'; else if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y'; else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2); else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 3 && /([bdgkmnprt])\1$/.test(w)) w = w.slice(0, -1);
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
};
const norm = t => t.toLowerCase().replace(/[‘’]/g, "'").replace(/\bi'm\b/g, 'i am').replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);
const toks = t => { const all = norm(t), k = all.filter(w => !STOP.has(w)); return (k.length ? k : all).map(stem); };
IS.tokens = toks;
const cache = new Map();
const cue = c => { let v = cache.get(c); if (!v) cache.set(c, v = toks(c)); return v; };
// Position of a cue in the text, allowing one word between the parts of a phrase. -1 when absent.
const find = (tk, c) => {
  for (let i = 0; i < tk.length; i++) {
    if (tk[i] !== c[0]) continue;
    if (c.length === 1 && c[0] === 'run' && /^(out|low|dry|short)$/.test(tk[i + 1])) continue; // "run out of" isn't running
    if (i && /^(not|never|don't|didn't|can't|won't|without)$/.test(tk[i - 1])) continue;
    let p = i, ok = true;
    for (let j = 1; j < c.length; j++) { if (tk[p + 1] === c[j]) p++; else if (tk[p + 2] === c[j]) p += 2; else { ok = false; break; } }
    if (ok) return i;
  }
  return -1;
};
const inText = (tk, name) => { const n = toks(name).filter(w => w.length > 2); return n.length && n.some(w => tk.includes(w)); };

IS.suggest = (reg, s, text, learn = {}) => {
  const tk = toks(text), out = [];
  if (!tk.length) return out;
  const inFight = !!s.combat, act = t => IS.active(s, t);
  // "The rain falls", "He tells me his name": scenery or someone else acting, so lean towards plain story.
  const words = norm(text), scene = !inFight && /^(the|he|she|it|they|his|her|their|its|my|our|there|this|that|these|those)$/.test(words[0]) && !words.some(w => w === 'i' || w === 'we' || w === "i'll" || w === "we'll");
  const consider = (mv, cues, extra) => {
    let score = 0; const why = []; let first = 99;
    (cues || []).forEach((list, lvl) => { for (const c of list) { const ct = cue(c), at = find(tk, ct); if (at < 0) continue; score += lvl ? 1 : 3 + (ct.length - 1) * 1.8; if (!lvl) first = Math.min(first, at); if (why.length < 3 && !why.some(w => w.includes(c) || c.includes(w))) why.push(c); } });
    if (first < 99) score += Math.max(0, 1 - first * 0.15);
    for (const w of new Set(tk)) { const n = (learn[w] || {})[mv.id]; if (n) score += Math.min(2.5, n * 0.8); }
    const id = mv.id;
    if (mv.combat) score *= !inFight ? 0 : s.combat.init === mv.combat ? 1.5 : id === 'end-the-fight' ? 0.5 : 0.35;
    if (id === 'end-the-fight' && score && act('foe').every(t => IS.boxes(t) < 3)) score *= 0.6;
    if (id === 'enter-the-fray' && inFight) score *= 0.3;
    if (id === 'turn-the-tide' && inFight && s.combat.tide) score = 0;
    if (id === 'battle' && inFight) score *= 0.5;
    if (['undertake-a-journey', 'make-camp', 'sojourn', 'resupply'].includes(id) && inFight) score *= 0.2;
    if (mv.kind === 'progress' && mv.track !== 'bonds' && !act(mv.track).length) score = 0;
    if (mv.kind === 'none' && mv.track && !act(mv.track).length) score = 0;
    if (mv.bondPick && !s.bonds.list.length) score = 0;
    if (mv.companion && !IS.companions(reg, s).length) score = 0;
    if (scene) score *= 0.45;
    if (score <= 0) return;
    const sug = { move: mv, score, why, ...extra };
    if (mv.track && mv.track !== 'bonds' && mv.create !== 'always') { const ts = act(mv.track), hit = ts.find(t => inText(tk, t.name)); if (hit) { sug.trackId = hit.id; sug.score += 1; } else if (ts.length) sug.trackId = ts[ts.length - 1].id; }
    sug.stat = IS.guessStat(reg, s, mv, tk);
    out.push(sug);
  };
  for (const mv of reg.moves.values()) if (!mv.hidden && mv.kind !== 'price' && mv.kind !== 'oracle') consider(mv, mv.cues);
  for (const mv of IS.assetMoves(reg, s)) consider(mv, [[mv.name.toLowerCase()], []], { assetUid: mv.assetUid });
  // Nothing recognised but a stat fits: offer the catch-all moves.
  if (!out.some(o => o.score >= 3)) for (const [id, sc] of [['face-danger', 1.6], ['secure-an-advantage', 1.4]]) { const mv = reg.moves.get(id); if (mv && !out.some(o => o.move.id === id)) { const st = IS.guessStat(reg, s, mv, tk); if (st.why) out.push({ move: mv, score: sc, why: [st.why], stat: st }); } }
  out.sort((a, b) => b.score - a.score);
  const top = out.length ? out[0].score : 0, list = out.filter(o => o.score >= Math.max(1, top * 0.3)).slice(0, 4);
  if (/\?\s*$/.test(text.trim())) { const m = reg.moves.get('ask-the-oracle'); if (m) list.unshift({ move: m, score: 99, why: ['ends with a question mark'], stat: {} }); }
  return list;
};
IS.guessStat = (reg, s, mv, tk) => {
  if (!mv.rolls) return {};
  let best = null;
  mv.rolls.forEach((o, i) => {
    const st = reg.stats.get(o.stat); let sc = 0, w = '';
    for (const c of st && st.cues || []) if (find(tk, cue(c)) >= 0) { sc++; w = w || c; }
    for (const x of toks(o.t || '')) if (x.length > 3 && tk.includes(x)) sc += 0.5;
    if (sc && (!best || sc > best.sc)) best = { i, stat: o.stat, sc, why: w };
  });
  if (best) return best;
  let i = 0; if (mv.rolls.length > 2) mv.rolls.forEach((o, j) => { if (IS.statValue(reg, s, o.stat) > IS.statValue(reg, s, mv.rolls[i].stat)) i = j; });
  return { i, stat: mv.rolls[i].stat, guess: mv.rolls.length > 1 };
};
// Remember which move the player picked so wording they reuse is recognised next time.
IS.learn = (store, text, moveId, topId) => {
  if (moveId === topId) return;
  for (const w of new Set(toks(text))) if (w.length > 3) { const m = store[w] = store[w] || {}; m[moveId] = (m[moveId] || 0) + 1; }
};
})(typeof globalThis !== 'undefined' ? globalThis : self);
