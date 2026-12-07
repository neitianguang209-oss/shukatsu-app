// 就活アプリ:電波がないときでも開けるように、画面の部品を控えておく。
// いつもネットを先に見て(新しい版がすぐ出る)、つながらないときだけ控えを出す。データ(Supabase)は控えない。
const CACHE = "shukatsu-shell-v1";
self.addEventListener("install", ev => { self.skipWaiting(); });
self.addEventListener("activate", ev => {
  ev.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", ev => {
  const req = ev.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const own = url.origin === self.location.origin;
  const lib = url.hostname === "cdn.jsdelivr.net";
  if (!own && !lib) return;            // Supabase などのデータは控えない
  ev.respondWith(
    fetch(req).then(res => {
      if (res && (res.ok || res.type === "opaque")) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: own }).then(r => r || (req.mode === "navigate" ? caches.match("./index.html", { ignoreSearch: true }).then(x => x || caches.match("./")) : undefined)))
  );
});
