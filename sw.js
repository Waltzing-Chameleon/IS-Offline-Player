const C='ironsworn-ff48c74acd84',F=['./','./manifest.webmanifest','./icon-192.png','./icon-512.png','./map.webp'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('ironsworn-')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;e.respondWith(caches.open(C).then(async c=>{const hit=await c.match(e.request.mode==='navigate'?'./':e.request,{ignoreSearch:true});return hit||fetch(e.request);}));});
