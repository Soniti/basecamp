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

var WIN = {
  tag: "base-camp",
  fn: "https://jwdavmskdqapqjqypvuk.supabase.co/functions/v1/",
  tpl: "/widgets/base-camp.json",
  store: "bc-widget",
  key: "/bc-widget/key",
  feed: "/bc-widget/feed",
  every: 900
};
var WIN_C = { shoot: "attention", team: "accent", studio: "accent", busy: "default", open: "good", pencil: "warning", none: "default" };
var WIN_NEED = ["lead", "project_roles", "pick_crew", "call_sheet", "task"];

function winStore() {
  return self.caches.open(WIN.store);
}

function winKey() {
  return winStore().then(function (c) {
    return c.match(WIN.key);
  }).then(function (r) {
    return r ? r.json() : null;
  }).then(function (j) {
    return j && typeof j.k === "string" && /^bc_[0-9a-f]{48}$/.test(j.k) ? j.k : "";
  }).catch(function () {
    return "";
  });
}

function winForget() {
  return winStore().then(function (c) {
    return Promise.all([c.delete(WIN.key), c.delete(WIN.feed)]);
  }).catch(function () {});
}

function winKeep(g) {
  return winStore().then(function (c) {
    return c.put(WIN.feed, new Response(JSON.stringify(g), { headers: { "Content-Type": "application/json" } }));
  }).catch(function () {});
}

function winLast() {
  return winStore().then(function (c) {
    return c.match(WIN.feed);
  }).then(function (r) {
    return r ? r.json() : null;
  }).catch(function () {
    return null;
  });
}

function winClip(s, n) {
  var t = String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1).replace(/\s+$/, "") + "…" : t;
}

function winLeftWords(min) {
  if (min == null) return "";
  if (min < 60) return min + "m left";
  var h = Math.floor(min / 60);
  return h < 48 ? h + "h " + (min % 60) + "m left" : Math.round(h / 24) + "d left";
}

function winPath(link) {
  var l = String(link || ""), i = l.indexOf("#"), s = i >= 0 ? l.slice(i + 1) : "home";
  return /^[A-Za-z0-9\/_.:-]{1,120}$/.test(s) ? s : "home";
}

function winRows(g, list, cap) {
  var out = [], day = "";
  for (var i = 0; i < list.length && out.length < cap; i++) {
    var it = list[i], head = "";
    if (it.date !== day) {
      day = it.date;
      head = it.date === g.today ? "Today" : it.day_label || String(it.date_label || "").split(",").slice(0, 2).join(",");
    }
    var who = it.person != null ? String(it.person || "") : "";
    var what = it.person != null ? String(it.what || it.status_word || "") : String(it.title || "");
    var runs = [{ t: "● ", c: WIN_C[it.status || it.type] || "default", w: "default" }];
    if (who) runs.push({ t: winClip(who, 40), c: "default", w: "bolder" });
    if (what) runs.push({ t: (who ? " · " : "") + winClip(what, 70), c: "default", w: "default" });
    if (who && it.status_word && what !== it.status_word) runs.push({ t: " · " + it.status_word, c: "default", w: "lighter" });
    out.push({ head: head, time: String(it.time_label || it.hours || "All day"), runs: runs, go: "go:" + winPath(it.link) });
  }
  var rest = list.length - out.length;
  return { rows: out, more: rest > 0 ? "+" + rest + " more this week" : "" };
}

function winNeed(x, acts) {
  var roles = (x.open_roles || []).map(function (r) {
    return r.role;
  }).filter(Boolean);
  var sub = roles.length ? "Open: " + roles.slice(0, 3).join(", ") + (roles.length > 3 ? " +" + (roles.length - 3) : "") : [x.when_label, x.where].filter(Boolean).join(" · ");
  var list = acts ? (x.actions || []).filter(function (a) {
    return a && a.id && String(a.id).indexOf("open:") !== 0;
  }).slice(0, 2).map(function (a) {
    return { verb: "act:" + a.id, title: winClip(String(a.label || "").replace(/ \(.*\)$/, ""), 30) };
  }) : [];
  return { title: winClip(x.title, 90), sub: winClip(sub, 90), left: winLeftWords(x.minutes_left), lc: x.urgent ? "attention" : "warning", go: "go:" + winPath(x.link), acts: list, hasActs: list.length > 0 };
}

function winMsg(line1, line2, go) {
  return { mode: "msg", feed: false, msg: true, head: "BASE CAMP", msg1: line1, msg2: line2 || "", go: go || "go:home" };
}

function winData(g, said) {
  if (!g || !g.generated_at) return winMsg("Base Camp is out of reach for a moment", "It’ll check again shortly.", "go:home");
  var needs = (g.needs_you || []).filter(function (x) {
    return x && x.kind !== "lead_passed";
  });
  var n = needs.filter(function (x) {
    return WIN_NEED.indexOf(x.kind) >= 0;
  }).length;
  var up = (g.now || []).concat(g.next || []);
  var big = winRows(g, up, 8), mid = winRows(g, up, 2), small = winRows(g, up, 2);
  var team = [], members = (g.team_today || []).filter(function (m) {
    return m && m.name;
  });
  members.forEach(function (m, i) {
    team.push({ t: "● ", c: WIN_C[m.status] || "default", w: "default" });
    team.push({ t: m.name + (m.status && m.status !== "none" && m.status_label ? " " + m.status_label : "") + (i < members.length - 1 ? "   " : ""), c: "default", w: m.me ? "bolder" : "default" });
  });
  var me = (g.team_today || []).filter(function (m) {
    return m && m.me && m.status !== "none";
  })[0];
  var acts = (g.actions || []).filter(function (a) {
    return a && /^status\.set:(open|studio|busy)$/.test(a.id) && !a.current;
  }).map(function (a) {
    return { verb: "act:" + a.id, title: String(a.label || "").replace(/^Today: /, "") };
  });
  var top = needs[0] ? winNeed(needs[0], false) : null;
  var at = new Date(g.generated_at);
  return {
    mode: "feed",
    feed: true,
    msg: false,
    head: "BASE CAMP",
    badge: g.stale ? "Showing the last update" : n ? n + " for you" : "",
    said: said || "",
    hasSaid: !!said,
    needsL: needs.slice(0, 2).map(function (x) {
      return winNeed(x, true);
    }),
    needsM: needs.slice(0, 1).map(function (x) {
      return winNeed(x, false);
    }),
    hasNeeds: needs.length > 0,
    caught: needs.length === 0,
    top: top || { title: "", sub: "", left: "", lc: "warning", go: "go:home" },
    hasTop: !!top,
    agendaL: big.rows,
    moreL: big.more,
    agendaM: mid.rows,
    moreM: mid.more,
    agendaS: small.rows,
    hasAgenda: up.length > 0,
    noAgenda: up.length === 0,
    smallAgenda: !top && up.length > 0,
    smallCaught: !top && up.length === 0,
    team: team,
    hasTeam: members.length > 0,
    noTeam: members.length === 0,
    status: me ? "Today: " + me.status_label : "How’s today looking?",
    statusColor: me ? WIN_C[me.status] || "default" : "warning",
    statusActs: acts,
    hasStatusActs: acts.length > 0,
    updated: isNaN(at.getTime()) ? "" : "Updated " + at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
  };
}

function winWidget() {
  if (!self.widgets) return Promise.resolve(null);
  return self.widgets.getByTag(WIN.tag).then(function (w) {
    return w || null;
  }).catch(function () {
    return null;
  });
}

var WIN_TPL = "";
function winTemplate(w) {
  if (WIN_TPL) return Promise.resolve(WIN_TPL);
  var u = (w && w.definition && w.definition.msAcTemplate) || WIN.tpl;
  return self.fetch(u, { cache: "no-cache" }).then(function (r) {
    if (!r.ok) throw new Error("template");
    return r.text();
  }).then(function (t) {
    WIN_TPL = t;
    return t;
  });
}

function winPaint(w, data) {
  if (!w || !self.widgets) return Promise.resolve(false);
  return winTemplate(w).then(function (t) {
    return self.widgets.updateByTag(WIN.tag, { template: t, data: JSON.stringify(data) });
  }).then(function () {
    return true;
  }).catch(function () {
    return false;
  });
}

function winCall(name, key, body) {
  var o = { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + key }, cache: "no-store" };
  if (body) {
    o.headers["Content-Type"] = "application/json";
    o.body = JSON.stringify(body);
  }
  return self.fetch(WIN.fn + name, o).then(function (r) {
    return r.json().catch(function () {
      return null;
    }).then(function (j) {
      return { status: r.status, json: j };
    });
  });
}

function winLive(w) {
  return !!(w && w.instances && w.instances.length);
}

function winRefresh(said) {
  return winWidget().then(function (w) {
    if (!winLive(w)) return w;
    return winKey().then(function (key) {
      if (!key) return winPaint(w, winMsg("Connect this computer to Base Camp", "In Edge, open Base Camp, go to Team › Add to your phone and click Connect this computer.", "go:phone"));
      return winCall("base-camp-glance", key).then(function (res) {
        if (res.status === 401) return winForget().then(function () {
          return winPaint(w, winMsg("This computer isn’t connected to Base Camp right now", "Open Base Camp in Edge and connect it again under Team › Add to your phone.", "go:phone"));
        });
        if (res.status !== 200 || !res.json || !res.json.generated_at) throw new Error("feed");
        return winKeep(res.json).then(function () {
          return winPaint(w, winData(res.json, said));
        });
      }).catch(function () {
        return winLast().then(function (g) {
          return winPaint(w, g ? winData(Object.assign({}, g, { stale: true }), said) : winMsg("Base Camp is out of reach for a moment", "It’ll check again shortly.", "go:home"));
        });
      });
    }).then(function () {
      return w;
    });
  });
}

function winAct(id) {
  return winKey().then(function (key) {
    if (!key) return winRefresh();
    return winCall("base-camp-act", key, { action: id }).then(function (res) {
      if (res.status === 401) return winRefresh();
      var said = (res.json && res.json.said) || "That didn’t go through. Give it another try in a moment.";
      return winRefresh(said);
    }).catch(function () {
      return winRefresh("Base Camp is out of reach for a moment. Give it another try shortly.");
    });
  });
}

function winSync(w) {
  var ps = self.registration && self.registration.periodicSync;
  if (!ps || !w || !w.definition) return Promise.resolve();
  var every = (Number(w.definition.update) || WIN.every) * 1000;
  return ps.getTags().then(function (tags) {
    if (tags.indexOf(WIN.tag) < 0) return ps.register(WIN.tag, { minInterval: every });
  }).catch(function () {});
}

self.addEventListener("activate", function (event) {
  if (self.widgets) event.waitUntil(winRefresh().catch(function () {}));
});

self.addEventListener("widgetinstall", function (event) {
  event.waitUntil(winSync(event.widget).then(function () {
    return winRefresh();
  }).catch(function () {}));
});

self.addEventListener("widgetresume", function (event) {
  event.waitUntil(winRefresh().catch(function () {}));
});

self.addEventListener("widgetuninstall", function (event) {
  var w = event.widget, ps = self.registration && self.registration.periodicSync;
  if (!ps || !w || !w.instances || w.instances.length > 1) return;
  event.waitUntil(ps.unregister(WIN.tag).catch(function () {}));
});

self.addEventListener("periodicsync", function (event) {
  if (event.tag !== WIN.tag) return;
  event.waitUntil(winRefresh().catch(function () {}));
});

self.addEventListener("widgetclick", function (event) {
  var a = String(event.action || "");
  var job;
  if (a.indexOf("act:") === 0) job = winAct(a.slice(4));
  else if (a === "quick") job = openUrl(homeUrl("/?app=1#quick"));
  else if (a.indexOf("go:") === 0) job = openUrl(homeUrl("/?app=1#" + winPath("#" + a.slice(3))));
  else if (a === "refresh") job = winRefresh();
  else job = openUrl(homeUrl("/?app=1#home"));
  event.waitUntil(Promise.resolve(job).catch(function () {}));
});

self.addEventListener("message", function (event) {
  var d = event.data || {};
  if (d.bc !== "widget") return;
  var src = event.source;
  var job = winRefresh().then(function (w) {
    if (src && src.postMessage) src.postMessage({ bc: "widget-state", api: !!self.widgets, shown: winLive(w) });
  }).catch(function () {});
  if (event.waitUntil) event.waitUntil(job);
});
