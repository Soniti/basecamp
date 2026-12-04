self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(self.clients.claim());
});

var VIEWING = {};
var APPLE = /AppleWebKit/.test(self.navigator.userAgent || "") && !/Chrome\/|Chromium|Android/.test(self.navigator.userAgent || "");

self.addEventListener("message", function (event) {
  var d = event.data || {};
  if (d.bc !== "view" || !event.source || !event.source.id) return;
  VIEWING[event.source.id] = typeof d.ch === "string" ? d.ch : "";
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

function readingNow(thread) {
  if (!thread || APPLE) return Promise.resolve(false);
  return self.clients.matchAll({ type: "window", includeUncontrolled: false }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.focused && c.visibilityState === "visible" && VIEWING[c.id] === thread) return true;
    }
    return false;
  }).catch(function () {
    return false;
  });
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
  event.waitUntil(readingNow(typeof bc.thread === "string" ? bc.thread : "").then(function (reading) {
    if (reading) return;
    return self.registration.showNotification(title, options);
  }));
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
