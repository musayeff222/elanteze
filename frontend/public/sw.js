// Do not cache listings, private pages, or API responses.
self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  if (
    event.request.method !== "GET" ||
    event.request.mode !== "navigate" ||
    new URL(event.request.url).origin !== self.location.origin
  )
    return;
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(
          '<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Bərdədə.az</title><body style="margin:15vh auto;padding:24px;font:18px system-ui;text-align:center;color:#00594d"><h1>Bərdədə.az</h1><p>İnternet bağlantısını yoxlayın.</p><a href="/">Yenidən cəhd et</a></body></html>',
          { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
        ),
    ),
  );
});

self.addEventListener("push", (event) => {
  event.waitUntil(
    self.registration.showNotification("Bərdədə.az", {
      body: "Yeni bildirişiniz var",
      icon: "/app-192.png",
      tag: "alver-inbox",
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/bildirisler"));
});
