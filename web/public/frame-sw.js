/* Service worker for the frame: keeps the page shell and photos available offline.
 * Photos are cached by storage path (ignoring the signed-URL token), so a fresh
 * signed URL for the same photo is served from cache instead of re-downloaded. */
var SHELL = "frame-shell-v1";
var MEDIA = "frame-media-v1";
var SHELL_URLS = ["/frame", "/frame/frame.css", "/frame/frame.js", "/frame/frame-extras.js", "/frame/drone-show.js", "/frame/manifest.webmanifest"];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(SHELL).then(function (c) { return c.addAll(SHELL_URLS); }).catch(function () {}).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== SHELL && k !== MEDIA; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function isShell(url) {
  return url.origin === self.location.origin && (url.pathname === "/frame" || url.pathname.indexOf("/frame/") === 0);
}
function isPhoto(url) {
  return url.pathname.indexOf("/storage/v1/object/sign/frame-media/photos/") !== -1;
}

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);

  if (isShell(url)) {
    // Network first so updates land quickly; the cached copy when offline, or when the Wi-Fi is so
    // slow that the network hasn't answered in 6 s (a hanging request would leave the screen blank).
    var fresh = fetch(req).then(function (res) {
      if (res.ok) { var copy = res.clone(); caches.open(SHELL).then(function (c) { c.put(url.pathname, copy); }); }
      return res;
    });
    var cached = function () { return caches.match(url.pathname, { cacheName: SHELL }); };
    event.respondWith(new Promise(function (resolve) {
      var done = false;
      function settle(res) { if (!done && res) { done = true; resolve(res); } }
      var timer = setTimeout(function () { cached().then(settle); }, 6000);
      fresh.then(function (res) { clearTimeout(timer); settle(res); }, function () {
        clearTimeout(timer);
        cached().then(function (hit) { settle(hit || Response.error()); });
      });
    }));
    return;
  }

  if (isPhoto(url)) {
    var key = url.origin + url.pathname;
    event.respondWith(
      caches.open(MEDIA).then(function (cache) {
        return cache.match(key).then(function (hit) {
          if (hit) return hit;
          return fetch(req).then(function (res) {
            // Only cache readable responses; opaque ones bloat the storage quota.
            if (res.ok && (res.type === "cors" || res.type === "basic")) cache.put(key, res.clone());
            return res;
          });
        });
      })
    );
  }
});

// The page tells us which photos are still on the frame; drop the rest.
self.addEventListener("message", function (event) {
  var data = event.data || {};
  if (data.type !== "keep" || !data.paths) return;
  caches.open(MEDIA).then(function (cache) {
    return cache.keys().then(function (reqs) {
      reqs.forEach(function (r) {
        var path = new URL(r.url).pathname;
        if (data.paths.indexOf(path) === -1) cache.delete(r);
      });
    });
  });
});
