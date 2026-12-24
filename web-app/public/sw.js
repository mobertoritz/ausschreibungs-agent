// Service Worker: App-Oberfläche zwischenspeichern, damit sie schnell startet.
// Daten (/api/) werden nie zwischengespeichert.
const CACHE = "auftragsmanager-v29";
const DATEIEN = ["/", "/index.html", "/app.js", "/aufgaben.js", "/geld.js", "/zeit.js", "/anfragen.js", "/heizlast.js", "/heizlast-plan.js", "/heizflaechen.js", "/projekte.js", "/hoai.js", "/datenschutz.js", "/claude-zugang.js", "/cad-zugang.js", "/preisrechner.js", "/freigaben.js", "/kalender.js", "/buero.js", "/pro.js", "/kontakte.js", "/crm.js", "/grundinfos.js", "/style.css", "/manifest.webmanifest", "/icon-192.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(DATEIEN))); self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))));
  self.clients.claim();
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.pathname.startsWith("/api/") || url.origin !== location.origin) return;
  // Netz zuerst (immer aktuelle Version), bei Funkloch aus dem Zwischenspeicher
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const k = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, k)); }
    return r;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match("/"))));
});
DATEIEN.push("/heute.js"); // eigene Zeile, damit sich gleichzeitige PRs hier nicht in die Quere kommen
