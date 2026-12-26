// Campaign -> document model -> Markdown, ODT or PDF. All built on the device.
(function (root) {
const IS = root.IS = root.IS || {};
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const R = (t, b, i) => ({ t: String(t), b, i });
const date = ts => new Date(ts).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
IS.outcomeName = o => ({ strong: 'Strong hit', weak: 'Weak hit', miss: 'Miss' })[o];
IS.rollLine = e => {
  if (!e.outcome) return '';
  const a = e.progress != null ? `progress ${e.progress}` : `${e.cancelled ? `action die ${e.die} cancelled` : e.die} + ${e.stat} ${e.statValue}${e.adds.filter(x => x.n).map(x => ` + ${x.n} (${x.label})`).join('')} = ${e.score}`;
  return `${a} vs ${e.ch[0]} and ${e.ch[1]}${e.burned ? `, burned ${e.burned} momentum` : ''}`;
};
IS.resultText = x => x.text + (x.sub ? ` (${x.sub.text})` : '');
// opts: {mechanics, sheet, world}
IS.document = (reg, s, opts) => {
  const d = [], c = s.char, p = (k, ...runs) => d.push({ k, runs: runs.map(x => typeof x === 'string' ? R(x) : x) });
  const paras = (k, text) => String(text).split(/\n+/).filter(x => x.trim()).forEach(x => p(k, x.trim()));
  p('title', s.name); if (c.name) p('sub', c.name + (c.status ? ` (${c.status})` : ''));
  if (opts.sheet) {
    p('h2', 'Character'); if (c.concept) paras('p', c.concept);
    p('p', [...reg.stats.values()].map(x => `${x.name} ${c.stats[x.id]}`).join(', ') + '.');
    p('p', `Health ${c.health}, spirit ${c.spirit}, supply ${c.supply}, momentum ${IS.sign(c.momentum)}. Experience ${c.xp} earned, ${c.xpSpent} spent.`);
    const db = Object.keys(c.debs).filter(x => c.debs[x]); if (db.length) p('p', 'Debilities: ' + db.join(', ') + '.');
    if (c.assets.length) { p('h3', 'Assets'); for (const a of c.assets) { const q = reg.assets.get(a.asset); if (!q) continue; p('li', R(IS.assetName(reg, a), true)); q.abilities.forEach((b, i) => a.on[i] && p('li2', (b.name ? b.name + ': ' : '') + b.text.replace(/\n/g, ' '))); } }
    if (c.notes) { p('h3', 'Notes'); paras('p', c.notes); }
    const vows = s.tracks.filter(t => t.type !== 'foe'); if (vows.length) { p('h3', 'Vows and journeys'); for (const t of vows) p('li', R(t.name, true), ` (${(reg.trackTypes.get(t.type) || { name: t.type }).name.toLowerCase()}, ${t.rank}): ${t.status || `${IS.boxes(t)} of 10 progress`}`); }
    if (s.bonds.list.length) { p('h3', 'Bonds'); for (const b of s.bonds.list) p('li', b.name + (b.note ? `: ${b.note}` : '')); }
  }
  if (opts.world) {
    const ts = [...reg.truths.values()].filter(t => s.truths[t.id]); if (ts.length) { p('h2', 'The world'); for (const t of ts) { p('h3', t.name); paras('p', s.truths[t.id].text); } }
    const mp = IS.mapOf(s); if (mp.at || mp.marks.length) { const where = q => (IS.regionAt(reg, q.x, q.y) || { name: 'Open sea' }).name, here = IS.markAt(s); p('h2', 'The map'); if (mp.at) p('p', `Now ${here ? `at ${here.name}, ` : 'in '}${where(mp.at)}.`); for (const k of mp.marks) p('li', R(k.name, true), ` (${IS.MARKS.find(z => z[0] === k.kind)?.[1].toLowerCase() || 'landmark'}, ${where(k)})${k.note ? ': ' + k.note.replace(/\s*\n\s*/g, ' ') : ''}`); }
    if (s.notes.length) { p('h2', 'People, places and notes'); for (const n of s.notes) { p('h3', n.title || 'Note'); paras('p', n.text || ''); } }
  }
  p('h2', 'The story');
  for (const e of s.log) {
    if (e.kind === 'session') p('h3', e.text || 'New session', R(`  ${date(e.ts)}`, false, true));
    else if (e.kind === 'story') paras('p', e.text);
    else if (e.kind === 'note') { if (opts.mechanics) paras('mech', e.text); }
    else if (e.kind === 'move') {
      if (e.text) paras('p', e.text);
      if (opts.mechanics) p('mech', R(e.name + (e.on ? `: ${e.on}` : ''), true), e.outcome ? ` ${IS.outcomeName(e.outcome)}${e.match ? ' with a match' : ''} (${IS.rollLine(e)})` : '', e.chosen.length || e.changes.length ? `. ${cap([...e.chosen, ...e.changes].join('; '))}` : '');
    } else if (e.kind === 'oracle') { if (e.text) paras('p', e.text); if (opts.mechanics) p('mech', R(e.name, true), ': ' + e.results.map(x => `${IS.resultText(x)} [${x.roll}]`).join(' / ')); }
    else if (e.kind === 'ask') { if (opts.mechanics) p('mech', R(e.text || 'Ask the Oracle', true), ` ${e.yes ? 'Yes' : 'No'}${e.extreme ? ', extreme' : ''} (${e.odds.toLowerCase()}, rolled ${e.roll})`); }
  }
  return d;
};

/* ---------- Markdown ---------- */
const mdEsc = t => t.replace(/([\\`*_[\]<>])/g, '\\$1');
IS.toMarkdown = d => {
  const run = r => { const t = mdEsc(r.t), m = /^(\s*)([\s\S]*?)(\s*)$/.exec(t); const w = r.b ? '**' : r.i ? '*' : ''; return m[2] ? m[1] + w + m[2] + w + m[3] : t; };
  const pre = { title: '# ', sub: '', h2: '## ', h3: '### ', p: '', li: '- ', li2: '  - ', mech: '> ' };
  let out = '', prev = '';
  for (const x of d) { let t = x.runs.map(run).join(''); if (!pre[x.k]) t = t.replace(/^(\s*)([#+-]|\d+[.)])(?=\s)/, (m, a, b) => a + (/\d/.test(b) ? b.slice(0, -1) + '\\' + b.slice(-1) : '\\' + b)); const list = /^li/.test(x.k) && /^li/.test(prev); out += (out ? (list ? '\n' : '\n\n') : '') + pre[x.k] + t; prev = x.k; }
  return out + '\n';
};

/* ---------- ZIP (stored) and ODT ---------- */
const enc = new TextEncoder();
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = b => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0; };
IS.zip = files => {
  const parts = [], cd = []; let off = 0;
  const le = (n, k) => Array.from({ length: k }, (_, i) => n / 2 ** (8 * i) & 255);
  for (const [name, text] of files) {
    const n = enc.encode(name), b = enc.encode(text), h = [...le(20, 2), ...le(2048, 2), 0, 0, 0, 0, ...le(33, 2), ...le(crc(b), 4), ...le(b.length, 4), ...le(b.length, 4), ...le(n.length, 2), 0, 0];
    parts.push(new Uint8Array([80, 75, 3, 4, ...h]), n, b);
    cd.push(new Uint8Array([80, 75, 1, 2, 20, 0, ...h, ...Array(10).fill(0), ...le(off, 4)]), n); off += 30 + n.length + b.length;
  }
  const size = cd.reduce((a, x) => a + x.length, 0), k = files.length;
  const all = [...parts, ...cd, new Uint8Array([80, 75, 5, 6, 0, 0, 0, 0, ...le(k, 2), ...le(k, 2), ...le(size, 4), ...le(off, 4), 0, 0])];
  const out = new Uint8Array(all.reduce((a, x) => a + x.length, 0)); let i = 0; for (const x of all) { out.set(x, i); i += x.length; } return out;
};
const X = t => t.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
IS.toOdt = d => {
  const ns = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.2"';
  const span = r => { const t = X(r.t).replace(/ {2,}/g, m => ` <text:s text:c="${m.length - 1}"/>`); return r.b ? `<text:span text:style-name="B">${t}</text:span>` : r.i ? `<text:span text:style-name="I">${t}</text:span>` : t; };
  const el = x => { const t = x.runs.map(span).join(''), lv = { h2: 1, h3: 2 }[x.k]; return lv ? `<text:h text:style-name="Heading_20_${lv}" text:outline-level="${lv}">${t}</text:h>` : `<text:p text:style-name="${{ title: 'Title', sub: 'Subtitle', p: 'Text_20_body', li: 'Item', li2: 'Subitem', mech: 'Mechanics' }[x.k]}">${/^li/.test(x.k) ? '•  ' : ''}${t}</text:p>`; };
  const ps = (n, dn, par, txt, parent = 'Standard') => `<style:style style:name="${n}" style:display-name="${dn}" style:family="paragraph" style:parent-style-name="${parent}"><style:paragraph-properties ${par}/><style:text-properties ${txt}/></style:style>`;
  const f = 'fo:font-family="Georgia, \'Times New Roman\', serif"';
  const styles = `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${ns}><office:styles><style:style style:name="Standard" style:family="paragraph"><style:text-properties ${f} fo:font-size="11.5pt"/></style:style>` +
    ps('Title', 'Title', 'fo:margin-top="0cm" fo:margin-bottom="0.2cm"', `${f} fo:font-size="26pt" fo:font-weight="bold"`) + ps('Subtitle', 'Subtitle', 'fo:margin-bottom="0.8cm"', `${f} fo:font-size="14pt" fo:font-style="italic"`) +
    ps('Heading_20_1', 'Heading 1', 'fo:margin-top="0.9cm" fo:margin-bottom="0.25cm" fo:keep-with-next="always"', `${f} fo:font-size="18pt" fo:font-weight="bold"`) + ps('Heading_20_2', 'Heading 2', 'fo:margin-top="0.6cm" fo:margin-bottom="0.15cm" fo:keep-with-next="always"', `${f} fo:font-size="13.5pt" fo:font-weight="bold"`) +
    ps('Text_20_body', 'Text body', 'fo:margin-bottom="0.25cm" fo:line-height="140%"', `fo:font-size="11.5pt"`) + ps('Item', 'Item', 'fo:margin-left="0.5cm" fo:margin-bottom="0.1cm"', `fo:font-size="11.5pt"`) + ps('Subitem', 'Subitem', 'fo:margin-left="1.1cm" fo:margin-bottom="0.1cm"', `fo:font-size="10.5pt"`) + ps('Mechanics', 'Mechanics', 'fo:margin-left="0.6cm" fo:margin-bottom="0.25cm" fo:border-left="1.5pt solid #7a8a94" fo:padding-left="0.25cm"', `fo:font-size="9.5pt" fo:color="#46545c"`) +
    `</office:styles><office:automatic-styles><style:page-layout style:name="pm"><style:page-layout-properties fo:margin="2.3cm"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm"/></office:master-styles></office:document-styles>`;
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${ns}><office:automatic-styles><style:style style:name="B" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style><style:style style:name="I" style:family="text"><style:text-properties fo:font-style="italic"/></style:style></office:automatic-styles><office:body><office:text>${d.map(el).join('')}</office:text></office:body></office:document-content>`;
  const mime = 'application/vnd.oasis.opendocument.text', M = (p, t) => `<manifest:file-entry manifest:full-path="${p}" manifest:media-type="${t}"/>`;
  return IS.zip([['mimetype', mime], ['META-INF/manifest.xml', `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">${M('/', mime)}${M('content.xml', 'text/xml')}${M('styles.xml', 'text/xml')}${M('meta.xml', 'text/xml')}</manifest:manifest>`], ['content.xml', content], ['styles.xml', styles],
    ['meta.xml', `<?xml version="1.0" encoding="UTF-8"?><office:document-meta ${ns}><office:meta><dc:title>${X(d[0].runs[0].t)}</dc:title></office:meta></office:document-meta>`]]);
};

/* ---------- PDF ---------- */
const HI = { '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '†': 134, '‡': 135, 'ˆ': 136, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '˜': 152, '™': 153, 'š': 154, '›': 155, 'œ': 156, 'ž': 158, 'Ÿ': 159, '−': 150 };
const SUB = { 'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D', 'ı': 'i', '\u00a0': ' ', '\t': ' ' };
const bytes = t => { const o = []; for (const c of t.normalize('NFC')) { const n = c.codePointAt(0); if (n >= 32 && n < 127 || n >= 161 && n <= 255) o.push(n); else if (HI[c]) o.push(HI[c]); else if (SUB[c]) o.push(SUB[c].charCodeAt(0)); else { const b = c.normalize('NFD').codePointAt(0); if (b >= 32 && b < 127) o.push(b); else if (!/\p{M}|\p{Cf}|\p{Cc}/u.test(c)) o.push(63); } } return o; };
IS.toPdf = d => {
  const W = root.IS_PDF_WIDTHS, PW = 595, PH = 842, MX = 68, TOP = 774, BOT = 66;
  const st = { title: [26, 31, 0, 0, 'b'], sub: [14, 20, 2, 0, 'i'], h2: [18, 23, 24, 0, 'b'], h3: [13.5, 18, 14, 0, 'b'], p: [11.5, 16.4, 7, 0, 'r'], li: [11.5, 15.5, 4, 14, 'r'], li2: [10.5, 14, 2, 30, 'r'], mech: [9.5, 12.8, 6, 14, 'r'] };
  const pages = []; let ops, y; const page = () => { ops = []; pages.push(ops); y = TOP; }; page();
  const esc = b => b.map(n => n === 40 || n === 41 || n === 92 ? '\\' + String.fromCharCode(n) : n > 126 ? '\\' + n.toString(8) : String.fromCharCode(n)).join('');
  for (const x of d) {
    const [fs, lh, gap, ind, base] = st[x.k], max = PW - 2 * MX - ind, lines = []; let line = [], w = 0;
    const wid = (b, f) => b.reduce((a, n) => a + W[f][n], 0) * fs / 1000;
    const push = (b, f) => { const l = line[line.length - 1]; if (l && l.f === f) l.b.push(...b); else line.push({ f, b: [...b] }); w += wid(b, f); };
    for (const r of x.runs) for (let word of r.t.split(/( +)/)) {
      if (!word) continue; const f = r.b ? 'b' : r.i ? 'i' : base; let b = bytes(word);
      if (/^ +$/.test(word)) { if (line.length) push(b, f); continue; }
      if (w + wid(b, f) > max && line.length) { lines.push(line); line = []; w = 0; }
      while (wid(b, f) > max) { let n = 1; while (wid(b.slice(0, n + 1), f) <= max) n++; push(b.slice(0, n), f); lines.push(line); line = []; w = 0; b = b.slice(n); }
      push(b, f);
    }
    if (line.length) lines.push(line);
    if (y < TOP) y -= gap;
    if (/^h/.test(x.k) && y - lh * lines.length - 34 < BOT) page();
    lines.forEach((l, i) => {
      if (y - lh < BOT) page();
      y -= lh; const X0 = MX + ind;
      if (x.k === 'mech') ops.push(`0.48 0.54 0.58 RG 1.2 w ${MX + 5} ${(y - 3).toFixed(1)} m ${MX + 5} ${(y - 3 + lh).toFixed(1)} l S 0.27 0.33 0.36 rg`); else ops.push('0.1 g');
      if (/^li/.test(x.k) && !i) ops.push(`BT /r ${fs} Tf ${X0 - 10} ${y.toFixed(1)} Td (\\225) Tj ET`);
      ops.push(`BT ${X0} ${y.toFixed(1)} Td ${l.map(s => `/${s.f} ${fs} Tf (${esc(s.b)}) Tj`).join(' ')} ET`);
    });
  }
  pages.forEach((o, i) => { const t = String(i + 1); o.push(`0.4 g BT /r 9 Tf ${PW / 2 - t.length * 2.2} 38 Td (${t}) Tj ET`); });
  const obj = []; const add = s => obj.push(s);
  add('<</Type/Catalog/Pages 2 0 R>>'); add(`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${7 + i * 2} 0 R`).join(' ')}]>>`);
  for (const f of ['Times-Roman', 'Times-Bold', 'Times-Italic']) add(`<</Type/Font/Subtype/Type1/BaseFont/${f}/Encoding/WinAnsiEncoding>>`);
  add(`<</Title(${esc(bytes(d[0].runs[0].t))})/Producer(Ironsworn companion)>>`);
  pages.forEach((o, i) => { const s = o.join('\n'); add(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PW} ${PH}]/Resources<</Font<</r 3 0 R/b 4 0 R/i 5 0 R>>>>/Contents ${8 + i * 2} 0 R>>`); add(`<</Length ${s.length}>>\nstream\n${s}\nendstream`); });
  let out = '%PDF-1.4\n'; const at = []; obj.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; }); const x = out.length;
  out += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${at.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${obj.length + 1}/Root 1 0 R/Info 6 0 R>>\nstartxref\n${x}\n%%EOF`;
  return Uint8Array.from(out, c => c.charCodeAt(0));
};
})(typeof globalThis !== 'undefined' ? globalThis : self);
