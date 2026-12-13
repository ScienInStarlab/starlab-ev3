// 오프라인 캐시 — 한 번 연 앱 파일을 기억해 두고, 인터넷이 없을 때 그것으로 엶.
// 화면(HTML)은 늘 먼저 새로 받아 보고(새 버전이 바로 보이게), 안 되면 기억해 둔 것.
// 이름에 해시가 붙은 파일(assets/)은 기억해 둔 것을 먼저 씀. Vary 는 보지 않음(모듈 스크립트는 Origin 머리를 붙여 와서 안 맞음).
const VER = new URL(self.location.href).searchParams.get('v') || '0';
const CACHE = 'starlab-ev3-' + VER;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('starlab-ev3-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// 화면이 이미 불러온 파일 목록을 보내 주면 미리 담아 둠(처음 방문 때는 서비스 워커보다 파일이 먼저 옴)
self.addEventListener('message', (e) => {
  const urls = (e.data && e.data.cache) || [];
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(urls.map((u) => c.add(u).catch(() => {})))));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const scope = new URL(self.registration.scope);
  if (!url.pathname.startsWith(scope.pathname)) return;
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((r) => {
          const copy = r.clone();
          caches.open(CACHE).then((c) => c.put(scope.href, copy));
          return r;
        })
        .catch(() => caches.match(scope.href, { ignoreVary: true }).then((r) => r || caches.match(req, { ignoreVary: true })).then((r) => r || Response.error())),
    );
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreVary: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((r) => {
          if (r.ok) {
            const copy = r.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return r;
        }),
    ),
  );
});
