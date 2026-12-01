// 오프라인 지원: 네트워크 우선, 실패하면 캐시.
// 앱 파일은 매번 서버에 "바뀌었나요?"를 물어봄(cache: 'no-cache') — GitHub Pages의 10분 캐시 때문에
// 홈 화면 앱이 예전 화면을 보여 주는 일을 막음. 3초 안에 답이 없으면 저장해 둔 화면을 먼저 보여 줌.
// data.json은 암호문이라 캐시에 두어도 비밀번호 없이는 읽을 수 없음.
const CACHE = 'pickle-v6';
const WAIT = 3000;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', 'index.html', 'app.js', 'app.css', 'data.json', 'briefing.json', 'manifest.webmanifest', 'icon.svg'])));
  self.skipWaiting();
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('pickle-v') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const net = fetch(u.href, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); return caches.open(CACHE).then(c => c.put(e.request, copy)).then(() => r); }
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith((async () => {
    const cached = caches.match(e.request, { ignoreSearch: true });
    const slow = new Promise(res => setTimeout(res, WAIT)).then(() => cached);
    const first = await Promise.race([net.catch(() => null), slow.then(c => c || net.catch(() => null))]);
    return first || (await cached) || (await net);
  })());
});
