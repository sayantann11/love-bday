/* Tulika OS extras for the frame: birthday surprise, gift, live hugs, letters, morning note,
 * weather and moon, our song, love quiz, catch-the-hearts, scratch cards, timeline, daily question.
 * Plain ES2017 like frame.js. Talks to frame.js only through window.FrameCore.
 * Demo any of it with /frame?demo=drone|surprise|gift|hug|morning|apps (demos never mark anything opened).
 */
(function () {
  "use strict";

  var C = window.FrameCore;
  if (!C) return;

  var IST_OFFSET_MS = 330 * 60000;
  var demo = (/[?&]demo=([a-z]+)/.exec(window.location.search) || [])[1] || null;
  var layer = document.getElementById("layer");

  // ------------------------------------------------------------- helpers ---
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function on(node, ev, fn) { node.addEventListener(ev, fn); return node; }
  function remove(node) { if (node && node.parentNode) node.parentNode.removeChild(node); }
  // frame.js's store: during a test clock it keeps everything apart and throws it away afterwards.
  var store = C.store;
  function extras() { var s = C.state(); return (s && s.extras) || {}; }
  function sender() { var s = C.settings(); return (s && s.sender_name) || "Sayantan"; }
  // Seconds into the frame's day, which starts at 06:00 IST (see DAY_START_MS in frame.js).
  var DAY_START_MS = 6 * 3600000;
  function istSecondOfDay(d) { return Math.floor(((d.getTime() + IST_OFFSET_MS - DAY_START_MS) % 86400000) / 1000); }
  function todayKey() { var t = C.ist(C.now()); return t.y + "-" + t.m + "-" + t.d; }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var x = a[i]; a[i] = a[j]; a[j] = x; }
    return a;
  }
  function vibrate(ms) { if (navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) { /* ignore */ } } }

  // Locally remembered "opened" notes, so the frame reacts instantly even offline.
  var openedNotes = store.json("frame.notesOpened", {});
  function isOpened(n) { return !!(n && (n.opened_at || openedNotes[n.id])); }
  function markOpened(n) {
    if (demo || !n || isOpened(n)) return;
    openedNotes[n.id] = new Date().toISOString();
    store.set("frame.notesOpened", JSON.stringify(openedNotes));
    C.enqueue({ kind: "note_opened", id: n.id });
  }

  // -------------------------------------------------------------- screens ---
  // One full-screen "app" at a time. While open, the slideshow and night mode pause.
  var screen = null;
  function openScreen(node, onClose) {
    closeScreen();
    screen = { node: node, onClose: onClose };
    layer.appendChild(node);
    C.hold();
    void node.offsetWidth;
    node.classList.add("in");
  }
  function closeScreen() {
    if (!screen) return;
    var s = screen;
    screen = null;
    remove(s.node);
    if (s.onClose) { try { s.onClose(); } catch (e) { /* ignore */ } }
    C.release();
  }
  function appShell(title, cls) {
    var node = el("div", "xscreen " + (cls || ""));
    var head = el("div", "xhead");
    head.appendChild(el("div", "xtitle serif", title));
    var close = el("button", "xclose", "×");
    close.setAttribute("aria-label", "Close");
    on(close, "click", closeScreen);
    head.appendChild(close);
    node.appendChild(head);
    var body = el("div", "xbody");
    node.appendChild(body);
    return { node: node, body: body };
  }

  // ------------------------------------------------------------ fireworks ---
  function fireworks(canvas, untilFn) {
    var ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return function () {};
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = canvas.width = Math.floor(window.innerWidth * dpr);
    var h = canvas.height = Math.floor(window.innerHeight * dpr);
    var parts = [], rockets = [], stopped = false, last = 0;
    var colors = ["#ff4d73", "#ffd166", "#ffffff", "#ff9fb3", "#8fd3ff", "#c39bff", "#ffe08a"];
    function launch() {
      rockets.push({ x: w * (0.15 + Math.random() * 0.7), y: h, vy: -(h / 70) * (0.8 + Math.random() * 0.35), ty: h * (0.15 + Math.random() * 0.35), c: colors[Math.floor(Math.random() * colors.length)] });
    }
    function explode(r) {
      var n = 60 + Math.floor(Math.random() * 40), heart = Math.random() < 0.35;
      for (var i = 0; i < n; i++) {
        var a = (i / n) * Math.PI * 2, sp;
        var vx, vy;
        if (heart) {
          // Heart curve: x = 16 sin^3 t, y = 13 cos t - 5 cos 2t - 2 cos 3t - cos 4t
          var hx = 16 * Math.pow(Math.sin(a), 3);
          var hy = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a));
          vx = hx * 0.28 * dpr; vy = hy * 0.28 * dpr;
        } else {
          sp = (2 + Math.random() * 4) * dpr;
          vx = Math.cos(a) * sp; vy = Math.sin(a) * sp;
        }
        parts.push({ x: r.x, y: r.y, vx: vx, vy: vy, life: 1, c: heart ? "#ff4d73" : r.c, s: (1.5 + Math.random() * 1.5) * dpr });
      }
    }
    (function frame(ts) {
      if (stopped) { ctx.clearRect(0, 0, w, h); return; }
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      if (untilFn() && (!last || (ts || 0) - last > 380 + Math.random() * 500)) { launch(); last = ts || 1; }
      rockets = rockets.filter(function (r) {
        r.y += r.vy;
        ctx.fillStyle = r.c;
        ctx.fillRect(r.x - dpr, r.y, 2 * dpr, 6 * dpr);
        if (r.y <= r.ty) { explode(r); return false; }
        return true;
      });
      parts = parts.filter(function (p) {
        p.x += p.vx; p.y += p.vy; p.vy += 0.045 * dpr; p.vx *= 0.985; p.vy *= 0.985; p.life -= 0.012;
        if (p.life <= 0) return false;
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.c;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 6.283); ctx.fill();
        return true;
      });
      ctx.globalAlpha = 1;
      if (untilFn() || parts.length || rockets.length) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, w, h);
    })(0);
    return function () { stopped = true; };
  }

  // ---------------------------------------------------------- drone show ---
  // Her face drawn by drones over a night skyline (drone-show.js). The photo is fetched once and kept
  // in localStorage, so the show works offline at midnight.
  var droneCache = store.json("frame.drone", null), droneLoading = false;
  function droneReady() {
    var info = extras().drone;
    return !!(window.DroneShow && C.feature("drone") && info && droneCache && droneCache.photo);
  }
  function refreshDrone() {
    var info = extras().drone;
    if (!info) { if (droneCache) { droneCache = null; store.set("frame.drone", ""); } return; }
    if (droneLoading || (droneCache && droneCache.v === info.v && droneCache.photo)) return;
    droneLoading = true;
    C.api("/api/frame/drone").then(function (r) { return r.json(); }).then(function (d) {
      droneLoading = false;
      if (!d || !d.photo) return;
      droneCache = { v: d.v, photo: d.photo, name: d.name || "" };
      store.set("frame.drone", JSON.stringify(droneCache));
      prepareDrone();
    }, function () { droneLoading = false; });
  }
  // Analysing the photo takes a second or two on an old phone. Do it well before midnight (the
  // day before her birthday and on the day), so the show starts the moment the countdown ends.
  var dronePrepared = null;
  function prepareDrone() {
    if (!droneReady() || dronePrepared === droneCache.photo) return;
    var s = C.settings(), b = s && s.birthday_date ? C.nextBirthday(s.birthday_date, C.now()) : null;
    if (!demo && !(b && b.days <= 1)) return;
    dronePrepared = droneCache.photo;
    setTimeout(function () { if (window.DroneShow.prepare) window.DroneShow.prepare(droneCache.photo); }, demo ? 0 : 4000);
  }

  // Plays the show into `holder`. Loops for a standalone view, or ends after the portrait is held
  // (onEnd) when it opens the birthday. Returns the show controller.
  function mountDrone(holder, opts) {
    var canvas = el("canvas", "drone-canvas");
    holder.appendChild(canvas);
    var show = window.DroneShow.create(canvas, {
      photo: droneCache.photo,
      name: droneCache.name,
      sound: true,
      loop: !!opts.loop,
      endAt: opts.endAt || null,
      onEnd: opts.onEnd,
      onReady: opts.onReady
    });
    // Remember how far the show had to step down on this phone (shown on the dashboard).
    var stop = show.stop;
    show.stop = function () { if (C.setHealth && show.quality) C.setHealth("quality", show.quality()); stop(); };
    return show;
  }

  function openDrone(tries) {
    if (!droneReady() && extras().drone && (tries || 0) < 10) { refreshDrone(); setTimeout(function () { openDrone((tries || 0) + 1); }, 1500); return; }
    if (!droneReady()) { C.toast(extras().drone ? "The drone show is still loading…" : "Add a drone-show photo on the dashboard's Birthday page first"); refreshDrone(); return; }
    stopSong();
    var node = el("div", "xscreen dronescreen");
    var close = el("button", "xclose", "×");
    close.setAttribute("aria-label", "Close");
    node.appendChild(close);
    var show = mountDrone(node, { loop: true, onReady: function (ok) {
      if (!ok) { closeScreen(); C.toast("Couldn't read the drone-show photo. Try uploading it again."); }
    } });
    on(close, "click", function (e) { e.stopPropagation(); closeScreen(); });
    on(node, "click", function () { show.setSound(true); show.reveal(); });
    openScreen(node, function () { show.stop(); });
    C.setBrightness(1);
  }

  // ---------------------------------------------------- birthday surprise ---
  var surpriseRunning = false;
  function surpriseKey() {
    var s = C.settings(), b = s && C.nextBirthday(s.birthday_date, new Date(C.now().getTime() + 60000));
    return "frame.surprise." + (b ? b.turning : "x");
  }

  function checkSurprise() {
    if (surpriseRunning || demo) return;
    var s = C.settings();
    if (!s || !s.birthday_date || !C.feature("surprise") || !C.feature("birthday_mode")) return;
    var d = C.now(), b = C.nextBirthday(s.birthday_date, d), sec = istSecondOfDay(d);
    if (store.get(surpriseKey()) === "1") return;
    if (b.days === 1 && 86400 - sec <= 11) startSurprise({ countdown: true });
    else if (b.isToday && sec < 15 * 60) startSurprise({ countdown: false }); // turned on just after midnight
  }

  function startSurprise(opts) {
    if (surpriseRunning) return;
    surpriseRunning = true;
    if (!opts.demo) store.set(surpriseKey(), "1");
    stopSong();
    var x = extras(), s = C.settings() || {};
    var b = C.nextBirthday(s.birthday_date || "2000-12-16", new Date(C.now().getTime() + 60000));
    var turning = b.turning;

    var node = el("div", "xscreen surprise");
    var canvas = el("canvas", "fw");
    node.appendChild(canvas);
    var stage = el("div", "stage");
    node.appendChild(stage);
    var fwOn = false, stopFw = function () {}, audio = null, timers = [], finished = false;
    function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
    function clearTimers() { timers.forEach(clearTimeout); timers = []; }
    var skip = null;
    on(node, "click", function () { if (skip) { var f = skip; skip = null; f(); } });

    openScreen(node, function () {
      finished = true;
      clearTimers();
      fwOn = false;
      stopFw();
      if (audio) { try { audio.pause(); } catch (e) { /* ignore */ } }
      if (droneShow) { droneShow.stop(); droneShow = null; }
      surpriseRunning = false;
      C.confetti(6000);
    });
    C.setBrightness(1);

    function setStage(child) { stage.innerHTML = ""; stage.appendChild(child); void child.offsetWidth; child.classList.add("in"); }

    // 1. Countdown to midnight.
    function countdown() {
      var startMs = Date.now();
      var target = opts.demo ? startMs + 10500 : null;
      (function step() {
        if (finished) return;
        var left;
        if (target) left = Math.ceil((target - Date.now()) / 1000);
        else { var sec = istSecondOfDay(C.now()); left = sec > 80000 ? 86400 - sec : 0; }
        if (left <= 0) { opening(); return; }
        var n = el("div", "count serif", String(Math.min(left, 10)));
        setStage(n);
        vibrate(30);
        later(step, 1000 - (Date.now() - startMs) % 1000);
      })();
      var hint = el("div", "count-hint", "Something special is about to happen…");
      node.appendChild(hint);
      later(function () { remove(hint); }, 10500);
    }

    // 2. The drone show: her face in drones, held for about 11 s, then on to the fireworks.
    var droneShow = null;
    function opening() {
      if (!droneReady()) { celebrate(); return; }
      var holder = el("div", "drone-holder");
      node.appendChild(holder);
      var done = false;
      function end() {
        if (done || finished) return;
        done = true;
        holder.classList.add("out");
        celebrate();
        later(function () { if (droneShow) droneShow.stop(); droneShow = null; remove(holder); }, 1600);
      }
      // If the photo can't be read, go straight to the fireworks instead of an empty sky.
      droneShow = mountDrone(holder, { endAt: 19.3, onEnd: end, onReady: function (ok) { if (!ok) end(); } });
      // Safety net: whatever happens to the animation, move on after 40 s.
      later(end, 40000);
      vibrate([80, 60, 80]);
      // First tap jumps to the reveal, the next one moves on.
      skip = function () {
        if (droneShow && droneShow.time() < 4.8) { droneShow.reveal(); later(function () { skip = end; }, 1500); }
        else end();
      };
    }

    // 3. Fireworks, the wish, and his voice note.
    function celebrate() {
      fwOn = true;
      stopFw = fireworks(canvas, function () { return fwOn; });
      var wish = el("div", "wish");
      wish.appendChild(el("div", "wish-title serif", "Happy Birthday, " + C.name()));
      wish.appendChild(el("div", "wish-sub", "You're " + turning + " today ❤"));
      setStage(wish);
      vibrate([80, 60, 80]);
      var minMs = 14000;
      var next = function () { if (!finished) { skip = null; reasons(); } };
      if (x.surprise_audio_url) {
        audio = new Audio();
        audio.src = x.surprise_audio_url;
        var note = el("div", "wish-voice", "♪ a message from " + sender());
        wish.appendChild(note);
        var startedAt = Date.now();
        audio.onended = function () { later(next, Math.max(1500, minMs - (Date.now() - startedAt))); };
        var p = audio.play();
        if (p && p.catch) p.catch(function () { later(next, minMs); });
        later(next, 120000); // safety
      } else {
        later(next, minMs);
      }
      later(function () { skip = next; }, 5000);
    }

    // 4. The reasons, one per photo.
    function reasons() {
      var list = (x.reasons || []).slice();
      if (!list.length) { finale(); return; }
      var pics = C.photos();
      var intro = el("div", "reason-intro");
      intro.appendChild(el("div", "ri-num serif", String(list.length)));
      intro.appendChild(el("div", "ri-text serif", list.length === 1 ? "reason I love you" : "reasons I love you"));
      setStage(intro);
      var i = 0;
      function show() {
        if (finished) return;
        if (i >= list.length) { finale(); return; }
        var card = el("div", "reason");
        var p = pics.length ? pics[i % pics.length] : null;
        if (p) {
          var bg = el("div", "reason-bg");
          bg.style.backgroundImage = "url(\"" + p.url + "\")";
          card.appendChild(bg);
        }
        card.appendChild(el("div", "reason-n", "#" + (i + 1) + " of " + list.length));
        card.appendChild(el("div", "reason-text serif", list[i]));
        setStage(card);
        i++;
        if (pics.length) C.preload(pics[i % pics.length].url).catch(function () {});
        var t = setTimeout(show, 7500);
        timers.push(t);
        skip = function () { clearTimeout(t); show(); };
      }
      later(show, 4200);
      skip = function () { clearTimers(); show(); };
    }

    // 5. Finale, then the song, the gift and the wishes from friends and family.
    function finale() {
      skip = null;
      var f = el("div", "wish");
      f.appendChild(el("div", "wish-title serif", "I love you, " + C.name()));
      f.appendChild(el("div", "wish-sub", "Happy birthday, my love ❤ — " + sender()));
      setStage(f);
      C.confetti(7000);
      later(function () { fwOn = false; afterSurprise(); }, 9000);
      skip = function () { clearTimers(); fwOn = false; afterSurprise(); };
    }
    function afterSurprise() {
      var gift = x.gift;
      var wantGift = C.feature("gift") && gift && (opts.demo || !isOpened(gift));
      closeScreen();
      maybeSongAfterSurprise();
      if (wantGift) setTimeout(function () { openGift({ demo: opts.demo }); }, 900);
      if (!opts.demo) wishesAfterSurprise();
    }

    if (opts.countdown) countdown(); else opening();
  }

  // ------------------------------------------------------------------ gift ---
  function openGift(opts) {
    var gift = extras().gift;
    if (!gift) { if (opts && opts.demo) C.toast("Wrap a gift on the dashboard's Birthday page first"); return; }
    var already = isOpened(gift) && !(opts && opts.demo);
    var node = el("div", "xscreen giftscreen");
    var close = el("button", "xclose", "×");
    on(close, "click", closeScreen);
    node.appendChild(close);

    var card = el("div", "gift-card");
    if (gift.image_url) { var img = el("img"); img.src = gift.image_url; img.alt = ""; card.appendChild(img); }
    card.appendChild(el("div", "gift-title serif", gift.title || "A little something for you"));
    if (gift.body) card.appendChild(el("div", "gift-body serif", gift.body));
    var done = el("button", "pill", "Close ❤");
    on(done, "click", closeScreen);
    card.appendChild(done);

    if (already) {
      card.classList.add("show");
      node.appendChild(card);
      openScreen(node);
      return;
    }

    var wrap = el("div", "gift-wrap");
    var box = el("div", "gift-box");
    box.innerHTML = '<div class="lid"><i class="bow l"></i><i class="bow r"></i></div><div class="base"></div><i class="ribbon"></i>';
    wrap.appendChild(box);
    wrap.appendChild(el("div", "gift-label serif", "A gift for you, " + C.name()));
    var hint = el("div", "gift-hint", "tap to unwrap");
    wrap.appendChild(hint);
    node.appendChild(wrap);
    node.appendChild(card);
    var taps = 0;
    on(box, "click", function () {
      taps++;
      vibrate(40);
      box.classList.remove("shake"); void box.offsetWidth; box.classList.add("shake");
      if (taps === 1) hint.textContent = "keep going…";
      if (taps === 2) hint.textContent = "one more!";
      if (taps >= 3) {
        box.classList.add("open");
        hint.textContent = "";
        C.confetti(7000);
        vibrate([60, 40, 120]);
        if (!(opts && opts.demo)) markOpened(gift);
        updateGiftButton();
        setTimeout(function () { wrap.classList.add("gone"); card.classList.add("show"); }, 900);
      }
    });
    openScreen(node);
  }

  function updateGiftButton() {
    var btn = $("gift-btn"), gift = extras().gift, s = C.settings();
    var b = s && s.birthday_date ? C.nextBirthday(s.birthday_date, C.now()) : null;
    btn.hidden = !(gift && C.feature("gift") && b && b.isToday && !isOpened(gift));
  }
  on($("gift-btn"), "click", function () { openGift({}); });

  // ------------------------------------------------------------ live hugs ---
  var lastEvent = store.get("frame.lastEvent");
  if (!lastEvent) { lastEvent = new Date(Date.now() - 60000).toISOString(); store.set("frame.lastEvent", lastEvent); }
  var hugQueue = [], hugPlaying = false;

  function checkEvents() {
    var evs = (C.state() && C.state().events) || [];
    evs.forEach(function (e) {
      if (e.created_at <= lastEvent) return;
      lastEvent = e.created_at;
      if (e.kind === "rehearse_drone" || e.kind === "rehearse_surprise") rehearse(e.kind);
      else hugQueue.push(e);
    });
    store.set("frame.lastEvent", lastEvent);
    if (C.feature("hugs")) playNextHug(); else hugQueue = [];
  }

  // A rehearsal sent from the dashboard: plays on the real phone exactly as it will at midnight, but
  // like ?demo= it marks nothing as opened and doesn't use up the real surprise.
  function rehearse(kind) {
    if (surpriseRunning) return;
    if (C.messageOpen()) return;
    closeScreen();
    if (kind === "rehearse_drone") openDrone();
    else startSurprise({ countdown: true, demo: true });
  }

  var HUG = {
    hug: { icon: "🤗", glyphs: ["❤", "💕", "🤗", "💖"], text: function (n) { return n + " sent you a hug"; } },
    kiss: { icon: "😘", glyphs: ["💋", "😘", "❤", "💋"], text: function (n) { return n + " sent you a kiss"; } },
    miss: { icon: "🥺", glyphs: ["🥺", "💕", "❤", "💞"], text: function (n) { return n + " misses you"; } }
  };

  function playNextHug() {
    if (hugPlaying || !hugQueue.length || surpriseRunning) return;
    hugPlaying = true;
    var e = hugQueue.shift();
    playHug(e.kind, e.note);
    setTimeout(function () { hugPlaying = false; playNextHug(); }, 7500);
  }

  function playHug(kind, note) {
    var k = HUG[kind] || HUG.hug;
    if (C.isNight()) C.wake();
    var rain = el("div", "hugrain");
    for (var i = 0; i < 38; i++) {
      var h = el("span", "drop", k.glyphs[i % k.glyphs.length]);
      h.style.left = Math.random() * 100 + "%";
      h.style.fontSize = (22 + Math.random() * 30) + "px";
      h.style.animationDelay = (Math.random() * 3.2) + "s";
      h.style.animationDuration = (3.2 + Math.random() * 2.4) + "s";
      rain.appendChild(h);
    }
    var card = el("div", "hugcard");
    card.appendChild(el("div", "hug-icon", k.icon));
    card.appendChild(el("div", "hug-text serif", k.text(sender())));
    if (note) card.appendChild(el("div", "hug-note", note));
    rain.appendChild(card);
    layer.appendChild(rain);
    vibrate([50, 80, 50]);
    setTimeout(function () { rain.classList.add("out"); }, 6500);
    setTimeout(function () { remove(rain); }, 7400);
  }

  // ------------------------------------------------------- morning note ---
  var morningCard = null;
  function checkMorning(t) {
    var m = extras().morning;
    if (morningCard || !m || !C.feature("morning_note") || screen || C.messageOpen() || C.isNight()) return;
    if (t.h < 7 || t.h >= 12) return;
    if (store.get("frame.morning") === todayKey()) return;
    showMorning(m, false);
  }
  function showMorning(m, isDemo) {
    var card = el("div", "morning");
    card.appendChild(el("div", "m-hello", "☀ Good morning, " + C.name()));
    card.appendChild(el("div", "m-body serif", m.body));
    var q = extras().question;
    if (q && !q.answered && !answeredLocal(q) && C.feature("question")) {
      var b = el("button", "pill small", "Today's question →");
      on(b, "click", function (e) { e.stopPropagation(); dismiss(); openQuestion(); });
      card.appendChild(b);
    }
    card.appendChild(el("div", "m-sign", "— " + sender()));
    function dismiss() {
      if (!isDemo) store.set("frame.morning", todayKey());
      card.classList.remove("in");
      setTimeout(function () { remove(card); morningCard = null; }, 500);
    }
    on(card, "click", dismiss);
    layer.appendChild(card);
    morningCard = card;
    void card.offsetWidth;
    card.classList.add("in");
    setTimeout(function () { if (morningCard === card) dismiss(); }, 3 * 60000);
  }

  // ------------------------------------------------------ weather & moon ---
  function weatherIcon(code, day) {
    if (code === 0) return day ? "☀️" : "🌙";
    if (code <= 2) return day ? "🌤️" : "☁️";
    if (code === 3) return "☁️";
    if (code === 45 || code === 48) return "🌫️";
    if (code >= 51 && code <= 67) return "🌧️";
    if (code >= 71 && code <= 77) return "❄️";
    if (code >= 80 && code <= 82) return "🌦️";
    if (code >= 95) return "⛈️";
    return "🌤️";
  }
  function renderWeather() {
    var w = C.state() && C.state().weather, box = $("weather");
    if (!w || !C.feature("weather")) { box.textContent = ""; return; }
    var rainy = (w.code >= 51 && w.code <= 67) || (w.code >= 80 && w.code <= 82) || w.code >= 95;
    var cold = w.temp <= 14, hot = w.temp >= 36;
    var extra = rainy ? " · stay cozy ☔" : cold ? " · wear something warm" : hot ? " · drink water, jaan" : "";
    box.textContent = weatherIcon(w.code, w.is_day) + " " + w.temp + "°" + (w.city ? " " + w.city : "") + extra;
  }
  // Moon phase from a known new moon (2000-01-06 18:14 UTC), synodic month 29.53 days.
  function moonPhase(d) {
    var age = ((d.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000) % 29.530588853;
    if (age < 0) age += 29.530588853;
    var names = [
      ["🌑", "New moon"], ["🌒", "Waxing crescent"], ["🌓", "First quarter"], ["🌔", "Waxing gibbous"],
      ["🌕", "Full moon"], ["🌖", "Waning gibbous"], ["🌗", "Last quarter"], ["🌘", "Waning crescent"]
    ];
    return names[Math.floor(((age / 29.530588853) * 8) + 0.5) % 8];
  }
  function renderMoon() {
    var m = moonPhase(C.now()), box = document.querySelector("#night .night-moon");
    if (!box) return;
    box.textContent = C.feature("weather") ? m[0] + " " + m[1] : "";
  }

  // -------------------------------------------------------------- song ---
  var song = null;
  function playSong(why) {
    var x = extras(), s = C.settings();
    if (song || !x.song_url || !C.feature("song") || !s || s.song_mode === "off") return;
    if (C.messageOpen()) return;
    song = new Audio();
    song.src = x.song_url;
    song.volume = 0.7;
    song.onended = stopSong;
    var p = song.play();
    if (p && p.catch) p.catch(function () { stopSong(); });
    $("song-btn").hidden = false;
    C.toast("♪ " + (s.song_title || "Our song") + (why ? " · " + why : ""));
  }
  function stopSong() {
    if (song) { try { song.pause(); } catch (e) { /* ignore */ } }
    song = null;
    $("song-btn").hidden = true;
  }
  on($("song-btn"), "click", stopSong);
  function maybeSongAfterSurprise() {
    var s = C.settings();
    if (s && s.song_mode !== "off") setTimeout(function () { playSong("for you ❤"); }, 1500);
  }
  function checkSong(t) {
    var s = C.settings();
    if (song && C.messageOpen()) { stopSong(); return; }
    if (!s || !extras().song_url) return;
    if (s.song_mode === "off" || C.isNight() || screen || surpriseRunning) return;
    var parts = String(s.song_time || "20:00").split(":");
    if (t.h !== +parts[0] || t.min !== +(parts[1] || 0)) return;
    if (s.song_mode === "birthday") {
      var b = C.nextBirthday(s.birthday_date, C.now());
      if (!b.isToday) return;
    }
    if (store.get("frame.song") === todayKey()) return;
    store.set("frame.song", todayKey());
    playSong("");
  }

  // --------------------------------------------------------------- apps ---
  function appsAvailable() {
    var x = extras(), st = C.state() || {}, s = C.settings();
    var list = [];
    var b = s && s.birthday_date ? C.nextBirthday(s.birthday_date, C.now()) : null;
    if ((st.messages || []).length) list.push({ icon: "✉️", label: "Messages", run: function () { closeScreen(); C.openMessages(); } });
    if (C.feature("letters") && (x.letters || []).length) list.push({ icon: "💌", label: "Letters", badge: (x.letters || []).some(function (l) { return !isOpened(l); }), run: openLetters });
    var q = x.question;
    if (C.feature("question") && q) list.push({ icon: "💬", label: "Question", badge: !q.answered && !answeredLocal(q), run: openQuestion });
    if (C.feature("quiz") && (x.quiz || []).length) list.push({ icon: "🧠", label: "Love quiz", run: openQuiz });
    if (C.feature("game")) list.push({ icon: "💗", label: "Catch hearts", run: openGame });
    if (C.feature("scratch") && (x.scratch || []).length) list.push({ icon: "🪙", label: "Scratch cards", badge: (x.scratch || []).some(function (c) { return !isOpened(c); }), run: openScratchList });
    if (C.feature("timeline") && datedPhotos().length >= 2) list.push({ icon: "📅", label: "Our story", run: openTimeline });
    if (C.feature("gift") && x.gift && isOpened(x.gift)) list.push({ icon: "🎁", label: "Your gift", run: function () { openGift({}); } });
    if (C.feature("wishes") && b && b.isToday && (x.wishes || []).length) list.push({ icon: "💝", label: "Wishes", badge: store.get(wishesKey()) !== "1", run: function () { openWishes({}); } });
    if (adventVisible()) list.push({ icon: "🚪", label: "Birthday week", badge: adventBadge(), run: openAdvent });
    if (canSelfie()) list.push({ icon: "📸", label: "Selfie", run: openSelfie });
    if (b && b.isToday && droneReady()) list.push({ icon: "🛸", label: "Drone show", run: function () { closeScreen(); openDrone(); } });
    if (C.feature("surprise") && b && b.isToday && (x.reasons || []).length) list.push({ icon: "🎆", label: "Replay", run: function () { closeScreen(); startSurprise({ countdown: false, demo: true }); } });
    if (window.FrameNative && window.FrameNative.openWifiSettings) list.push({ icon: "📶", label: "Wi-Fi", run: function () { closeScreen(); window.FrameNative.openWifiSettings(); } });
    return list;
  }

  function openApps() {
    var node = el("div", "xscreen apps");
    var t = C.ist(C.now());
    var head = el("div", "apps-head");
    head.appendChild(el("div", "apps-os", "TULIKA OS"));
    head.appendChild(el("div", "apps-time", (t.h < 10 ? "0" : "") + t.h + ":" + (t.min < 10 ? "0" : "") + t.min));
    head.appendChild(el("div", "apps-hi serif", "Hi " + C.name() + " ❤"));
    node.appendChild(head);
    var grid = el("div", "apps-grid");
    appsAvailable().forEach(function (a) {
      var tile = el("button", "tile");
      var ic = el("span", "tile-icon", a.icon);
      if (a.badge) ic.appendChild(el("i", "dot"));
      tile.appendChild(ic);
      tile.appendChild(el("span", "tile-label", a.label));
      on(tile, "click", function () { a.run(); });
      grid.appendChild(tile);
    });
    node.appendChild(grid);
    var foot = el("button", "apps-close", "Back to our photos");
    on(foot, "click", closeScreen);
    node.appendChild(foot);
    node.appendChild(el("div", "apps-made", "made with love by " + sender()));
    openScreen(node);
  }
  on($("apps-btn"), "click", openApps);

  function updateAppsButton() {
    var list = appsAvailable();
    var btn = $("apps-btn");
    btn.hidden = list.length === 0 || C.messageOpen();
    btn.querySelector(".dot").hidden = !list.some(function (a) { return a.badge; });
  }

  // ------------------------------------------------------------ letters ---
  function openLetters() {
    var shell = appShell("Open when…", "letters-app");
    var grid = el("div", "envelopes");
    (extras().letters || []).forEach(function (l) {
      var env = el("button", "envelope" + (isOpened(l) ? " opened" : ""));
      env.appendChild(el("span", "flap"));
      env.appendChild(el("span", "seal", "❤"));
      env.appendChild(el("span", "env-title serif", l.title || "Open me"));
      if (isOpened(l)) env.appendChild(el("span", "env-state", "opened"));
      on(env, "click", function () {
        if (isOpened(l)) { readLetter(l); return; }
        env.classList.add("opening");
        vibrate(40);
        setTimeout(function () { markOpened(l); readLetter(l); }, 950);
      });
      grid.appendChild(env);
    });
    shell.body.appendChild(grid);
    openScreen(shell.node);
  }

  function readLetter(l) {
    var shell = appShell(l.title || "A letter", "paper");
    if (l.image_url) { var img = el("img", "paper-img"); img.src = l.image_url; img.alt = ""; shell.body.appendChild(img); }
    shell.body.appendChild(el("div", "paper-text serif", l.body || "❤"));
    var audio = null;
    if (l.audio_url) {
      var b = el("button", "pill", "▶ Play voice note");
      on(b, "click", function () {
        if (audio && !audio.paused) { audio.pause(); b.textContent = "▶ Play"; return; }
        if (!audio) { audio = new Audio(); audio.src = l.audio_url; audio.onended = function () { b.textContent = "▶ Play again"; }; }
        audio.play(); b.textContent = "❚❚ Pause";
      });
      shell.body.appendChild(b);
    }
    shell.body.appendChild(el("div", "paper-sign serif", "— " + sender()));
    var back = el("button", "pill ghost", "← All letters");
    on(back, "click", openLetters);
    shell.body.appendChild(back);
    openScreen(shell.node, function () { if (audio) audio.pause(); });
  }

  // ----------------------------------------------------- daily question ---
  var answered = store.json("frame.answered", {});
  function answeredLocal(q) { return !!answered[q.id]; }
  function openQuestion() {
    var q = extras().question;
    if (!q) return;
    var shell = appShell("Today's question", "question-app");
    shell.body.appendChild(el("div", "q-text serif", q.text));
    if (q.answered || answeredLocal(q)) {
      shell.body.appendChild(el("div", "q-done", "You answered this one ❤ New question tomorrow."));
      openScreen(shell.node);
      return;
    }
    var ta = el("textarea", "q-input");
    ta.setAttribute("rows", "4");
    ta.setAttribute("maxlength", "1000");
    ta.setAttribute("placeholder", "Type your answer…");
    shell.body.appendChild(ta);
    var send = el("button", "pill", "Send to " + sender() + " ❤");
    on(send, "click", function () {
      var v = ta.value.trim();
      if (!v) { ta.focus(); return; }
      if (!demo) {
        answered[q.id] = true;
        store.set("frame.answered", JSON.stringify(answered));
        C.enqueue({ kind: "answer", body: { kind: "question", note_id: q.id, answer: v } });
      }
      ta.blur();
      shell.body.innerHTML = "";
      shell.body.appendChild(el("div", "q-text serif", "Sent ❤"));
      shell.body.appendChild(el("div", "q-done", sender() + " will read it right away."));
      C.floatHearts();
      setTimeout(closeScreen, 2600);
    });
    shell.body.appendChild(send);
    openScreen(shell.node);
  }

  // ------------------------------------------------------------- quiz ---
  function openQuiz() {
    var qs = shuffle(extras().quiz || []);
    if (!qs.length) return;
    var shell = appShell("Love quiz", "quiz-app");
    var i = 0, score = 0;
    function ask() {
      shell.body.innerHTML = "";
      if (i >= qs.length) { result(); return; }
      var q = qs[i];
      shell.body.appendChild(el("div", "quiz-progress", "Question " + (i + 1) + " of " + qs.length));
      shell.body.appendChild(el("div", "quiz-q serif", q.question));
      var locked = false;
      shuffle(q.options || []).forEach(function (o) {
        var b = el("button", "quiz-opt", o);
        on(b, "click", function () {
          if (locked) return;
          locked = true;
          var right = o === q.answer;
          if (right) { score++; b.classList.add("right"); C.burst("❤️"); vibrate(40); }
          else {
            b.classList.add("wrong"); vibrate([30, 40, 30]);
            Array.prototype.forEach.call(shell.body.querySelectorAll(".quiz-opt"), function (x) { if (x.textContent === q.answer) x.classList.add("right"); });
          }
          i++;
          setTimeout(ask, right ? 1100 : 1900);
        });
        shell.body.appendChild(b);
      });
    }
    function result() {
      var total = qs.length, perfect = score === total;
      shell.body.appendChild(el("div", "quiz-score serif", score + " / " + total));
      shell.body.appendChild(el("div", "quiz-verdict serif",
        perfect ? "You know us by heart 💖" : score >= total / 2 ? "So close! Try again?" : "Hmm, someone needs more dates 😜"));
      var reward = extras().quiz_reward;
      if (perfect && reward) {
        var r = el("div", "quiz-reward");
        r.appendChild(el("div", "qr-label", "🎁 Your reward"));
        r.appendChild(el("div", "qr-text serif", reward));
        shell.body.appendChild(r);
        C.confetti(6000);
      }
      if (!demo) C.enqueue({ kind: "answer", body: { kind: "quiz", score: score, total: total } });
      var again = el("button", "pill ghost", "Play again");
      on(again, "click", function () { qs = shuffle(qs); i = 0; score = 0; ask(); });
      shell.body.appendChild(again);
    }
    ask();
    openScreen(shell.node);
  }

  // ---------------------------------------------------- catch the hearts ---
  function openGame() {
    var total = +(store.get("frame.hearts") || 0);
    var node = el("div", "xscreen game");
    var canvas = el("canvas", "game-canvas");
    node.appendChild(canvas);
    var hud = el("div", "game-hud");
    var scoreEl = el("div", "game-score", "❤ 0");
    var nextEl = el("div", "game-next", "");
    hud.appendChild(scoreEl);
    hud.appendChild(nextEl);
    node.appendChild(hud);
    var close = el("button", "xclose", "×");
    node.appendChild(close);
    var intro = el("div", "game-intro");
    intro.appendChild(el("div", "gi-title serif", "Catch the hearts"));
    intro.appendChild(el("div", "gi-text", "Tap the falling hearts. Every 10 hearts unlocks a secret note from " + sender() + "."));
    var start = el("button", "pill", "Start");
    intro.appendChild(start);
    node.appendChild(intro);

    var ctx = canvas.getContext("2d");
    var dpr = Math.min(window.devicePixelRatio || 1, 2), w, h;
    var hearts = [], pops = [], running = false, caught = 0, endAt = 0, lastSpawn = 0, raf = 0;
    function size() { w = canvas.width = Math.floor(window.innerWidth * dpr); h = canvas.height = Math.floor(window.innerHeight * dpr); }
    size();

    function secrets() { return (extras().secrets || []); }
    function nextSecret() { var s = secrets(); for (var k = 0; k < s.length; k++) if (!isOpened(s[k])) return s[k]; return null; }
    function updateNext() {
      var s = nextSecret();
      nextEl.textContent = s ? "next secret in " + (10 - (total % 10)) + " ❤" : "";
    }
    updateNext();

    function spawn() {
      var r = (22 + Math.random() * 18) * dpr;
      var golden = Math.random() < 0.08;
      hearts.push({ x: r + Math.random() * (w - 2 * r), y: -r, r: r, vy: (1.6 + Math.random() * 1.6 + caught * 0.04) * dpr, sway: Math.random() * 6.28, golden: golden });
    }
    function drawHeart(x, y, r, color) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(r / 16, r / 16);
      ctx.beginPath();
      ctx.moveTo(0, 6);
      ctx.bezierCurveTo(-16, -6, -8, -18, 0, -9);
      ctx.bezierCurveTo(8, -18, 16, -6, 0, 6);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    }
    function loop(ts) {
      if (!running) return;
      ctx.clearRect(0, 0, w, h);
      if (ts - lastSpawn > Math.max(260, 750 - caught * 8)) { spawn(); lastSpawn = ts; }
      hearts = hearts.filter(function (o) {
        o.y += o.vy; o.sway += 0.04; var x = o.x + Math.sin(o.sway) * 10 * dpr;
        drawHeart(x, o.y, o.r, o.golden ? "#ffd166" : "#ff4d73");
        o.cx = x;
        return o.y < h + o.r;
      });
      pops = pops.filter(function (p) {
        p.t += 1;
        ctx.globalAlpha = Math.max(0, 1 - p.t / 30);
        ctx.fillStyle = "#fff";
        ctx.font = (18 * dpr) + "px sans-serif";
        ctx.fillText(p.text, p.x, p.y - p.t * 2 * dpr);
        ctx.globalAlpha = 1;
        return p.t < 30;
      });
      var left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      scoreEl.textContent = "❤ " + caught + "   ⏱ " + left + "s";
      if (Date.now() >= endAt) { finish(); return; }
      raf = requestAnimationFrame(loop);
    }
    function tap(ev) {
      if (!running) return;
      var t = ev.touches ? ev.touches[0] : ev;
      var rect = canvas.getBoundingClientRect();
      var x = (t.clientX - rect.left) * dpr, y = (t.clientY - rect.top) * dpr;
      for (var i = hearts.length - 1; i >= 0; i--) {
        var o = hearts[i], dx = x - o.cx, dy = y - o.y;
        if (dx * dx + dy * dy < (o.r * 1.6) * (o.r * 1.6)) {
          hearts.splice(i, 1);
          var n = o.golden ? 3 : 1;
          caught += n;
          for (var k = 0; k < n; k++) gain();
          pops.push({ x: o.cx, y: o.y, t: 0, text: o.golden ? "+3" : "+1" });
          vibrate(15);
          break;
        }
      }
      if (ev.preventDefault) ev.preventDefault();
    }
    function gain() {
      total++;
      store.set("frame.hearts", String(total));
      if (total % 10 === 0) {
        var s = nextSecret();
        if (s) { markOpened(s); showSecret(s); }
      }
      updateNext();
    }
    function showSecret(s) {
      var card = el("div", "secret-pop");
      card.appendChild(el("div", "sp-label", "🔓 Secret unlocked"));
      card.appendChild(el("div", "sp-text serif", s.body));
      node.appendChild(card);
      C.confetti(3000);
      setTimeout(function () { card.classList.add("out"); }, 4200);
      setTimeout(function () { remove(card); }, 4800);
    }
    function finish() {
      running = false;
      cancelAnimationFrame(raf);
      intro.innerHTML = "";
      intro.appendChild(el("div", "gi-title serif", caught + " hearts!"));
      intro.appendChild(el("div", "gi-text", "You've caught " + total + " hearts in total ❤"));
      var unlocked = secrets().filter(isOpened);
      if (unlocked.length) {
        var list = el("div", "gi-secrets");
        unlocked.forEach(function (s) { list.appendChild(el("div", "gi-secret serif", "🔓 " + s.body)); });
        intro.appendChild(list);
      }
      var again = el("button", "pill", "Play again");
      on(again, "click", begin);
      intro.appendChild(again);
      intro.hidden = false;
    }
    function begin() {
      intro.hidden = true;
      hearts = []; pops = []; caught = 0;
      endAt = Date.now() + 45000;
      running = true;
      lastSpawn = 0;
      raf = requestAnimationFrame(loop);
    }
    on(start, "click", begin);
    if (window.PointerEvent) on(canvas, "pointerdown", tap); else { on(canvas, "touchstart", tap); on(canvas, "mousedown", tap); }
    on(close, "click", closeScreen);
    openScreen(node, function () { running = false; cancelAnimationFrame(raf); });
  }

  // ----------------------------------------------------------- scratch ---
  function openScratchList() {
    var shell = appShell("Scratch cards", "scratch-app");
    var grid = el("div", "scratch-grid");
    (extras().scratch || []).forEach(function (c, i) {
      var b = el("button", "scratch-tile" + (isOpened(c) ? " done" : ""));
      b.appendChild(el("span", "st-icon", isOpened(c) ? "✨" : "🪙"));
      b.appendChild(el("span", "st-label", c.title || "Card " + (i + 1)));
      on(b, "click", function () { openScratch(c); });
      grid.appendChild(b);
    });
    shell.body.appendChild(grid);
    openScreen(shell.node);
  }

  function openScratch(c) {
    var shell = appShell(c.title || "Scratch me", "scratch-one");
    var card = el("div", "scratch-card");
    var under = el("div", "scratch-under");
    if (c.image_url) { var img = el("img"); img.src = c.image_url; img.alt = ""; under.appendChild(img); }
    if (c.body) under.appendChild(el("div", "su-text serif", c.body));
    card.appendChild(under);
    var hint = el("div", "scratch-hint", "Scratch with your finger ✨");
    shell.body.appendChild(card);
    shell.body.appendChild(hint);
    var back = el("button", "pill ghost", "← All cards");
    on(back, "click", openScratchList);
    shell.body.appendChild(back);
    openScreen(shell.node);

    if (isOpened(c)) { hint.textContent = ""; return; }
    var canvas = el("canvas", "scratch-cover");
    card.appendChild(canvas);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var rect = card.getBoundingClientRect();
    canvas.width = Math.floor(rect.width * dpr);
    canvas.height = Math.floor(rect.height * dpr);
    var ctx = canvas.getContext("2d");
    var g = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    g.addColorStop(0, "#d9d4d6"); g.addColorStop(0.5, "#f4eff1"); g.addColorStop(1, "#bdb6b9");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(122,46,69,0.55)";
    ctx.font = (22 * dpr) + "px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("❤ scratch me ❤", canvas.width / 2, canvas.height / 2);
    ctx.globalCompositeOperation = "destination-out";
    var down = false, revealed = false, strokes = 0, lastPt = null;
    function scratch(ev) {
      if (!down || revealed) return;
      var t = ev.touches ? ev.touches[0] : ev;
      var r = canvas.getBoundingClientRect();
      var x = (t.clientX - r.left) * dpr, y = (t.clientY - r.top) * dpr;
      ctx.beginPath();
      ctx.arc(x, y, 26 * dpr, 0, 6.283);
      ctx.fill();
      if (lastPt) {
        ctx.lineWidth = 52 * dpr; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(lastPt[0], lastPt[1]); ctx.lineTo(x, y); ctx.stroke();
      }
      lastPt = [x, y];
      if (++strokes % 12 === 0) check();
      if (ev.preventDefault) ev.preventDefault();
    }
    function check() {
      var data = ctx.getImageData(0, 0, canvas.width, canvas.height).data, clear = 0, n = 0;
      for (var i = 3; i < data.length; i += 4 * 64) { n++; if (data[i] === 0) clear++; }
      if (clear / n > 0.5) reveal();
    }
    function reveal() {
      revealed = true;
      canvas.classList.add("gone");
      hint.textContent = "";
      markOpened(c);
      C.confetti(4000);
      vibrate([40, 30, 80]);
    }
    if (window.PointerEvent) {
      on(canvas, "pointerdown", function (e) { down = true; lastPt = null; scratch(e); });
      on(canvas, "pointermove", scratch);
      on(canvas, "pointerup", function () { down = false; lastPt = null; if (!revealed) check(); });
      on(canvas, "pointerleave", function () { down = false; lastPt = null; });
    } else {
      on(canvas, "touchstart", function (e) { down = true; lastPt = null; scratch(e); });
      on(canvas, "touchmove", scratch);
      on(canvas, "touchend", function () { down = false; lastPt = null; if (!revealed) check(); });
    }
  }

  // ----------------------------------------------------------- timeline ---
  function datedPhotos() {
    return C.photos().filter(function (p) { return !!p.memory_date; })
      .sort(function (a, b) { return a.memory_date < b.memory_date ? -1 : a.memory_date > b.memory_date ? 1 : 0; });
  }
  function openTimeline() {
    var shell = appShell("Our story", "timeline-app");
    var list = datedPhotos();
    var line = el("div", "tl");
    list.forEach(function (p, i) {
      var item = el("div", "tl-item");
      item.appendChild(el("div", "tl-date", (i === 0 ? "Where it began · " : "") + C.prettyMemoryDate(p.memory_date)));
      var img = el("img", "tl-img");
      img.alt = "";
      img.setAttribute("loading", "lazy");
      img.src = p.url;
      item.appendChild(img);
      if (p.caption) item.appendChild(el("div", "tl-cap serif", p.caption));
      line.appendChild(item);
    });
    var end = el("div", "tl-item tl-end");
    end.appendChild(el("div", "tl-date", "And now"));
    end.appendChild(el("div", "tl-cap serif", "To many more chapters together ❤"));
    line.appendChild(end);
    shell.body.appendChild(line);
    openScreen(shell.node);
  }

  // ---------------------------------------------------------- wishes wall ---
  var wishesPlaying = false;
  function wishesKey() {
    var s = C.settings(), b = s && C.nextBirthday(s.birthday_date, C.now());
    return "frame.wishes." + (b ? b.turning : "x");
  }
  function isBirthday() {
    var s = C.settings();
    return !!(s && s.birthday_date && C.nextBirthday(s.birthday_date, C.now()).isToday);
  }
  function checkWishes(t) {
    var list = extras().wishes || [];
    if (wishesPlaying || !list.length || !C.feature("wishes") || !isBirthday()) return;
    if (t.h < 8 || screen || surpriseRunning || C.messageOpen() || C.isNight()) return;
    if (store.get(wishesKey()) === "1") return;
    openWishes({});
  }
  // Right after the midnight surprise (and the gift and song), play the wishes too.
  function wishesAfterSurprise() {
    var tries = 0;
    var iv = setInterval(function () {
      tries++;
      if (tries > 300 || wishesPlaying || store.get(wishesKey()) === "1") { clearInterval(iv); return; }
      if (screen || song || surpriseRunning || C.messageOpen()) return;
      clearInterval(iv);
      if ((extras().wishes || []).length && C.feature("wishes") && isBirthday()) openWishes({});
    }, 2000);
  }
  function openWishes(opts) {
    var list = extras().wishes || [];
    if (!list.length) { if (opts.demo) C.toast("No wishes yet. Share the link from the dashboard's Wishes page."); return; }
    if (!opts.demo) store.set(wishesKey(), "1");
    wishesPlaying = true;
    stopSong();
    var node = el("div", "xscreen wishes");
    var close = el("button", "xclose", "×");
    node.appendChild(close);
    var stage = el("div", "wish-stage");
    node.appendChild(stage);
    var count = el("div", "wish-count");
    node.appendChild(count);
    var i = -1, timer = null, audio = null;
    function stopAudio() { if (audio) { try { audio.pause(); } catch (e) { /* ignore */ } audio = null; } }
    function next() {
      clearTimeout(timer);
      stopAudio();
      i++;
      stage.innerHTML = "";
      if (i === 0) {
        var intro = el("div", "wish-intro");
        intro.appendChild(el("div", "wi-num serif", String(list.length)));
        intro.appendChild(el("div", "wi-text serif", list.length === 1 ? "birthday wish for you, " + C.name() : "birthday wishes for you, " + C.name()));
        intro.appendChild(el("div", "wi-sub", "from the people who love you ❤"));
        stage.appendChild(intro);
        C.confetti(5000);
        count.textContent = "";
        timer = setTimeout(next, 4500);
        return;
      }
      var w = list[i - 1];
      if (!w) { finish(); return; }
      var card = el("div", "wish-card");
      if (w.image_url) {
        var bg = el("div", "wish-bg");
        bg.style.backgroundImage = "url(\"" + w.image_url + "\")";
        card.appendChild(bg);
        var img = el("img", "wish-img");
        img.src = w.image_url;
        img.alt = "";
        card.appendChild(img);
      }
      var words = el("div", "wish-words" + (w.image_url ? " over" : ""));
      if (w.body) words.appendChild(el("div", "wish-body serif" + (w.body.length > 220 ? " long" : ""), w.body));
      if (w.audio_url) words.appendChild(el("div", "wish-note", "♪ voice note"));
      words.appendChild(el("div", "wish-from serif", "— " + w.name));
      card.appendChild(words);
      stage.appendChild(card);
      void card.offsetWidth;
      card.classList.add("in");
      count.textContent = i + " / " + list.length;
      // Long wishes get more time and scroll by themselves (about 25 characters a second).
      var readMs = Math.min(70000, Math.max(6000, 6000 + (w.body || "").length * (w.body && w.body.length > 400 ? 40 : 45)));
      if ((w.body || "").length <= 400) readMs = Math.min(16000, readMs);
      scrollWords(words, readMs);
      if (w.audio_url) {
        audio = new Audio();
        audio.src = w.audio_url;
        var a = audio, started = Date.now();
        a.onended = function () { if (audio === a) timer = setTimeout(next, Math.max(1500, readMs - (Date.now() - started))); };
        var p = a.play();
        if (p && p.catch) p.catch(function () { if (audio === a) timer = setTimeout(next, readMs); });
        timer = setTimeout(next, 180000); // safety
      } else {
        timer = setTimeout(next, readMs);
      }
      if (i < list.length) {
        var nx = list[i];
        if (nx && nx.image_url) C.preload(nx.image_url).catch(function () {});
      }
    }
    // If the words don't fit the screen, drift them upward so every line gets read.
    function scrollWords(words, ms) {
      setTimeout(function () {
        var extra = words.scrollHeight - words.clientHeight;
        if (extra <= 4) return;
        var start = Date.now(), from = 1500, run = Math.max(1000, ms - 3000);
        (function step() {
          if (!words.parentNode) return;
          var t = (Date.now() - start - from) / run;
          words.scrollTop = Math.max(0, Math.min(1, t)) * extra;
          if (t < 1) requestAnimationFrame(step);
        })();
      }, 400);
    }
    function finish() {
      stage.innerHTML = "";
      count.textContent = "";
      var end = el("div", "wish-intro");
      end.appendChild(el("div", "wi-text serif", "So many people love you, " + C.name() + " ❤"));
      end.appendChild(el("div", "wi-sub", "Happy birthday! — " + sender()));
      var again = el("button", "pill ghost", "Watch again");
      on(again, "click", function (e) { e.stopPropagation(); i = -1; next(); });
      end.appendChild(again);
      stage.appendChild(end);
      C.confetti(6000);
      timer = setTimeout(closeScreen, 20000);
    }
    on(stage, "click", function () { if (i >= 0 && i <= list.length) next(); });
    on(close, "click", closeScreen);
    openScreen(node, function () { clearTimeout(timer); stopAudio(); wishesPlaying = false; });
    next();
  }

  // ------------------------------------------------------ birthday week ---
  function adventDoors() { return extras().advent || []; }
  function adventVisible() {
    var doors = adventDoors();
    if (!doors.length || !C.feature("advent")) return false;
    var last = C.parseDate(doors[doors.length - 1].date), t = C.fday(C.now());
    return C.dayNo(t.y, t.m, t.d) <= C.dayNo(last.y, last.m, last.d) + 1;
  }
  function adventBadge() {
    return adventDoors().some(function (d) { return d.unlocked && !isOpened(d); });
  }
  // The home-screen door: shows today's day of the birthday week and opens the doors.
  function updateDayButton() {
    var btn = $("day-btn"), doors = adventDoors(), n = 0;
    doors.forEach(function (d, i) { if (d.unlocked) n = i + 1; });
    btn.hidden = !(C.feature("advent") && n > 0 && adventVisible()) || C.messageOpen() || !!screen;
    if (btn.hidden) return;
    btn.querySelector(".num").textContent = String(n);
    btn.querySelector(".dot").hidden = !adventBadge();
    btn.setAttribute("aria-label", "Day " + n + " of " + doors.length);
  }
  on($("day-btn"), "click", function () { openAdvent(); });
  var DOOR_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function openAdvent() {
    var shell = appShell("Birthday week", "advent-app");
    var s = C.settings(), b = s && C.nextBirthday(s.birthday_date, C.now());
    shell.body.appendChild(el("div", "advent-sub", b && !b.isToday ? b.days + (b.days === 1 ? " sleep" : " sleeps") + " until your birthday 🎂" : "Happy birthday ❤"));
    var grid = el("div", "doors");
    adventDoors().forEach(function (d, i) {
      var dt = C.parseDate(d.date);
      var cls = "door" + (!d.unlocked ? " locked" : isOpened(d) ? " opened" : " ready");
      var door = el("button", cls);
      door.appendChild(el("span", "door-num serif", String(i + 1)));
      door.appendChild(el("span", "door-date", dt.d + " " + DOOR_MONTHS[dt.m - 1]));
      door.appendChild(el("span", "door-state", !d.unlocked ? "🔒" : isOpened(d) ? "❤" : "open me"));
      on(door, "click", function () {
        if (!d.unlocked) { C.toast("This door opens on " + dt.d + " " + DOOR_MONTHS[dt.m - 1] + " at 6 AM ✨"); vibrate(20); return; }
        if (isOpened(d)) { readDoor(d, i); return; }
        door.classList.add("swing");
        vibrate(40);
        setTimeout(function () { markOpened(d); C.confetti(2500); readDoor(d, i); }, 900);
      });
      grid.appendChild(door);
    });
    shell.body.appendChild(grid);
    openScreen(shell.node);
  }
  function readDoor(d, i) {
    var shell = appShell("Day " + (i + 1) + (d.title ? " · " + d.title : ""), "paper");
    if (d.image_url) { var img = el("img", "paper-img"); img.src = d.image_url; img.alt = ""; shell.body.appendChild(img); }
    if (d.body) shell.body.appendChild(el("div", "paper-text serif", d.body));
    var audio = null;
    if (d.audio_url) {
      var bt = el("button", "pill", "▶ Play voice note");
      on(bt, "click", function () {
        if (audio && !audio.paused) { audio.pause(); bt.textContent = "▶ Play"; return; }
        if (!audio) { audio = new Audio(); audio.src = d.audio_url; audio.onended = function () { bt.textContent = "▶ Play again"; }; }
        audio.play(); bt.textContent = "❚❚ Pause";
      });
      shell.body.appendChild(bt);
    }
    shell.body.appendChild(el("div", "paper-sign serif", "— " + sender()));
    var back = el("button", "pill ghost", "← All doors");
    on(back, "click", openAdvent);
    shell.body.appendChild(back);
    openScreen(shell.node, function () { if (audio) audio.pause(); });
  }

  // ------------------------------------------------------------ bedtime ---
  var bedtimeBtn = el("button", "bedtime-btn", "");
  bedtimeBtn.hidden = true;
  $("night").appendChild(bedtimeBtn);
  var bedtimeAudio = null, bedtimeIdx = +(store.get("frame.bedtimeIdx") || 0);
  function bedtimeList() { return C.feature("bedtime") ? (extras().bedtime || []) : []; }
  function renderBedtime() {
    var list = bedtimeList();
    bedtimeBtn.hidden = !list.length;
    bedtimeBtn.textContent = bedtimeAudio ? "❚❚  sweet dreams…" : "🌙  Goodnight from " + sender();
  }
  function stopBedtime() {
    if (bedtimeAudio) { try { bedtimeAudio.pause(); } catch (e) { /* ignore */ } }
    bedtimeAudio = null;
    renderBedtime();
  }
  on(bedtimeBtn, "click", function (e) {
    e.stopPropagation(); // don't wake the screen
    if (bedtimeAudio) { stopBedtime(); return; }
    var list = bedtimeList();
    if (!list.length) return;
    var clip = list[bedtimeIdx % list.length];
    bedtimeIdx = (bedtimeIdx + 1) % list.length;
    store.set("frame.bedtimeIdx", String(bedtimeIdx));
    stopSong();
    var a = new Audio();
    a.src = clip.audio_url;
    a.volume = 0.8;
    a.onended = stopBedtime;
    a.onerror = stopBedtime;
    bedtimeAudio = a;
    var p = a.play();
    if (p && p.catch) p.catch(stopBedtime);
    renderBedtime();
  });

  // ------------------------------------------------------------- selfie ---
  function canSelfie() {
    return C.feature("selfie") && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }
  function openSelfie() {
    var shell = appShell("A selfie for " + sender(), "selfie-app");
    var box = el("div", "selfie-box");
    var video = el("video", "selfie-video");
    video.setAttribute("playsinline", "");
    video.muted = true;
    box.appendChild(video);
    var shot = el("img", "selfie-shot");
    shot.hidden = true;
    shot.alt = "";
    box.appendChild(shot);
    var count = el("div", "selfie-count serif");
    box.appendChild(count);
    shell.body.appendChild(box);
    var row = el("div", "selfie-row");
    var take = el("button", "pill", "📸 Take photo");
    var retake = el("button", "pill ghost", "Retake");
    var send = el("button", "pill", "Send ❤");
    retake.hidden = true;
    send.hidden = true;
    row.appendChild(take); row.appendChild(retake); row.appendChild(send);
    shell.body.appendChild(row);
    var note = el("div", "selfie-note", "");
    shell.body.appendChild(note);
    var stream = null, dataUrl = null, timers = [];
    function stopCam() { if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; } }
    function startCam() {
      note.textContent = "Starting the camera…";
      navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false })
        .then(function (s) {
          stream = s;
          video.srcObject = s;
          var p = video.play();
          if (p && p.catch) p.catch(function () {});
          note.textContent = "";
        }, function () {
          note.textContent = "The camera isn't available. On the frame, update the Tulika OS app and allow the camera.";
          take.hidden = true;
        });
    }
    function capture() {
      var w = video.videoWidth, h = video.videoHeight;
      if (!w || !h) return;
      var scale = Math.min(1, 1080 / Math.max(w, h));
      var c = document.createElement("canvas");
      c.width = Math.round(w * scale); c.height = Math.round(h * scale);
      var ctx = c.getContext("2d");
      ctx.translate(c.width, 0); ctx.scale(-1, 1); // match the mirrored preview
      ctx.drawImage(video, 0, 0, c.width, c.height);
      dataUrl = c.toDataURL("image/jpeg", 0.85);
      shot.src = dataUrl;
      shot.hidden = false;
      video.hidden = true;
      box.classList.add("flash");
      setTimeout(function () { box.classList.remove("flash"); }, 400);
      take.hidden = true; retake.hidden = false; send.hidden = false;
      stopCam();
    }
    on(take, "click", function () {
      take.disabled = true;
      var n = 3;
      (function step() {
        if (n === 0) { count.textContent = ""; take.disabled = false; capture(); return; }
        count.textContent = String(n--);
        vibrate(20);
        timers.push(setTimeout(step, 800));
      })();
    });
    on(retake, "click", function () {
      dataUrl = null; shot.hidden = true; video.hidden = false;
      take.hidden = false; retake.hidden = true; send.hidden = true; note.textContent = "";
      startCam();
    });
    on(send, "click", function () {
      if (!dataUrl) return;
      if (demo || C.testing()) { note.textContent = (demo ? "Demo" : "Test") + ": not sent."; return; }
      send.disabled = true; retake.disabled = true;
      note.textContent = "Sending…";
      C.api("/api/frame/selfie", { method: "POST", json: { image: dataUrl } }).then(function (res) {
        if (!res.ok) throw new Error(String(res.status));
        note.textContent = "Sent to " + sender() + " ❤";
        C.floatHearts();
        timers.push(setTimeout(closeScreen, 2200));
      }).catch(function () {
        send.disabled = false; retake.disabled = false;
        note.textContent = C.isOnline() ? "Couldn't send it. Try again?" : "No internet right now. Try again when Wi-Fi is back.";
      });
    });
    openScreen(shell.node, function () { stopCam(); timers.forEach(clearTimeout); });
    startCam();
  }

  // -------------------------------------------------------------- wiring ---
  C.on("state", function () {
    refreshDrone();
    prepareDrone();
    renderBedtime();
    checkEvents();
    renderWeather();
    updateGiftButton();
    updateAppsButton();
    updateDayButton();
  });
  C.on("tick", function (t) {
    checkSurprise();
    checkMorning(t);
    checkSong(t);
    checkWishes(t);
    if (bedtimeAudio && !C.isNight()) stopBedtime();
    renderMoon();
    if (t.min % 5 === 0) updateGiftButton();
    updateAppsButton();
    updateDayButton();
  });
  C.on("banner", function () {
    var x = extras();
    if (C.feature("surprise") && (x.reasons || []).length && !surpriseRunning && !screen) startSurprise({ countdown: false, demo: true });
    else if (x.gift && !isOpened(x.gift) && C.feature("gift")) openGift({});
  });

  // First paint with whatever state frame.js already has (from cache or the first poll).
  if (C.state()) { refreshDrone(); renderWeather(); updateGiftButton(); updateAppsButton(); checkEvents(); renderBedtime(); }
  renderMoon();

  if (demo) {
    setTimeout(function () {
      if (demo === "drone") openDrone();
      else if (demo === "surprise") startSurprise({ countdown: true, demo: true });
      else if (demo === "gift") openGift({ demo: true });
      else if (demo === "hug") playHug("hug", "demo");
      else if (demo === "kiss") playHug("kiss", "");
      else if (demo === "morning") showMorning(extras().morning || { body: "Good morning, sunshine. Today is yours ☀" }, true);
      else if (demo === "apps") openApps();
      else if (demo === "quiz") openQuiz();
      else if (demo === "game") openGame();
      else if (demo === "timeline") openTimeline();
      else if (demo === "letters") openLetters();
      else if (demo === "scratch") openScratchList();
      else if (demo === "question") openQuestion();
      else if (demo === "wishes") openWishes({ demo: true });
      else if (demo === "advent") openAdvent();
      else if (demo === "selfie") openSelfie();
    }, 2500);
  }
})();
