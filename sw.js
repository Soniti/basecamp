self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(self.clients.claim());
});

function homeUrl(path) {
  var u;
  try {
    u = new URL(path || "/?app=1#home", self.location.origin);
  } catch (e) {
    u = new URL("/?app=1#home", self.location.origin);
  }
  if (u.origin !== self.location.origin) u = new URL("/?app=1#home", self.location.origin);
  return u.href;
}

self.addEventListener("push", function (event) {
  var data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { notification: { body: event.data ? event.data.text() : "" } };
  }
  var n = data.notification || {};
  var bc = data.bc || {};
  var title = n.title || "Base Camp";
  var url = homeUrl(n.navigate);
  var options = {
    body: n.body || "Something new for you in Base Camp.",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: n.tag || "bc-" + Date.now() + "-" + Math.random().toString(36).slice(2),
    renotify: true,
    requireInteraction: !!bc.urgent,
    silent: false,
    timestamp: Date.now(),
    lang: "en-US",
    data: { url: url }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

function openUrl(url) {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (new URL(c.url).origin === self.location.origin && "focus" in c) {
        c.postMessage({ bc: "open", url: url });
        return c.focus().catch(function () { return c; });
      }
    }
    return self.clients.openWindow(url);
  });
}

self.addEventListener("notificationclick", function (event) {
  var url = homeUrl(event.notification && event.notification.data && event.notification.data.url);
  event.notification.close();
  event.waitUntil(openUrl(url));
});
