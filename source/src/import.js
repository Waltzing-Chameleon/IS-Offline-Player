// Reads a campaign kept elsewhere: this app's backup or exports, or any plain notes.
// Whatever isn't recognised as character details goes in the journal, so nothing is dropped.
(function (root) {
const IS = root.IS = root.IS || {};
const xmlText = t => t.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x?)([0-9a-f]+);/gi, (m, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&amp;/g, '&').replace(/([\\`*_])/g, '\\$1'); // escaped: marks in a document are literal
const unzip = async (b, want) => {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw Error('the file is damaged');
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i--;) {
    const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
    if (name === want) { const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = b.slice(s, s + size); return new TextDecoder().decode(how ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer() : raw); }
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return null;
};
const odt = x => [...x.replace(/^[\s\S]*?<office:text[^>]*>/, '').matchAll(/<text:(h|p)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/text:\1>)/g)].map(([, k, a, t = '']) => {
  t = xmlText(t.replace(/<text:s(?: text:c="(\d+)")?\/>/g, (m, n) => ' '.repeat(n || 1)).replace(/<text:tab\/>/g, ' ').replace(/<text:line-break\/>/g, '\n'));
  const st = (/style-name="([^"]*)"/.exec(a) || [])[1], lv = +(/outline-level="(\d)"/.exec(a) || [])[1];
  return k === 'h' ? '#'.repeat(lv + 1 || 2) + ' ' + t : st === 'Title' ? '# ' + t : st === 'Mechanics' ? '> ' + t : st === 'Subitem' ? '  - ' + t.replace(/^•\s*/, '') : t.replace(/^•\s*/, '- ');
}).join('\n\n');
const docx = x => [...x.matchAll(/<w:p\b[^>]*?>([\s\S]*?)<\/w:p>/g)].map(([, t]) => { const h = /<w:pStyle w:val="(Title|Heading(\d))"/i.exec(t); return (h ? '#'.repeat(h[2] ? +h[2] + 1 : 1) + ' ' : /<w:numPr>/.test(t) ? '- ' : '') + xmlText(t.replace(/<w:(br|tab)\b[^>]*\/>/g, ' ')); }).join('\n\n');
IS.fileText = async bytes => {
  const b = new Uint8Array(bytes), sig = String.fromCharCode(...b.subarray(0, 4));
  if (sig === '%PDF') throw Error('PDFs can’t be read here. Open it, copy the text and paste it instead');
  if (sig === 'PK\x03\x04') { const o = await unzip(b, 'content.xml'); if (o) return odt(o); const w = await unzip(b, 'word/document.xml'); if (w) return docx(w); throw Error('that kind of file isn’t supported'); }
  const t = new TextDecoder(b[0] === 255 && b[1] === 254 ? 'utf-16le' : 'utf-8').decode(b); if (t.includes('\0')) throw Error('that kind of file isn’t supported'); return t;
};

const plain = t => t.replace(/\\([\\`*_[\]<>#+.)-])/g, (m, c) => '\uE000' + c.charCodeAt(0) + ';').replace(/(\*\*|__)(.+?)\1/g, '$2').replace(/(^|[^\w*])([*_])(?=\S)(.+?)\2(?![\w*])/g, '$1$3').replace(/\uE000(\d+);/g, (m, c) => String.fromCharCode(c)).trim();
const SECT = [['story', /^(the )?(story|journal|log|campaign log)( so far)?$/], ['sheet', /^(character|character sheet|stats|condition|status|experience)$/], ['assets', /^assets?$/], ['tracks', /^(vows?|quests?|journeys?|vows and journeys|progress( tracks)?)$/], ['bonds', /^bonds?$/], ['truths', /^((the|your|my|our) )?(world|truths|world truths)$/], ['notes', /^(people, places and notes|npcs?|people|places|locations|notes|gear|inventory)$/]];
IS.blankDraft = () => ({ name: '', char: '', concept: '', stats: {}, assets: [], bonds: [], vow: '', rank: 'extreme', truths: {}, tracks: [], notes: [], meters: {}, debs: {}, xp: 0, xpSpent: 0, log: [], charNotes: '', spark: '' });
// Likely facts buried in prose. Offered to the player one tap at a time, never applied unasked.
IS.hints = (reg, n) => {
  const out = [], seen = new Set(), add = (kind, key, label, src, data) => { const k = kind + '|' + key.toLowerCase(); if (seen.has(k)) { if (kind !== 'meter') return; out.splice(out.findIndex(h => h.key === k), 1); } seen.add(k); src = src.trim(); out.push({ kind, key: k, label, src: src.length > 130 ? src.slice(0, 128) + '…' : src, ...data }); };
  const title = /^(\p{Lu}[\p{L}'’-]*?)(?:['’]s\b|\s+[-–:])/u.exec(n.name); if (title && !n.char && !/^(the|a|an|my|our|ironsworn|campaign)$/i.test(title[1])) add('name', title[1], `Character name: ${title[1]}`, n.name, { value: title[1] });
  const comps = [...reg.assets.values()].filter(a => a.type === 'Companion'), rest = [...reg.assets.values()].filter(a => a.type !== 'Companion');
  const N = "(\\p{Lu}[\\p{L}'’-]+(?: (?:the )?\\p{Lu}[\\p{L}'’-]+)?)", rx = (a, f = 'iu') => new RegExp(a, f);
  const lines = [n.concept, ...n.log.filter(e => e.kind !== 'session').map(e => e.text)].join('\n').split(/\n|(?<=[.!?])\s+/);
  for (const l of lines) {
    let m;
    if (!n.char && (m = rx(`\\b(?:[Mm]y name is|[Ii] ?['’]?a?m called|[Pp]laying as|[Mm]y character is|[Mm]y character,)\\s+${N}`, 'u').exec(l))) add('name', m[1], `Character name: ${m[1]}`, l, { value: m[1] });
    for (const a of comps) if (!n.assets.some(x => x.id === a.id) && (m = rx(`\\b(?:my|have an?|got an?|with an?|our|companion,? an?)\\s+(?:[\\p{L}-]+\\s+)?${a.name}\\b(.{0,40})`).exec(l))) { const c = rx(`^,?\\s*(?:is )?(?:called|named)?\\s*,?\\s*${N}`, 'u').exec(m[1]), nm = c && (/called|named|,/.test(m[1].slice(0, 12))) ? c[1] : ''; add('asset', a.id, `Asset: ${a.name}${nm ? ` (${nm})` : ''}`, l, { id: a.id, called: nm }); }
    for (const a of rest) if (!n.assets.some(x => x.id === a.id) && rx(`\\b(?:I ?['’]?a?m an?|(?:asset|path|talent|ritual)s?\\b.{0,30})\\s*${a.name}\\b`).test(l)) add('asset', a.id, `Asset: ${a.name}`, l, { id: a.id });
    if (m = /\b(?:I|we|my|she|he|they)\b[^.]{0,20}?\b(?:swore|swear|sworn|vowed|vow|vows|promised|oath|quest)\b(?:\s+(?:is|was|upon iron|on iron|an? (?:iron )?(?:vow|oath)|that|\p{L}+))?\s+to\s+(.+?)(?:[.;!]|,\s|$)/iu.exec(l)) { const nm = m[1].replace(/\s*\(.*$/, '').trim(), r = IS.RANKS.find(r => new RegExp(`\\b${r}\\b`, 'i').test(l)); if (nm.length > 3 && nm.length < 90 && !n.tracks.some(t => t.name.toLowerCase() === nm.toLowerCase())) add('track', nm, `Vow: ${nm[0].toUpperCase() + nm.slice(1)}${r ? ` (${r})` : ''}`, l, { name: nm[0].toUpperCase() + nm.slice(1), rank: r || 'dangerous' }); }
    if ((m = rx(`\\b(?:bond(?:ed)?|bonds) with\\s+${N}`, 'u').exec(l)) && !n.bonds.includes(m[1])) add('bond', m[1], `Bond: ${m[1]}`, l, { name: m[1] });
    for (const q of l.matchAll(/\b(health|hp|spirit|supply|momentum)\s+(?:is|are|at|now|down to|up to|dropped to|=)(?:\s+(?:now|at|down to|up to))*\s+([+−-]?\d+)\b|\b(?:down to|up to|now at|at|have)\s+([+−-]?\d+)\s+(health|hp|spirit|supply|momentum)\b/gi)) { const k = (q[1] || q[4]).toLowerCase().replace('hp', 'health'), v = +(q[2] || q[3]).replace('−', '-'); if (n.meters[k] == null && v <= 10) add('meter', k, `${k[0].toUpperCase() + k.slice(1)}: ${v}`, l, { meter: k, value: v }); }
  }
  return out;
};
IS.applyHint = (reg, n, h) => {
  if (h.kind === 'name') n.char = h.value; if (h.kind === 'bond') n.bonds.push(h.name); if (h.kind === 'meter') n.meters[h.meter] = h.value;
  if (h.kind === 'track') n.tracks.push({ type: 'vow', name: h.name, rank: h.rank, ticks: 0, status: '' });
  if (h.kind === 'asset') n.assets.push({ id: h.id, k: 0, on: reg.assets.get(h.id).abilities.map(b => !!b.on), ...(h.called ? { called: h.called } : {}) });
  n.hints = n.hints.filter(x => x !== h && !(h.kind === 'name' && x.kind === 'name'));
};
IS.TIDY = `Reformat my Ironsworn campaign notes into the layout below. Use only what my notes say. Leave out any line you have no information for, and don't guess numbers. Keep my journal text word for word. Reply with only the result, in one code block.

# Campaign name

Name: character name
Concept: one line

Edge 2, Heart 1, Iron 3, Shadow 1, Wits 2
Health 4, spirit 5, supply 3, momentum 4
XP: 0
Debilities: wounded, shaken

## Assets
- Hound (its name)

## Vows and journeys
- Find my sister (vow, epic): 3 of 10 progress
- The road north (journey, dangerous): 2 of 10 progress

## Bonds
- Old Marra

## The story

### Session 1
Journal text here.

My notes:

`;
IS.readCampaign = (reg, text) => {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim(), js = src.replace(/^```\w*\n?|\n?```$/g, '').trim();
  if (js[0] === '{') { let j; try { j = JSON.parse(js); } catch (e) { throw Error('it looks like a backup, but it’s cut short or damaged'); } return { backup: j }; }
  const n = IS.blankDraft(); let sect = '', lvl = 0, sub = null, asset = null, para = null, seenTitle = false;
  const say = (kind, t, ts) => { n.log.push({ kind, text: t, ...(ts ? { ts } : {}) }); };
  const findAsset = t => { const k = t.toLowerCase(); return [...reg.assets.values()].find(a => a.name.toLowerCase() === k); };
  const addAsset = t => {
    t = t.replace(/^(an?|the|my)\s+/i, ''); let nm = '', nth = [], q = /^(.+?)(?:\s*[,:–(-]\s*|\s+)(?:called|named)\s+([^)]+)\)?$/i.exec(t); if (q && findAsset(q[1])) { t = q[1]; nm = q[2]; }
    const m = /^(.*?)\s*\((.+)\)$/.exec(t); let a = findAsset(t) || m && (findAsset(m[2]) || findAsset(m[1]));
    if (!a && (q = /^(.+?)\s*[:,–]\s*(.+)$|^(.+?)\s+-\s+(.+)$/.exec(t))) { a = findAsset(q[1] || q[3]); if (a) nth = q[2] || q[4]; } else if (a && m && findAsset(m[1])) nth = m[2];
    if (a && typeof nth === 'string') { const w = nth; nth = []; [/\b(1|1st|first|one)\b/i, /\b(2|2nd|second|two)\b/i, /\b(3|3rd|third|three)\b/i].forEach((re, i) => { if (re.test(w)) nth.push(i); }); a.abilities.forEach((b, i) => { if (b.name && w.toLowerCase().includes(b.name.toLowerCase()) && !nth.includes(i)) nth.push(i); }); if (!nth.length && a.type === 'Companion' && /^[A-Z][\w'’-]*$/u.test(w)) nm = w; } if (!a) return null; let x = n.assets.find(y => y.id === a.id); if (!x) n.assets.push(x = { id: a.id, k: 0, on: a.abilities.map(b => !!b.on), ...(nm ? { called: nm.trim() } : m && findAsset(m[2]) ? { called: m[1] } : {}) }); if (nth.length) x.on = x.on.map((o, i) => nth.includes(i)); return x;
  };
  const addTrack = (t, dflt) => {
    let m = /^(.+?)\s*\(([^()]*)\)\s*(?::\s*(.*))?$/.exec(t), info = m ? m[2].toLowerCase() : ''; const rk = x => IS.RANKS.find(r => new RegExp(`\\b${r}\\b`, 'i').test(x));
    const kind = x => [...reg.trackTypes.values()].find(k => k.id !== 'foe' && x.toLowerCase().split(/[^a-z]+/).includes(k.name.toLowerCase()));
    if (m && rk(info) && kind(info)) { const tail = (m[3] || '').trim(), pr = /(\d+)\s*of\s*10/.exec(tail); n.tracks.push({ type: kind(info).id, name: m[1], rank: rk(info), ticks: pr ? Math.min(40, pr[1] * 4) : 0, status: tail && !pr ? tail.slice(0, 40) : '' }); return; }
    // Hand-typed: "Find her (epic) 3/10", "Find her, dangerous, 2 boxes", "Find her - epic - done".
    let rank, ticks = 0, status = '', type, x = t;
    x = x.replace(/[([,;:–—-]*\s*(?:progress\s*:?\s*)?(\d+)\s*(?:(?:\/|of|out of)\s*10\b(?:\s*(?:progress|boxes))?|(box(?:es)?|ticks?)\b)(?:\s*(?:of )?progress)?\s*[)\]]?/i, (q, a, u) => { ticks = Math.min(40, a * (/^tick/i.test(u || '') ? 1 : 4)); return ' '; });
    x = x.replace(/[([,;:–—-]\s*(?:rank\s*:?\s*)?(troublesome|dangerous|formidable|extreme|epic)\b(?:\s*(?:rank|vow|journey))?\s*[)\],;]?/i, (q, r) => { rank = r.toLowerCase(); type = kind(q); return ' '; });
    x = x.replace(/[([,;:–—-]\s*(fulfilled|completed?|done|finished|forsaken|abandoned|reached)\s*[)\]]?\s*$/i, (q, r) => { status = r.toLowerCase(); return ''; });
    x = x.replace(/\s+/g, ' ').replace(/[\s,;:–—-]+$/, '').trim(); if (x) n.tracks.push({ type: type ? type.id : dflt || 'vow', name: x, rank: rank || 'dangerous', ticks, status });
  };
  const list = (v, f) => v.split(/\s*[,;]\s*/).filter(Boolean).forEach(f);
  // Numbers such as "Edge 3" or "Health: 4". True when the line holds nothing else.
  const numbers = t => {
    const f = {}; let rest = t.replace(/\b([a-z]+)\b[\s:=|–—]*(-\s+)?([+−-]?\d+)(?:\s*\/\s*\d+)?/gi, (m, w, dash, v) => { w = w.toLowerCase(); if (w === 'hp') w = 'health'; if (!reg.stats.has(w) && !['health', 'spirit', 'supply', 'momentum'].includes(w)) return m; v = +v.replace('−', '-'); f[w] = w === 'momentum' ? v : Math.abs(v); return ' '; });
    rest = rest.replace(/\b(?:experience|xp)\b[\s:=]*(\d+)(?:\s*earned)?(?:\s*[,/(]?\s*(\d+)\s*spent\)?)?/i, (m, a, b) => { f.xp = +a; f.xpSpent = +(b || 0); return ' '; }).replace(/\b(\d+)\s*xp\b/i, (m, a) => { f.xp = +a; return ' '; }).replace(/\b(stats?|status|condition|meters?|tracks?|current(ly)?|now|and|max|points?|pts)\b/gi, ' ');
    if (!Object.keys(f).length || /[a-z0-9]/i.test(rest)) return false;
    for (const [k, v] of Object.entries(f)) if (reg.stats.has(k)) n.stats[k] = Math.max(0, Math.min(5, v)); else if (k.startsWith('xp')) n[k] = v; else n.meters[k] = v;
    return true;
  };
  const debs = v => list(v.replace(/\.$/, ''), x => { const d = [...reg.debilities.values()].find(d => [d.id, d.name.toLowerCase()].includes(x.toLowerCase())); if (d) n.debs[d.id] = true; });
  const vows = d => v => v.split(/\s*;\s*/).filter(Boolean).forEach(x => addTrack(x, d));
  const KEY = { pc: v => { n.char = v; }, companion: v => addAsset(v), companions: v => list(v, addAsset), vows: vows(), quests: vows(), journeys: vows('journey'), name: v => { n.char = v; }, character: v => { n.char = v; }, 'character name': v => { n.char = v; }, campaign: v => { n.name = v; }, concept: v => { n.concept = v; }, asset: v => list(v, addAsset), assets: v => list(v, addAsset), vow: v => addTrack(v), 'iron vow': v => addTrack(v), 'background vow': v => addTrack(v), quest: v => addTrack(v), journey: v => addTrack(v, 'journey'), bond: v => list(v, b => n.bonds.push(b)), bonds: v => list(v, b => n.bonds.push(b)), debilities: debs, debility: debs, xp: v => { n.xp = parseInt(v, 10) || 0; } };
  // An AI reply often wraps the notes in a code block; read what's inside it.
  const fence = /```\w*\n([\s\S]*?)\n```/.exec(src), lines = (fence && fence[1].length > src.length * 0.6 ? fence[1] : src).split('\n');
  const top = lines[0].trim(); if (top.length < 60 && !/^#|[.!?:]$/.test(top) && /\b(campaign|ironsworn|chronicles?|saga|playthrough)\b/i.test(top)) { n.name = plain(top); lines[0] = ''; seenTitle = true; }
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i], t = raw.trim(); if (!t) { para = null; continue; }
    let h = /^(#{1,6})\s+(.*?)\s*#*$/.exec(t), depth = h && h[1].length;
    const bare = plain(h ? h[2] : t).replace(/:$/, '');
    if (!h && sect !== 'story' && t.length < 40 && !/^[-*•>]/.test(t) && SECT.some(([, re]) => re.test(bare.toLowerCase()))) { h = [t, '', t]; depth = lvl || 2; }
    if (!h && /^(session|chapter)\s+\d+\b.{0,60}$/i.test(bare)) { h = [t, '', t]; depth = 3; }
    if (h) {
      para = null; asset = null;
      if (depth === 1 && !seenTitle && !n.log.length) { n.name = bare; seenTitle = true; sect = 'title'; lvl = 1; continue; }
      const k = SECT.find(([, re]) => re.test(bare.toLowerCase()));
      if (k && !(sect === 'story' && depth > lvl) && !(sect === 'notes' && depth > lvl)) { if (!(k[0] === 'notes' && sect !== 'notes' && depth > 2 && bare.toLowerCase() === 'notes')) { sub = null; } else { sect = 'charnotes'; lvl = depth; continue; } sect = k[0]; lvl = depth; continue; }
      if (sect === 'truths' && depth > lvl) { const tr = [...reg.truths.values()].find(x => x.name.toLowerCase() === bare.toLowerCase()); if (tr) { sub = tr.id; continue; } }
      if (sect === 'notes' && depth > lvl) { n.notes.push(sub = { title: bare, text: '' }); continue; }
      const d = /^(.*?)\s{2,}(\S.*\d{4}.*|\d.*)$/.exec(plain(h[2])), ts = d && Date.parse(d[2]); say('session', ts ? d[1] : plain(h[2]), ts || undefined); if (sect !== 'story') { sect = 'story'; lvl = depth - 1; } continue;
    }
    const li = /^[-*•+]\s+(.*)$/.exec(t), body = plain(li ? li[1] : t);
    if (/^(\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?|\d{4}-\d\d-\d\d|day \d+)\b/i.test(body)) para = null; // dated lines are separate entries
    if (/^>\s?/.test(t)) { say('note', plain(t.replace(/^>\s?/, ''))); para = null; continue; }
    if (sect !== 'story') {
      if (sect === 'assets') {
        const deep = /^\s+/.test(raw), def = asset && reg.assets.get(asset.id), j = def ? def.abilities.findIndex(b => b.name && body.toLowerCase().startsWith(b.name.toLowerCase()) || body.startsWith(b.text.slice(0, 30).replace(/\n/g, ' '))) : -1;
        if (deep && j >= 0) { if (!asset.read) { asset.on = asset.on.map(() => false); asset.read = true; } asset.on[j] = true; continue; }
        const a = addAsset(body) || addAsset(body.split(/\s*[:,–]\s+|\s-\s/)[0]); if (a) { asset = a; continue; }
      }
      if (sect === 'tracks') { addTrack(body); continue; }
      if (sect === 'bonds') { n.bonds.push(body); continue; }
      if (sect === 'charnotes') { n.charNotes += (n.charNotes ? '\n' : '') + body; continue; }
      if (sect === 'truths' && sub) { const tr = reg.truths.get(sub), o = tr.options.findIndex(o => o.text.replace(/\s+/g, ' ') === body.replace(/\s+/g, ' ')), was = n.truths[sub]; n.truths[sub] = o >= 0 ? { i: o, text: tr.options[o].text } : { i: -1, text: (was ? was.text + '\n' : '') + body }; continue; }
      if (sect === 'notes') { if (!sub) n.notes.push(sub = { title: 'Notes', text: '' }); sub.text += (sub.text ? '\n' : '') + (li ? '• ' : '') + body; continue; }
      if (body.length < 220 && body.split(/\.\s+|;/).every(numbers)) continue;
      const kv = /^([a-z ]{2,16})\s*:\s*(.+)$/i.exec(body); if (kv && KEY[kv[1].toLowerCase()]) { KEY[kv[1].toLowerCase()](kv[2].trim()); continue; }
      if (sect === 'title' && !n.char && body.length < 50 && !/[.!?]$/.test(body)) { n.char = body.replace(/ \([^)]*\)$/, ''); continue; }
      if (sect === 'sheet') { n.concept += (n.concept ? '\n' : '') + body; continue; }
    }
    const last = n.log.at(-1);
    if (para && last && last.kind === 'story') last.text += (lines[i - 1].trim().length >= 55 && !li ? ' ' : '\n') + (li ? '• ' : '') + body; else say('story', (li ? '• ' : '') + body);
    para = true;
  }
  n.assets.forEach(a => { delete a.read; });
  n.hints = IS.hints(reg, n);
  return { draft: n };
};
})(typeof globalThis !== 'undefined' ? globalThis : self);
