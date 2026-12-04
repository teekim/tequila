// Tequila janken — offline service worker (build 20261204233509)
const V = "tq-20261204233509";
const CORE = ["./", "index.html", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png", "icon-64.png", "icon-32.png",
  "media/bark1.mp3", "media/bark2.mp3", "media/bark3.mp3", "media/bark4.mp3", "media/bark-double.mp3",
  "media/real-blanket.jpg", "media/real-vest.jpg", "media/real-santa.jpg", "media/real-sweater.jpg",
  "media/real-clip.mp4", "media/real-dance.mp4"];
const FONTS = "tq-fonts";

self.addEventListener("install", e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== FONTS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Safari asks for videos in byte ranges; answer them from the cached file.
async function ranged(req, res) {
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get("range") || "");
  if (!m) return res;
  const buf = await res.arrayBuffer(), size = buf.byteLength;
  const start = m[1] ? +m[1] : size - +m[2], end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  return new Response(buf.slice(start, end + 1), { status: 206, headers: {
    "Content-Type": res.headers.get("Content-Type") || "video/mp4",
    "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes" } });
}

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  if (url.pathname.endsWith("version.txt")) return; // always live (update check)

  // Google Fonts: keep whatever was loaded once, refresh in background
  if (url.hostname.endsWith("fonts.googleapis.com") || url.hostname.endsWith("fonts.gstatic.com")) {
    e.respondWith(caches.open(FONTS).then(async c => {
      const hit = await c.match(req);
      const net = fetch(req).then(r => { if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  if (url.origin !== location.origin) return;

  // Pages: network first (stay up to date), cached copy when offline
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); caches.open(V).then(c => c.put("index.html", cp)); return r; })
      .catch(() => caches.match("index.html", { ignoreSearch: true })));
    return;
  }

  // Everything else: cache first
  e.respondWith((async () => {
    const plain = new Request(url.origin + url.pathname);
    const hit = await caches.match(plain, { ignoreSearch: true });
    if (hit) return req.headers.has("range") ? ranged(req, hit) : hit;
    try {
      const r = await fetch(req);
      if (r.ok && r.status === 200) { const cp = r.clone(); caches.open(V).then(c => c.put(plain, cp)); }
      return r;
    } catch (err) { return new Response("", { status: 504 }); }
  })());
});
