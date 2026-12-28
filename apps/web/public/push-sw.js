/* Loaded by the app's service worker: shows reminders when the app is closed. */
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data.json(); } catch { /* shown without details */ }
  event.waitUntil(Promise.all([
    self.registration.showNotification(data.title || "BaadFaad", {
      body: data.body || "", tag: data.tag, icon: "/icon-192.png", badge: "/icon-192.png", data: { url: data.url || "/reminders" },
    }),
    // Open screens update their bell straight away.
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => windows.forEach((one) => one.postMessage({ type: "reminder" }))),
  ]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/reminders", self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin;
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window" });
    if (!open) return self.clients.openWindow(url);
    await open.focus();
    return open.navigate(url);
  })());
});
