/* Service worker: menyimpan file game di HP supaya bisa dibuka tanpa internet */
const CACHE = "stickfist-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // data server (login, progres, mabar) tidak disimpan di cache
  if (url.hostname.includes("firebase") || url.hostname.includes("googleapis") || url.hostname.includes("ipapi")) return;

  // ambil dari cache dulu (cepat, bisa offline), sambil memperbarui cache dari internet
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req);
      const network = fetch(req)
        .then((res) => {
          if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone());
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
