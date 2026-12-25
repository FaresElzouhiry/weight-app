importScripts("core.js");
const CACHE = "weight-__VERSION__";
const FILES = ["./", "style.css", "core.js", "app.js", "manifest.webmanifest", "icon-192.png", "badge.png"]
  .map((name) => new URL(name, self.location).href);

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const address = url.origin + url.pathname;
  if (e.request.method === "GET" && FILES.includes(address))
    e.respondWith(caches.match(address).then((hit) => hit || fetch(e.request)));
});

// The push carries no data. The text is chosen here, from what is stored on the phone.
self.addEventListener("push", (e) => e.waitUntil((async () => {
  const now = new Date();
  const st = await Core.update((s) => Core.ensureReviews(s, now));
  const n = Core.notice(st, now);
  await self.registration.showNotification(n.title, {
    body: n.body, tag: n.tag, renotify: true, lang: "ar", dir: "rtl", actions: n.actions,
    icon: "icon-192.png", badge: "badge.png", data: { day: n.day, stage: n.stage },
  });
})()));

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const { day, stage } = e.notification.data;
  e.waitUntil((async () => {
    if (e.action) return Core.update((s) => { s.done[day] = { a: e.action, stage }; });
    const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    return open ? open.focus() : self.clients.openWindow("./");
  })());
});
