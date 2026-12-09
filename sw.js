self.addEventListener("install", e => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("push", event => {
  let data = {};
  try { data = event.data.json(); } catch { data = {title:"¡Vale canjeado! ❤️", body:event.data?.text() || "Tucu ha canjeado un vale."}; }
  event.waitUntil(self.registration.showNotification(data.title || "¡Vale canjeado! ❤️", {
    body: data.body || "Tucu ha canjeado un vale.",
    icon: "/heart.svg",
    badge: "/heart.svg",
    data: {url:"/"}
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil(clients.matchAll({type:"window", includeUncontrolled:true}).then(list => {
    for (const client of list) if ("focus" in client) return client.focus();
    return clients.openWindow("/");
  }));
});