// Service worker: keeps the app's own files so StepTask opens offline.
// Bump VERSION whenever any file below changes, or installed copies keep the old one.
// (The data lives in localStorage, never here.)
const VERSION = "steptask-web-1";
const FILES = [
  "./", "index.html", "manifest.webmanifest", "css/app.css", "fonts/StepTaskIcons.ttf",
  "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "icons/apple-touch-icon.png",
  "vendor/preact-htm.js",
  "js/main.js", "js/app.js",
  "js/core/dates.js", "js/core/history.js", "js/core/models.js", "js/core/notes.js",
  "js/core/progress.js", "js/core/service.js", "js/core/store.js",
  "js/ui/h.js", "js/ui/common.js", "js/ui/reorder.js", "js/ui/cards.js", "js/ui/quickadd.js",
  "js/ui/screens.js", "js/ui/markdown.js", "js/ui/editor.js", "js/ui/notes.js", "js/ui/history.js",
  "js/ui/settings.js", "js/ui/notice.js", "js/ui/effects.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("steptask-web-") && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// The app's files: from the cache first (offline, fast); anything else goes to the network.
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).catch(() =>
    req.mode === "navigate" ? caches.match("index.html") : Response.error())));
});

// "Reload" on the "new version ready" notice: take over now.
self.addEventListener("message", (e) => { if (e.data === "skipWaiting") self.skipWaiting(); });
