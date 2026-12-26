// node tools/build.mjs  ->  dist/ (host this folder) and dist/ironsworn-single-file.html
import fs from 'node:fs'; import crypto from 'node:crypto';
const R = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8'), out = new URL('../dist/', import.meta.url);
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
const js = ['engine', 'parser', 'pdf-widths', 'export', 'import', 'store', 'app'].map(f => R(`src/${f}.js`)).join('\n;\n').replace(/^/, () => `globalThis.IS_ICONS={map:${JSON.stringify(JSON.parse(R('src/art/icons.json')).map)},names:new Set(${JSON.stringify(Object.keys(JSON.parse(R('src/art/icons.json')).paths))})};\n`).replace(/<\/script/gi, '<\\/script');
const pack = JSON.stringify(JSON.parse(R('packs/ironsworn.json'))).replace(/</g, '\\u003c');
const art = JSON.parse(R('src/art/icons.json')), B = p => fs.readFileSync(new URL('../src/art/' + p, import.meta.url));
const EXT = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2C60-2C7F,U+A720-A7FF', LAT = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const fonts = '/* IM Fell English SC, Alegreya, Alegreya Sans: SIL OFL 1.1, see licenses.txt or https://openfontlicense.org */' + [['Fell', 400, 'normal', 'im-fell-english-sc-latin-400-normal'], ['Alegreya', 400, 'normal', 'alegreya-latin-400-normal'], ['Alegreya', 400, 'italic', 'alegreya-latin-400-italic'], ['Alegreya', 400, 'normal', 'alegreya-latin-ext-400-normal'], ['Alegreya Sans', 500, 'normal', 'alegreya-sans-latin-500-normal'], ['Alegreya Sans', 700, 'normal', 'alegreya-sans-latin-700-normal'], ['Alegreya Sans', 500, 'normal', 'alegreya-sans-latin-ext-500-normal']].map(([f, w, st, n]) => `@font-face{font-family:"${f}";font-weight:${w};font-style:${st};src:url(data:font/woff2;base64,${B(n + '.woff2').toString('base64')}) format("woff2");unicode-range:${n.includes('-ext-') ? EXT : f === 'Fell' ? 'U+0020-002A,U+002C-002F,U+003A-00FF,U+0131,U+0152-0153,U+2000-206F' : LAT}}`).join('');
const MAP = B('map.webp');
const page = (pwa, map) => R('src/index.html').replace('<!--PWA-->', () => pwa).replace('/*CSS*/', () => fonts + R('src/style.css') + R('src/theme.css') + `.mapimg{background-image:url(${map})}`).replace('<!--ICONS-->', () => Object.entries(art.paths).map(([n, d]) => `<symbol id="g-${n}" viewBox="0 0 512 512"><path d="${d}"/></symbol>`).join('')).replace('<!--SCENE-->', () => R('src/art/scene.svg')).replace('/*PACK*/', () => pack).replace('/*JS*/', () => js);
const html = page('<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon-192.png"><link rel="apple-touch-icon" href="icon-192.png">', 'map.webp');
const w = (n, d) => fs.writeFileSync(new URL(n, out), d);
w('index.html', html); w('ironsworn-single-file.html', page('', 'data:image/webp;base64,' + MAP.toString('base64')));
for (const n of [192, 512]) w(`icon-${n}.png`, B(`icon-${n}.png`)); // drawn from src/art/icon.svg
w('map.webp', MAP); w('licenses.txt', B('LICENSES.txt'));
w('manifest.webmanifest', JSON.stringify({ name: 'Ironsworn Journal', short_name: 'Ironsworn', start_url: './', scope: './', display: 'standalone', background_color: '#121416', theme_color: '#121416', icons: [192, 512].flatMap(n => ['any', 'maskable'].map(purpose => ({ src: `icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose }))) }));
const v = crypto.createHash('sha256').update(html).update(MAP).digest('hex').slice(0, 12);
w('sw.js', `const C='ironsworn-${v}',F=['./','./manifest.webmanifest','./icon-192.png','./icon-512.png','./map.webp'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('ironsworn-')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;e.respondWith(caches.open(C).then(async c=>{const hit=await c.match(e.request.mode==='navigate'?'./':e.request,{ignoreSearch:true});return hit||fetch(e.request);}));});
`);
console.log('Built dist/', v, Math.round(html.length / 1024) + ' KB');
// In the GitHub repo the hosted app sits at the root, one level above this folder.
const root = new URL('../../', import.meta.url);
if (fs.existsSync(new URL('.nojekyll', root))) {
  for (const f of ['index.html', 'sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'map.webp', 'licenses.txt']) fs.copyFileSync(new URL(f, out), new URL(f, root));
  console.log('Copied the app to the repo root');
}
