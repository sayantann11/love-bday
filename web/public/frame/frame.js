/* Our Little Window: the frame page.
 * Plain ES2017 with no framework or build step, so it runs on old Android WebViews.
 * State comes from GET /api/frame/state every 10 s (Bearer device token).
 */
(function () {
  "use strict";

  var POLL_MS = 10000;
  var POLL_OFFLINE_MS = 15000;
  var IST_OFFSET_MS = 330 * 60000; // Asia/Kolkata, UTC+5:30, no DST
  // A "day" (the birthday countdown, the doors, the surprise) starts at 06:00 IST, when she gets home.
  // Keep in step with DAY_START_MS in web/lib/time.ts.
  var DAY_START_MS = 6 * 3600000;
  var HOLD_MS = 1000;
  var WAKE_MS = 60000;
  var DAY_BRIGHTNESS = 0.8;
  var NIGHT_BRIGHTNESS = 0.03;
  var NIGHT_MESSAGE_BRIGHTNESS = 0.25;
  var URL_REUSE_MS = 45 * 60000; // signed URLs live 60 min; reuse ours for 45
  var POLL_MAX_MS = 60000;        // back off to one try a minute while the server keeps failing
  var POLL_STUCK_MS = 30000;      // old WebViews without AbortController can leave a fetch hanging
  var OFFLINE_AFTER = 2;          // network failures in a row before the Wi-Fi banner shows
  var REFRESH_AFTER_MS = 20 * 3600000; // reload the page once a day (at 04:00) to shed memory
  var PAGE_LOADED = Date.now();

  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  function $(id) { return document.getElementById(id); }

  // ------------------------------------------------------------ storage ---
  function rawGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function rawSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* full or blocked */ } }
  // Test clock (dashboard → Birthday → "Test the whole birthday"): while it runs, everything the frame
  // remembers ("surprise played", "gift opened", "wishes seen"…) goes under its own prefix and is thrown
  // away afterwards, and nothing is sent back to the server, so the real birthday stays untouched.
  var TEST_ID = rawGet("frame.testClock") || "";
  var SHARED_KEYS = { "frame.token": 1, "frame.state": 1, "frame.outbox": 1, "frame.testClock": 1, "frame.lastEvent": 1, "frame.drone": 1 };
  function key(k) { return TEST_ID && !SHARED_KEYS[k] ? "test." + TEST_ID + "." + k : k; }
  var store = {
    get: function (k) { return rawGet(key(k)); },
    set: function (k, v) { rawSet(key(k), v); },
    json: function (k, fallback) { try { var v = store.get(k); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } }
  };
  function clearTestKeys() {
    try {
      var ls = window.localStorage, drop = [];
      for (var i = 0; i < ls.length; i++) { var k = ls.key(i); if (k && k.indexOf("test.") === 0) drop.push(k); }
      drop.forEach(function (k) { ls.removeItem(k); });
    } catch (e) { /* ignore */ }
  }
  // Starts or ends a test: remember it, forget the previous test's leftovers, and reload so every
  // remembered flag is read again from the right place. Returns true if the page is reloading.
  function switchTestClock(id) {
    if (id === TEST_ID) return false;
    clearTestKeys();
    rawSet("frame.testClock", id);
    if ((rawGet("frame.testClock") || "") !== id) return false; // storage blocked: don't loop
    window.location.reload();
    return true;
  }
  function renderTestBadge(t) {
    var b = $("testbadge");
    if (!t) { if (b) b.parentNode.removeChild(b); return; }
    if (!b) {
      b = document.createElement("div");
      b.id = "testbadge";
      b.style.cssText = "position:fixed;top:6px;left:50%;transform:translateX(-50%);z-index:9999;background:#b45309;color:#fff;" +
        "font:600 12px/1.6 system-ui,sans-serif;padding:2px 10px;border-radius:10px;opacity:.85;pointer-events:none";
      document.body.appendChild(b);
    }
    var x = ist(now());
    b.textContent = "TEST MODE · " + x.d + " " + MONTHS[x.m - 1].slice(0, 3) + " " + pad(x.h) + ":" + pad(x.min);
  }

  // ------------------------------------------------------------ health ---
  // A small report sent with every poll, so the dashboard can show how the frame is doing.
  var health = { errs: 0, err: null, errAt: null, fails: 0, quality: null };
  function noteError(msg) {
    health.errs++;
    health.err = String(msg || "error").slice(0, 180);
    health.errAt = new Date().toISOString();
  }
  window.addEventListener("error", function (e) {
    // Resource errors (a photo that failed to load) are handled where they happen.
    if (e && e.message) noteError(e.message + (e.filename ? " @" + String(e.filename).split("/").pop() + ":" + e.lineno : ""));
  });
  window.addEventListener("unhandledrejection", function (e) {
    var r = e && e.reason;
    noteError("promise: " + (r && r.message ? r.message : String(r)));
  });
  function healthHeader() {
    var h = {
      up: Math.round((Date.now() - PAGE_LOADED) / 60000),
      errs: health.errs, err: health.err, errAt: health.errAt, fails: health.fails,
      out: outbox.length, scr: window.innerWidth + "x" + window.innerHeight + "@" + (window.devicePixelRatio || 1),
      ph: rawPhotos().length, q: health.quality
    };
    try { return encodeURIComponent(JSON.stringify(h)); } catch (e) { return ""; }
  }

  // ------------------------------------------------------------ native ---
  function nativeBridge() { return window.FrameNative; }
  function appVersion() {
    try { var n = nativeBridge(); return n && n.getAppVersion ? String(n.getAppVersion()) : "web"; } catch (e) { return "web"; }
  }
  function setBrightness(level) {
    try { var n = nativeBridge(); if (n && n.setBrightness) { n.setBrightness(level); return true; } } catch (e) { /* ignore */ }
    return false;
  }
  function openWifiSettings() {
    try { var n = nativeBridge(); if (n && n.openWifiSettings) { n.openWifiSettings(); return true; } } catch (e) { /* ignore */ }
    return false;
  }

  // -------------------------------------------------------------- time ---
  var serverOffset = 0;
  function now() { return new Date(Date.now() + serverOffset); }
  function ist(d) {
    var x = new Date(d.getTime() + IST_OFFSET_MS);
    return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate(), h: x.getUTCHours(), min: x.getUTCMinutes(), dow: x.getUTCDay() };
  }
  // The calendar date as the frame counts days: before 06:00 it is still yesterday.
  function fday(d) { return ist(new Date(d.getTime() - DAY_START_MS)); }
  function dayNo(y, m, d) { return Math.round(Date.UTC(y, m - 1, d) / 86400000); }
  function pad(n) { return n < 10 ? "0" + n : String(n); }
  function parseDate(s) { var p = String(s).split("-"); return { y: +p[0], m: +p[1], d: +p[2] }; }
  function minutesOf(t) { var p = String(t || "0:0").split(":"); return (+p[0]) * 60 + (+p[1] || 0); }
  function inWindow(x, start, end) {
    if (start === end) return false;
    return start < end ? (x >= start && x < end) : (x >= start || x < end);
  }
  function nextBirthday(birthday, d) {
    var b = parseDate(birthday), t = fday(d), today = dayNo(t.y, t.m, t.d), year = t.y;
    if (dayNo(year, b.m, b.d) < today) year += 1;
    var days = dayNo(year, b.m, b.d) - today;
    return { days: days, turning: year - b.y, isToday: days === 0 };
  }
  function daysUntil(date, d) {
    var x = parseDate(date), t = fday(d);
    return dayNo(x.y, x.m, x.d) - dayNo(t.y, t.m, t.d);
  }
  function ordinal(n) {
    var s = ["th", "st", "nd", "rd"], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  function prettyDateTime(iso) {
    var t = ist(new Date(iso)), h12 = t.h % 12 || 12;
    return DAYS[t.dow] + ", " + t.d + " " + MONTHS[t.m - 1] + " · " + h12 + ":" + pad(t.min) + (t.h < 12 ? " am" : " pm");
  }
  function prettyMemoryDate(s) { var x = parseDate(s); return x.d + " " + MONTHS[x.m - 1] + " " + x.y; }

  // -------------------------------------------------------------- state ---
  var token = null;
  var state = store.json("frame.state", null);
  var openedLocal = store.json("frame.opened", {}); // id -> ISO, until the server confirms
  var outbox = store.json("frame.outbox", []);      // [{kind:'opened',id} | {kind:'ping',at}]
  var urlCache = {};                                // photo id -> {sha, url, at}
  var online = true;

  function settings() { return (state && state.settings) || null; }
  function feature(name) {
    var s = settings();
    return !s || !s.features || s.features[name] !== false;
  }
  function name() { var s = settings(); return (s && s.display_name) || "Ishu"; }

  function readToken() {
    var m = /(?:^|[#&])token=([^&]+)/.exec(window.location.hash);
    if (m) {
      store.set("frame.token", decodeURIComponent(m[1]));
      try { history.replaceState(null, "", window.location.pathname + window.location.search); } catch (e) { window.location.hash = ""; }
    }
    return store.get("frame.token");
  }

  // ---------------------------------------------------------------- api ---
  function api(path, opts) {
    opts = opts || {};
    var headers = { Authorization: "Bearer " + token, "X-App-Version": appVersion() };
    if (opts.health) headers["X-Frame-Health"] = healthHeader();
    if (opts.json) headers["Content-Type"] = "application/json";
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 15000);
    return fetch(path, {
      method: opts.method || "GET",
      headers: headers,
      body: opts.json ? JSON.stringify(opts.json) : undefined,
      cache: "no-store",
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      clearTimeout(timer);
      if (res.status === 401) { var err = new Error("unauthorized"); err.unauthorized = true; throw err; }
      return res;
    }, function (e) { clearTimeout(timer); throw e; });
  }

  function sendItem(item) {
    switch (item.kind) {
      case "opened": return api("/api/frame/messages/" + item.id + "/opened", { method: "POST" });
      case "react": return api("/api/frame/messages/" + item.id + "/react", { method: "POST", json: { emoji: item.emoji } });
      case "note_opened": return api("/api/frame/notes/" + item.id + "/opened", { method: "POST" });
      case "answer": return api("/api/frame/answer", { method: "POST", json: item.body });
      default: return api("/api/frame/ping", { method: "POST", json: { kind: "thinking_of_you", payload: { pressed_at: item.at } } });
    }
  }

  function saveOutbox() { store.set("frame.outbox", JSON.stringify(outbox.slice(-50))); }
  function enqueue(item) {
    // During a test nothing is reported back (opened, reactions, answers), except "thinking of you".
    if (TEST_ID && item.kind !== "ping") return;
    outbox.push(item); saveOutbox(); flushOutbox();
  }

  var flushing = false;
  function flushOutbox() {
    if (flushing || !outbox.length || !token) return Promise.resolve();
    flushing = true;
    var items = outbox.slice(), left = [];
    var chain = Promise.resolve();
    items.forEach(function (item) {
      chain = chain.then(function () {
        var p = sendItem(item);
        return p.then(function (res) { if (res.status >= 500) left.push(item); }, function () { left.push(item); });
      });
    });
    return chain.then(function () {
      // Keep anything enqueued while we were sending.
      outbox = left.concat(outbox.slice(items.length));
      saveOutbox();
      flushing = false;
    });
  }

  // --------------------------------------------------------------- poll ---
  var pollTimer = null, polling = false, pollStarted = 0, netFails = 0, serverFails = 0;
  function poll() {
    clearTimeout(pollTimer);
    if (!token) return;
    if (polling && Date.now() - pollStarted < POLL_STUCK_MS) return;
    polling = true;
    var t0 = pollStarted = Date.now(), mine = t0;
    api("/api/frame/state", { health: true })
      .then(function (res) {
        if (!res.ok) { var err = new Error("state " + res.status); err.server = true; throw err; }
        return res.json();
      })
      .then(function (s) {
        var t1 = Date.now();
        var serverMs = Date.parse(s.server_time);
        if (!isNaN(serverMs)) serverOffset = serverMs - (t0 + t1) / 2;
        netFails = serverFails = 0;
        setOnline(true);
        applyState(s);
        store.set("frame.state", JSON.stringify(state));
        return flushOutbox();
      })
      .catch(function (e) {
        health.fails++;
        if (e && e.unauthorized) showPair("This frame's key was not accepted. Ask Sayantan to pair it again.");
        else if (e && e.server) {
          // The Wi-Fi is fine but the server had a hiccup: keep showing what we have, quietly.
          serverFails++;
          noteError(e.message);
        } else if (++netFails >= OFFLINE_AFTER) setOnline(false);
      })
      .then(function () {
        if (pollStarted !== mine) return; // a newer poll took over from this stuck one
        polling = false;
        var fails = Math.max(serverFails, online ? 0 : netFails);
        var wait = !fails ? POLL_MS : Math.min(POLL_MAX_MS, POLL_OFFLINE_MS * Math.pow(2, Math.min(fails, 4) - 1));
        pollTimer = setTimeout(poll, wait);
      });
  }
  // If a poll never settles (and its timer is lost with it), start a new one.
  setInterval(function () { if (token && polling && Date.now() - pollStarted > POLL_STUCK_MS) poll(); }, 10000);

  function applyState(s, cached) {
    // Only a fresh answer from the server starts or ends a test (the cached copy may predate it).
    if (!cached && switchTestClock(s.test_clock ? String(s.test_clock.id) : "")) return;
    // Reuse still-fresh signed URLs for unchanged photos so the browser cache keeps hitting.
    var t = Date.now();
    (s.photos || []).forEach(function (p) {
      var c = urlCache[p.id];
      if (c && c.sha === p.sha256 && t - c.at < URL_REUSE_MS) p.url = c.url;
      else if (p.url) urlCache[p.id] = { sha: p.sha256, url: p.url, at: t };
    });
    (s.messages || []).forEach(function (m) { if (m.opened_at) delete openedLocal[m.id]; });
    store.set("frame.opened", JSON.stringify(openedLocal));

    state = s;
    $("pair").hidden = true;
    document.body.className = (settings() && settings().orientation === "landscape") ? "landscape" : "";
    tellServiceWorker();
    onPhotosChanged();
    renderMessages();
    tick();
    emit("state", s);
  }

  function setOnline(v) {
    online = v;
    $("offline").hidden = v;
  }

  function showPair(text) {
    $("pair-text").textContent = text;
    $("pair").hidden = false;
  }

  // ---------------------------------------------------------- slideshow ---
  var slides = [$("s0"), $("s1")];
  var front = -1, idx = -1, currentId = null, slideTimer = null, loading = false;

  function rawPhotos() { return ((state && state.photos) || []).filter(function (p) { return !!p.url; }); }
  function yearsAgoToday(p) {
    if (!p.memory_date || !feature("on_this_day")) return 0;
    var m = parseDate(p.memory_date), t = fday(now());
    return m.m === t.m && m.d === t.d && m.y < t.y ? t.y - m.y : 0;
  }
  // "On this day" photos come back every third slide.
  function photos() {
    var all = rawPhotos();
    var otd = all.filter(yearsAgoToday);
    if (!otd.length || otd.length === all.length) return all;
    var rest = all.filter(function (p) { return !yearsAgoToday(p); });
    var out = [], j = 0;
    rest.forEach(function (p, i) {
      out.push(p);
      if (i % 2 === 1) { out.push(otd[j % otd.length]); j++; }
    });
    if (!j) out.push(otd[0]);
    return out;
  }
  var holds = 0; // full-screen extras (surprise, gift, apps) pause the slideshow and night mode
  function paused() { return nightOn || messageOpen || holds > 0; }

  function preload(url) {
    return new Promise(function (resolve, reject) {
      var im = new Image();
      var done = false;
      im.crossOrigin = "anonymous";
      im.onload = function () {
        if (done) return;
        done = true;
        if (im.decode) im.decode().then(resolve, resolve); else resolve();
      };
      im.onerror = function () { if (!done) { done = true; reject(new Error("load")); } };
      setTimeout(function () { if (!done) { done = true; reject(new Error("timeout")); } }, 30000);
      im.src = url;
    });
  }

  function scheduleNext() {
    clearTimeout(slideTimer);
    if (paused()) { if (currentVideo) { try { currentVideo.pause(); } catch (e) { /* ignore */ } } return; }
    var secs = (settings() && settings().slideshow_seconds) || 12;
    if (currentVideo) {
      // A video slide stays until the clip ends (with a safety timeout in case "ended" never fires).
      playVideo(currentVideo);
      secs = Math.max(secs, Math.min(90, (currentVideo.expected || 30) + 4));
    }
    slideTimer = setTimeout(showNext, secs * 1000);
  }

  // -------------------------------------------------------------- videos ---
  var currentVideo = null;
  function playVideo(v) {
    var p;
    try { p = v.play(); } catch (e) { return; }
    // Autoplay with sound can be refused (plain browsers); fall back to muted.
    if (p && p.catch) p.catch(function () { if (!v.muted) { v.muted = true; try { v.play(); } catch (e) { /* ignore */ } } });
  }
  function clearVideo(slide) {
    var old = slide.querySelector("video");
    if (old) {
      try { old.pause(); } catch (e) { /* ignore */ }
      old.removeAttribute("src");
      try { old.load(); } catch (e) { /* ignore */ }
      slide.removeChild(old);
    }
  }
  function attachVideo(slide, p) {
    var v = document.createElement("video");
    v.className = "slide-video";
    v.setAttribute("playsinline", "");
    v.setAttribute("webkit-playsinline", "");
    v.preload = "auto";
    v.poster = p.url;
    v.muted = false;
    v.expected = p.duration || 30;
    v.src = p.video_url;
    v.addEventListener("ended", function () { if (currentVideo === v) showNext(); });
    v.addEventListener("error", function () { if (currentVideo === v) { currentVideo = null; scheduleNext(); } });
    slide.appendChild(v);
    return v;
  }

  function showNext() {
    clearTimeout(slideTimer);
    var list = photos();
    if (!list.length) { currentId = null; slides.forEach(function (s) { s.classList.remove("show"); }); renderEmpty(); return; }
    $("empty").hidden = true;
    if (loading) return;
    if (list.length === 1 && currentId === list[0].id) { scheduleNext(); return; }

    var tries = 0;
    loading = true;
    (function attempt() {
      if (tries >= list.length) { loading = false; scheduleNext(); return; }
      idx = (idx + 1) % list.length;
      tries++;
      var p = list[idx];
      if (p.id === currentId && list.length > 1) { attempt(); return; }
      preload(p.url).then(function () { loading = false; swapTo(p); scheduleNext(); }, attempt);
    })();
  }

  function swapTo(p) {
    var back = front === 0 ? 1 : 0;
    var el = slides[back];
    clearVideo(el);
    var img = el.querySelector("img");
    img.crossOrigin = "anonymous";
    img.src = p.url;
    el.querySelector(".bg").style.backgroundImage = "url(\"" + p.url + "\")";
    // Fill the screen when the photo's shape is close to the screen's; otherwise letterbox on a blur.
    var screenRatio = window.innerWidth / Math.max(1, window.innerHeight);
    var photoRatio = p.width / Math.max(1, p.height);
    var close = Math.abs(photoRatio - screenRatio) / screenRatio < 0.22;
    el.className = "slide" + (close ? " cover" : "");
    void el.offsetWidth; // restart the Ken Burns animation
    el.classList.add("show");
    if (front >= 0) slides[front].classList.remove("show");
    var prev = front >= 0 ? slides[front] : null;
    if (prev) setTimeout(function () { if (!prev.classList.contains("show")) clearVideo(prev); }, 1800);
    currentVideo = p.video_url && feature("videos") ? attachVideo(el, p) : null;
    front = back;
    currentId = p.id;
    renderCaption(p);
  }

  function onPhotosChanged() {
    var list = photos();
    var stillThere = list.some(function (p) { return p.id === currentId; });
    if (!list.length || !stillThere) { idx = -1; showNext(); }
    else if (!slideTimer && !loading) scheduleNext();
  }

  function renderCaption(p) {
    var el = $("caption");
    el.textContent = p.caption || "";
    var ago = yearsAgoToday(p);
    if (ago) {
      var badge = document.createElement("span");
      badge.className = "otd";
      badge.textContent = "\u2728 " + (ago === 1 ? "1 year" : ago + " years") + " ago today";
      el.insertBefore(badge, el.firstChild);
    }
    if (p.memory_date) {
      var when = document.createElement("span");
      when.className = "when";
      when.textContent = prettyMemoryDate(p.memory_date);
      el.appendChild(when);
    }
  }

  function renderEmpty() {
    $("empty").hidden = false;
    $("caption").textContent = "";
    $("empty-text").textContent = "Our photos will appear here, " + name() + " ❤";
  }

  // ------------------------------------------------------------- clock ---
  var wasBirthday = null;
  function tick() {
    var d = now(), t = ist(d), s = settings();
    if (currentVideo && paused() && !currentVideo.paused) { try { currentVideo.pause(); } catch (e) { /* ignore */ } }
    var time = pad(t.h) + ":" + pad(t.min);
    renderTestBadge(TEST_ID && state && state.test_clock ? state.test_clock : null);
    $("clock").textContent = time;
    $("date").textContent = DAYS[t.dow] + ", " + t.d + " " + MONTHS[t.m - 1];
    document.querySelector("#night .night-clock").textContent = time;

    var birthdayToday = false;
    if (s && s.birthday_date) {
      var b = nextBirthday(s.birthday_date, d);
      birthdayToday = b.isToday && feature("birthday_mode");
      var line;
      if (b.isToday) line = "Happy " + ordinal(b.turning) + " birthday, " + name() + " 🎂";
      else if (b.days === 1) line = "Tomorrow is your birthday\u00a0❤";
      else line = b.days + " days until your birthday\u00a0❤";
      $("bday").textContent = line;
      $("birthday-banner").innerHTML = "";
      if (birthdayToday) {
        var banner = $("birthday-banner");
        banner.appendChild(document.createTextNode("Happy Birthday, " + name() + "!"));
        var small = document.createElement("small");
        small.textContent = "You're " + b.turning + " today ✨ tap here";
        banner.appendChild(small);
      }
    }
    $("birthday-banner").hidden = !birthdayToday;
    document.body.classList.toggle("birthday", birthdayToday);
    if (birthdayToday && wasBirthday === false) confetti(9000);
    if (birthdayToday && wasBirthday === null) setTimeout(function () { confetti(9000); }, 1500);
    wasBirthday = birthdayToday;

    var cd = "";
    if (s && feature("countdown") && s.countdown_label && s.countdown_date) {
      var n = daysUntil(s.countdown_date, d);
      if (n === 0) cd = s.countdown_label + " is today!";
      else if (n > 0) cd = s.countdown_label + " in " + n + (n === 1 ? " day" : " days");
    }
    $("countdown").textContent = cd;

    $("tou").hidden = !feature("thinking_of_you");
    updateNight(t);
    emit("tick", t);
    maybeRefresh(t);
  }

  // A WebView left running for days slowly leaks memory. Once a day, at 04:00 when nothing is open
  // and the server is reachable, reload the page (the service worker serves it if the network blips).
  function maybeRefresh(t) {
    if (t.h !== 4 || t.min > 30 || Date.now() - PAGE_LOADED < REFRESH_AFTER_MS) return;
    if (!online || messageOpen || holds > 0 || polling) return;
    window.location.reload();
  }

  // ------------------------------------------------------------- night ---
  var nightOn = false, wakeUntil = 0;
  function updateNight(t) {
    var s = settings();
    var inNight = !!s && feature("night_mode") &&
      inWindow(t.h * 60 + t.min, minutesOf(s.night_start), minutesOf(s.night_end));
    var on = inNight && Date.now() > wakeUntil && !messageOpen && holds === 0;
    var text = wasBirthday ? "Happy birthday, " + name() + " ❤ sweet dreams" : "Good night, " + name() + " ❤";
    document.querySelector("#night .night-text").textContent = text;
    if (on === nightOn) { if (on) applyNightBrightness(); return; }
    nightOn = on;
    $("night").hidden = !on;
    if (on) { applyNightBrightness(); clearTimeout(slideTimer); }
    else { setBrightness(DAY_BRIGHTNESS); scheduleNext(); }
  }
  function applyNightBrightness() {
    var level = unopened().length ? NIGHT_MESSAGE_BRIGHTNESS : NIGHT_BRIGHTNESS;
    $("night").classList.toggle("native-dim", setBrightness(level));
  }

  // ----------------------------------------------------------- messages ---
  var messageOpen = false, viewList = [], viewIdx = 0, audio = null;

  function delivered() { return (state && state.messages) || []; } // newest first
  function unopened() {
    return delivered().filter(function (m) { return !m.opened_at && !openedLocal[m.id]; }).reverse(); // oldest first
  }

  function renderMessages() {
    var waiting = unopened().length > 0 && !messageOpen;
    $("heart-screen").hidden = !waiting;
    $("letters").hidden = messageOpen || waiting || delivered().length === 0;
  }

  function openMessage(list, i) {
    viewList = list; viewIdx = i;
    messageOpen = true;
    clearTimeout(slideTimer);
    if (nightOn) { wakeUntil = Date.now() + WAKE_MS; updateNight(ist(now())); }
    showMessage();
    renderMessages();
  }

  function showMessage() {
    var m = viewList[viewIdx];
    var box = $("message");
    var len = (m.body || "").length;
    box.className = len < 90 ? "xl" : len < 260 ? "lg" : "md";
    box.hidden = false;
    box.querySelector(".msg-date").textContent = prettyDateTime(m.send_at);
    box.querySelector(".msg-body > div").textContent = m.body || "❤";
    box.querySelector(".msg-body").scrollTop = 0;
    $("msg-prev").style.visibility = viewIdx < viewList.length - 1 ? "visible" : "hidden";
    $("msg-next").style.visibility = viewIdx > 0 ? "visible" : "hidden";

    stopAudio();
    var audioWrap = box.querySelector(".msg-audio");
    audioWrap.hidden = !m.audio_url;
    if (m.audio_url) {
      audio = new Audio();
      audio.crossOrigin = "anonymous";
      audio.src = m.audio_url;
      audio.onended = function () { $("audio-btn").innerHTML = "&#9654; Play again"; };
      playAudio();
    }

    renderReactions(m);

    if (!m.opened_at && !openedLocal[m.id]) {
      openedLocal[m.id] = new Date().toISOString();
      store.set("frame.opened", JSON.stringify(openedLocal));
      enqueue({ kind: "opened", id: m.id });
    }
  }

  var REACTIONS = ["\u2764\ufe0f", "\ud83d\ude18", "\ud83d\ude02", "\ud83e\udd7a", "\ud83e\udd17", "\ud83d\ude0d"];
  var reactedLocal = store.json("frame.reacted", {});
  function renderReactions(m) {
    var row = $("reactions");
    row.innerHTML = "";
    row.hidden = !feature("reactions");
    var current = reactedLocal[m.id] || m.reaction;
    REACTIONS.forEach(function (e) {
      var b = document.createElement("button");
      b.textContent = e;
      if (e === current) b.className = "on";
      b.addEventListener("click", function () {
        if (reactedLocal[m.id] === e) return;
        reactedLocal[m.id] = e;
        store.set("frame.reacted", JSON.stringify(reactedLocal));
        enqueue({ kind: "react", id: m.id, emoji: e });
        renderReactions(m);
        burst(e);
      });
      row.appendChild(b);
    });
  }
  function burst(glyph) {
    var app = $("app");
    for (var i = 0; i < 7; i++) {
      (function (i) {
        setTimeout(function () {
          var h = document.createElement("span");
          h.className = "float-heart";
          h.textContent = glyph;
          h.style.right = "auto";
          h.style.left = (20 + Math.random() * 60) + "%";
          h.style.bottom = "120px";
          app.appendChild(h);
          setTimeout(function () { if (h.parentNode) h.parentNode.removeChild(h); }, 2800);
        }, i * 90);
      })(i);
    }
  }

  function playAudio() {
    if (!audio) return;
    var p = audio.play();
    $("audio-btn").innerHTML = "&#10074;&#10074; Pause";
    if (p && p.catch) p.catch(function () { $("audio-btn").innerHTML = "&#9654; Play voice note"; });
  }
  function stopAudio() {
    if (audio) { try { audio.pause(); } catch (e) { /* ignore */ } audio = null; }
    $("audio-btn").innerHTML = "&#9654; Play voice note";
  }

  function closeMessage() {
    stopAudio();
    $("message").hidden = true;
    messageOpen = false;
    renderMessages();
    tick();
    scheduleNext();
  }

  $("heart-btn").addEventListener("click", function () {
    var list = unopened();
    if (list.length) openMessage(list, 0);
  });
  $("letters").addEventListener("click", function () { openMessage(delivered(), 0); });
  $("msg-close").addEventListener("click", closeMessage);
  $("msg-prev").addEventListener("click", function () { if (viewIdx < viewList.length - 1) { viewIdx++; showMessage(); } });
  $("msg-next").addEventListener("click", function () { if (viewIdx > 0) { viewIdx--; showMessage(); } });
  $("audio-btn").addEventListener("click", function () {
    if (!audio) return;
    if (audio.paused) playAudio(); else { audio.pause(); $("audio-btn").innerHTML = "&#9654; Play"; }
  });

  // ---------------------------------------------------- thinking of you ---
  var holdTimer = null, holdStart = 0, lastPing = 0;
  var tou = $("tou");

  function holdBegin(e) {
    if (e && e.preventDefault) e.preventDefault();
    holdStart = Date.now();
    tou.classList.add("holding");
    clearTimeout(holdTimer);
    holdTimer = setTimeout(sendPing, HOLD_MS);
  }
  function holdEnd() {
    if (!holdStart) return;
    var held = Date.now() - holdStart;
    holdStart = 0;
    clearTimeout(holdTimer);
    tou.classList.remove("holding");
    if (held < HOLD_MS) toast("Hold the heart to send a little love ❤");
  }
  function sendPing() {
    holdStart = 0;
    tou.classList.remove("holding");
    if (Date.now() - lastPing < 5000) { toast("Sent ❤"); return; }
    lastPing = Date.now();
    if (navigator.vibrate) { try { navigator.vibrate(60); } catch (e) { /* ignore */ } }
    floatHearts();
    toast(online ? "Sent ❤ he knows you're thinking of him" : "Saved ❤ it'll send when Wi-Fi is back");
    enqueue({ kind: "ping", at: new Date().toISOString() });
  }
  if (window.PointerEvent) {
    tou.addEventListener("pointerdown", holdBegin);
    ["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { tou.addEventListener(ev, holdEnd); });
  } else {
    tou.addEventListener("touchstart", holdBegin);
    tou.addEventListener("touchend", holdEnd);
    tou.addEventListener("mousedown", holdBegin);
    tou.addEventListener("mouseup", holdEnd);
  }

  function floatHearts() {
    var app = $("app");
    var glyphs = ["❤", "💕", "💖", "❤"];
    for (var i = 0; i < 9; i++) {
      (function (i) {
        setTimeout(function () {
          var h = document.createElement("span");
          h.className = "float-heart";
          h.textContent = glyphs[i % glyphs.length];
          h.style.right = (20 + Math.random() * 90) + "px";
          app.appendChild(h);
          setTimeout(function () { if (h.parentNode) h.parentNode.removeChild(h); }, 2800);
        }, i * 120);
      })(i);
    }
  }

  var toastTimer = null;
  function toast(text) {
    var el = $("toast");
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 3200);
  }

  // ----------------------------------------------------------- confetti ---
  var confettiUntil = 0, confettiPieces = [], confettiRunning = false;
  function confetti(ms) {
    var canvas = $("confetti");
    var ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;
    var w = canvas.width = window.innerWidth, h = canvas.height = window.innerHeight;
    var colors = ["#ff4d73", "#ffd166", "#ffffff", "#ff9fb3", "#f7a8b8", "#ffe08a"];
    for (var i = 0; i < 140; i++) {
      confettiPieces.push({
        x: Math.random() * w, y: -20 - Math.random() * h * 0.6,
        vx: -1 + Math.random() * 2, vy: 2 + Math.random() * 3,
        r: 4 + Math.random() * 5, a: Math.random() * 6.28, va: -0.1 + Math.random() * 0.2,
        c: colors[i % colors.length]
      });
    }
    confettiUntil = Date.now() + ms;
    if (confettiRunning) return;
    confettiRunning = true;
    (function frame() {
      ctx.clearRect(0, 0, w, h);
      var keep = Date.now() < confettiUntil;
      confettiPieces = confettiPieces.filter(function (p) {
        p.x += p.vx; p.y += p.vy; p.a += p.va;
        if (p.y > h + 20) { if (!keep) return false; p.y = -20; p.x = Math.random() * w; }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.a);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
        ctx.restore();
        return true;
      });
      if (confettiPieces.length) requestAnimationFrame(frame);
      else { confettiRunning = false; ctx.clearRect(0, 0, w, h); }
    })();
  }
  $("birthday-banner").addEventListener("click", function () { confetti(6000); emit("banner"); });
  setInterval(function () { if (wasBirthday && !nightOn) confetti(8000); }, 20 * 60000);

  // -------------------------------------------------------------- misc ---
  $("offline").addEventListener("click", function () {
    if (!openWifiSettings()) toast("Open Wi-Fi settings on the phone to reconnect");
  });
  $("night").addEventListener("click", function () {
    wakeUntil = Date.now() + WAKE_MS;
    updateNight(ist(now()));
  });
  document.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  window.addEventListener("online", function () { poll(); });
  window.addEventListener("offline", function () { setOnline(false); });

  // In a normal phone browser (no native app): go full-screen on the first tap and keep the screen awake.
  var isNative = !!nativeBridge();
  if (!isNative) {
    document.addEventListener("click", function goFull() {
      var el = document.documentElement;
      var req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (req && !document.fullscreenElement && !document.webkitFullscreenElement) {
        try { var r = req.call(el); if (r && r.catch) r.catch(function () {}); } catch (e) { /* ignore */ }
      }
    });
  }
  function keepAwake() {
    if (navigator.wakeLock && document.visibilityState === "visible") {
      navigator.wakeLock.request("screen").catch(function () {});
    }
  }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") { keepAwake(); poll(); }
  });

  // ---------------------------------------------------- service worker ---
  function tellServiceWorker() {
    if (!navigator.serviceWorker || !navigator.serviceWorker.controller) return;
    var keep = photos().map(function (p) { try { return new URL(p.url).pathname; } catch (e) { return ""; } });
    navigator.serviceWorker.controller.postMessage({ type: "keep", paths: keep });
  }
  if (navigator.serviceWorker && (window.location.protocol === "https:" || window.location.hostname === "localhost")) {
    navigator.serviceWorker.register("/frame-sw.js").catch(function () {});
  }

  // --------------------------------------------------- core for extras ---
  var listeners = {};
  function emit(ev, arg) {
    (listeners[ev] || []).forEach(function (fn) { try { fn(arg); } catch (e) { if (window.console) console.error(e); } });
  }
  window.FrameCore = {
    on: function (ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    state: function () { return state; },
    settings: settings,
    feature: feature,
    name: name,
    now: now,
    ist: ist,
    fday: fday,
    parseDate: parseDate,
    dayNo: dayNo,
    nextBirthday: nextBirthday,
    prettyMemoryDate: prettyMemoryDate,
    photos: rawPhotos,
    preload: preload,
    toast: toast,
    api: api,
    confetti: confetti,
    floatHearts: floatHearts,
    burst: burst,
    enqueue: enqueue,
    store: store,
    testing: function () { return !!TEST_ID; },
    setBrightness: setBrightness,
    isNight: function () { return nightOn; },
    noteError: noteError,
    setHealth: function (k, v) { health[k] = v; },
    isOnline: function () { return online; },
    messageOpen: function () { return messageOpen; },
    openMessages: function () { if (delivered().length) openMessage(delivered(), 0); },
    hold: function () {
      holds++;
      clearTimeout(slideTimer);
      if (nightOn) { wakeUntil = Date.now() + WAKE_MS; }
      updateNight(ist(now()));
      setBrightness(DAY_BRIGHTNESS);
    },
    release: function () {
      holds = Math.max(0, holds - 1);
      if (!holds) { tick(); scheduleNext(); }
    },
    wake: function () { wakeUntil = Date.now() + WAKE_MS; updateNight(ist(now())); }
  };

  // -------------------------------------------------------------- start ---
  function start() {
    token = readToken();
    if (!token) {
      showPair("This frame isn't paired yet. Open the pairing link once on this device.");
      return;
    }
    $("pair").hidden = true;
    if (state) applyState(state, true); // show cached photos/messages instantly, even offline
    else renderEmpty();
    poll();
  }
  window.addEventListener("hashchange", function () { if (/token=/.test(window.location.hash)) start(); });
  start();
  tick();
  setInterval(tick, 1000);
  keepAwake();
})();
