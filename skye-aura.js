// Skye aura: three one-shot effects and a full-screen mode, each with its own switch. The living castle is in skye.js, the ink in skye-ink.js.

// Skye song entrance: when a new song stays on, a wave of its light leaves the player's cover and its title appears like a film's.
// On/off: profile menu > "Song entrance" (localStorage skye:no-arrive, "1" = off).
(function skyeArrive() {
  const P = window.Spicetify?.Player;
  if (!P?.origin?._state || !P.addEventListener || !Spicetify.Menu || !document.body) return setTimeout(skyeArrive, 300);

  const OFF = "skye:no-arrive", STAY = 700, LONG = 2800;
  const GLIDE = "cubic-bezier(.16, 1, .3, 1)";
  let off = localStorage.getItem(OFF) === "1";
  const has = (name) => document.body.classList.contains(name);
  const shown = (sel) => [...document.querySelectorAll(sel)].some((el) => !el.closest(".skye-ghost") && el.checkVisibility());
  const typing = () => !!document.activeElement?.matches("textarea, [contenteditable=''], [contenteditable='true'], input:not([type='range'], [type='checkbox'], [type='radio'], [type='button'])");
  const welcome = () => !off && !document.hidden && !has("skye-away") && !has("skye-still") && !has("skye-cathedral") && !document.fullscreenElement && !typing()
    && !shown("[role='dialog'], dialog[open], .GenericModal, #skye-sync, .main-contextMenu-menu, #context-menu ul, [data-encore-id='popover']");

  // ---- the title, cut into letters ----
  const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/, STRONG = /\p{L}/u;
  const JOINED = /[\u0600-\u109f\u1780-\u18af\ufb50-\ufdff\ufe70-\ufefc]/; // letters that change shape beside each other stay in whole words
  const isRtl = (s) => RTL.test(s.match(STRONG)?.[0] ?? "");
  const lang = (s) => (/[\u3040-\u30ff]/.test(s) ? "ja" : /[\u1100-\u11ff\uac00-\ud7af]/.test(s) ? "ko" : /\p{Script=Han}/u.test(s) ? "zh" : /[\u0600-\u08ff]/.test(s) ? "ar" : "");
  const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const pen = document.createElement("canvas").getContext("2d");
  const setTitle = (box, text, W, H) => {
    // a run written against the title's direction ("Love Song" in an Arabic title) must stay one piece, or its words swap places
    const rtl = isRtl(text), words = [];
    for (const w of text.split(/\s+/).filter(Boolean)) {
      const against = STRONG.test(w) && isRtl(w) !== rtl;
      if (against && words.at(-1)?.against) words.at(-1).text += ` ${w}`; else words.push({ text: w, against });
    }
    const cut = text.length <= 48 && !JOINED.test(text); // longer: whole words, so there are never too many pieces to draw
    const loose = /^(ja|zh)$/.test(box.lang); // no spaces to break at
    pen.font = `500 100px ${getComputedStyle(box).fontFamily}`;
    const wide = (s) => pen.measureText(s).width, all = wide(text), widest = loose ? 100 : Math.max(...words.map((w) => wide(w.text)));
    const most = Math.min(W * 0.14, H * 0.24, 150) * (/^(ja|ko|zh)$/.test(box.lang) ? 0.74 : 1); // these fill their whole square
    let size = Math.min(most, W * 95 / all);
    if (size < most * 0.72) size = Math.min(most * 0.8, W * 95 / widest, W * 170 / all); // two lines
    box.style.fontSize = `${Math.max(30, size)}px`;
    const bits = [];
    const add = (to, s, kern) => {
      const el = document.createElement("span"), light = document.createElement("i");
      el.textContent = light.textContent = s;
      if (kern) el.style.marginInlineStart = `${kern / 100}em`;
      el.append(light); to.append(el); bits.push(el);
    };
    for (const [n, { text: word }] of words.entries()) {
      if (n) box.append(" ");
      if (!cut) { add(box, word, 0); bits.at(-1).dir = "auto"; continue; }
      let to = box, before = "";
      if (!loose) { to = document.createElement("span"); to.dir = "auto"; box.append(to); }
      for (const { segment: s } of letters.segment(word)) { // boxes lose the font's kerning, so put it back
        add(to, s, before ? wide(before + s) - wide(before) - wide(s) : 0);
        before = s;
      }
    }
    return bits;
  };

  // ---- the light: one small picture, drawn once and stretched, so the wave costs the same however large it gets ----
  const drawLight = (canvas, style) => {
    const rgb = (name) => style.getPropertyValue(name).split(",").map(Number), N = canvas.width = canvas.height = 256, angelic = has("skye-angelic");
    const tail = rgb("--skye-accent-rgb"), front = angelic ? rgb("--skye-bg-rgb") : tail;
    const g = canvas.getContext("2d"), pic = g.createImageData(N, N), seed = Math.random() * 6;
    for (let i = 0; i < N * N; i++) {
      const x = (i % N) - N / 2 + 0.5, y = Math.floor(i / N) - N / 2 + 0.5, r = Math.hypot(x, y) / (N / 2), a = Math.atan2(y, x);
      const ray = 0.72 + 0.16 * Math.sin(a * 7 + seed) + 0.12 * Math.sin(a * 17 - seed * 2); // uneven, as light through a window; an even ring looks like a button ripple
      const edge = r < 0.74 ? Math.exp(-(((r - 0.74) / 0.24) ** 2)) : Math.exp(-(((r - 0.74) / 0.1) ** 2));
      const glow = (edge * ray + 0.16 * Math.max(0, 1 - r)) * Math.min(1, Math.max(0, (1 - r) * 12));
      const mix = Math.min(1, Math.max(0, (r - 0.55) / 0.2));
      for (let k = 0; k < 3; k++) pic.data[i * 4 + k] = tail[k] + (front[k] - tail[k]) * mix;
      pic.data[i * 4 + 3] = glow * 255 + Math.random() - 0.5;
    }
    g.putImageData(pic, 0, 0);
  };

  let card = null, ink = null;
  const leave = () => { // cut short: the next song, or the user started typing
    const old = card;
    card = null;
    if (!old) return;
    ink?.cancel();
    for (const el of old) el.animate({ opacity: [1, 0] }, { duration: 220, fill: "forwards" });
    setTimeout(() => old.forEach((el) => el.remove()), 230); // not onfinish: a covered window may never report it
  };
  const arrive = (item) => {
    leave();
    const m = item.metadata ?? {}, main = document.querySelector(".Root__main-view")?.getBoundingClientRect();
    const full = String(m.title || item.name || "").trim();
    const title = full.replace(/\s*[([](feat|ft|with)\b[^)\]]*[)\]]/gi, "").replace(/\s+-\s+[^-]*\bremaster(ed)?\b.*$/i, "").trim() || full;
    if (!main?.width || !title) return;
    const at = [...document.querySelectorAll(".Root__now-playing-bar .main-coverSlotCollapsed-container")].map((el) => el.getBoundingClientRect()).find((r) => r.width)
      ?? { left: 24, top: innerHeight - 70, width: 56, height: 56 };
    const x = at.left + at.width / 2, y = at.top + at.height / 2, reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

    const [room, layer] = card = ["skye-arrive skye-arrive-light", "skye-arrive"].map((name) => {
      const el = document.createElement("div");
      el.className = name;
      el.setAttribute("aria-hidden", "true"); // the player already names the song
      document.body.append(el);
      return el;
    }), mine = card;
    const wave = document.createElement("canvas");
    wave.style.cssText = `left:${x}px;top:${y}px`;
    room.append(wave);
    drawLight(wave, getComputedStyle(document.body));
    wave.animate({ scale: [0.2, reach * 1.45 / 128] }, { duration: 1900, easing: "cubic-bezier(.3, .3, .4, 1)", fill: "both" });
    const bright = has("skye-angelic") ? 0.9 : 0.8;
    wave.animate({ opacity: [0, bright, bright * 0.7, 0], offset: [0, 0.12, 0.5, 1] }, { duration: 1900, fill: "both" });

    if (!shown(".lyrics-lyricsContainer-LyricsContainer, #lyrics-cinema, .Root__cinema-view")) { // there the words come first and the cover card names the song
      const box = document.createElement("div"), h = document.createElement("div"), by = document.createElement("div"), W = main.width - 80;
      box.className = "skye-arrive-card"; h.className = "skye-arrive-title"; by.className = "skye-arrive-by";
      box.dir = isRtl(title) ? "rtl" : "ltr";
      h.lang = lang(title);
      by.textContent = item.artists?.map((a) => a.name).filter(Boolean).join(", ") || m.artist_name || "";
      // low in the room, on the cover's side: the page's own title is at the top
      box.style.cssText = `left:${main.left + 40}px;bottom:${innerHeight - main.bottom + 34}px;width:${W}px`;
      box.append(h, by); layer.append(box);
      const bits = setTitle(h, title, W, main.height), step = Math.min(55, 620 / bits.length);
      box.animate({ opacity: [0, 1, 1, 0], offset: [0, 0.16, 0.8, 1] }, { duration: LONG, easing: "ease-in-out", fill: "both" });
      for (const [i, el] of bits.entries()) {
        const delay = 200 + i * step, out = 2000 + Math.random() * 420 - delay; // they come in order and go like embers, in none
        el.animate({ opacity: [0, 1], translate: ["0 .2em", "0 0"] }, { duration: 850, delay, easing: GLIDE, fill: "backwards" });
        el.firstElementChild.animate({ opacity: [1, 0.9, 0], offset: [0, 0.25, 1] }, { duration: 1150, delay, easing: "ease-out", fill: "both" });
        el.animate({ opacity: [1, 0], translate: ["0 0", "0 -.08em"] }, { duration: 380, delay: delay + out, easing: "ease-in", fill: "forwards" });
      }
      by.animate({ opacity: [0, 1], translate: ["0 8px", "0 0"] }, { duration: 800, delay: 750, easing: GLIDE, fill: "both" });
      // a handwritten line would run through the title: it steps back meanwhile
      ink = document.getElementById("skye-ink")?.animate({ opacity: [1, 0.12, 0.12, 1], offset: [0, 0.12, 0.8, 1] }, LONG);
    }
    const watch = setInterval(() => { if (card === mine && !welcome()) leave(); if (card !== mine) clearInterval(watch); }, 250);
    setTimeout(() => { if (card === mine) card = null; mine.forEach((el) => el.remove()); }, LONG + 50);
  };

  // ---- when: only the song you stay on, never the one Spotify starts with ----
  let last = "", timer = 0;
  const reading = () => { try { return JSON.parse(localStorage.getItem("skye:song-colour") || "{}").reading; } catch { return false; } };
  const meet = (uri, tries) => {
    const item = P.data?.item;
    if (item?.uri !== uri || !welcome()) return;
    if (reading() && tries) { timer = setTimeout(meet, 150, uri, tries - 1); return; } // skye.js is still looking at the cover: wait for its colour
    arrive(item);
  };
  const check = () => {
    const uri = P.data?.item?.uri;
    if (!uri || uri === last) return;
    const first = !last;
    last = uri;
    clearTimeout(timer);
    if (first) return;
    leave();
    if (!/^spotify:ad:/.test(uri)) timer = setTimeout(meet, STAY, uri, 8);
  };
  P.addEventListener("songchange", check);
  setInterval(check, 1000); // songchange can be missed while Spotify starts
  check();

  try {
    new Spicetify.Menu.Item("Song entrance", !off, (item) => {
      off = !off;
      localStorage.setItem(OFF, off ? "1" : "0");
      item.setState(!off);
      if (off) { clearTimeout(timer); leave(); }
    }).register();
  } catch (e) { console.warn("[skye] no entrance switch", e); }
})();

// Skye aura: touch. A candle that follows the pointer, a match struck on the play buttons, a ceremony for ratings.
// Covers are touch.css alone. Profile menu > "Candlelight"; localStorage "skye:touch" = "0" is off.
(function touch() {
  if (!window.Spicetify?.Player?.origin?._state || !Spicetify.Menu || !document.body) return setTimeout(touch, 300);
  const KEY = "skye:touch", body = document.body;
  const on = () => body.classList.contains("skye-touch");
  const quiet = () => !on() || document.hidden || body.classList.contains("skye-away") || body.classList.contains("skye-still");
  body.classList.toggle("skye-touch", localStorage.getItem(KEY) !== "0");
  try {
    new Spicetify.Menu.Item("Candlelight", on(), (item) => {
      const now = body.classList.toggle("skye-touch");
      localStorage.setItem(KEY, now ? "1" : "0");
      item.setState(now);
    }).register();
  } catch (e) { console.warn("[skye] touch menu", e); }

  // ---- the candle ----
  const candle = document.createElement("div");
  candle.id = "skye-candle";
  body.append(candle);
  let mx = 0, my = 0, x = 0, y = 0, last = 0, running = false;
  const step = () => {
    const now = performance.now(), k = 1 - Math.exp(-Math.min(.05, (now - last) / 1000) * 6.5);
    last = now;
    x += (mx - x) * k; y += (my - y) * k;
    running = Math.abs(mx - x) + Math.abs(my - y) > .5 && !quiet();
    candle.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    if (running) requestAnimationFrame(step);
  };
  addEventListener("pointermove", (e) => {
    if (quiet()) return;
    mx = e.clientX; my = e.clientY;
    if (!candle.classList.contains("lit")) { x = mx; y = my; candle.classList.add("lit"); } // lights where the hand is, never flies in
    if (!running) { running = true; last = performance.now(); requestAnimationFrame(step); }
  }, { passive: true });
  document.addEventListener("mouseleave", () => candle.classList.remove("lit"));

  // ---- one-shot lights: a box around a point, gone when its animation ends ----
  const light = (cls, cx, cy, w, h, frames, options) => {
    const el = document.createElement("div");
    el.className = cls;
    Object.assign(el.style, { left: `${cx - w / 2}px`, top: `${cy - h / 2}px`, width: `${w}px`, height: `${h}px` });
    body.append(el);
    el.animate(frames, options);
    setTimeout(() => el.remove(), (options.delay ?? 0) + options.duration + 20); // not onfinish: a covered window may never report it
    return el;
  };
  const middle = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

  // ---- the play buttons: a match is struck, or put out. Only for a hand on mouse or keys, so a new song never sets it off ----
  const BAR = '[data-testid="control-button-playpause"]', NOW = '#skye-now [data-do="play"]';
  const PLAY = `${BAR}, ${NOW}, :is(.main-actionBar-ActionBar, .main-topBar-container) :is(.main-playButton-PlayButton button, [data-testid="play-button"])`;
  let pressed = null, pressedAt = -1e9, was = Spicetify.Player.isPlaying();
  for (const type of ["pointerdown", "keydown"]) document.addEventListener(type, (e) => {
    pressed = e.target.closest?.(PLAY) ?? null;
    pressedAt = performance.now();
  }, { passive: true, capture: true });
  const strike = (e) => {
    const playing = Spicetify.Player.isPlaying(), changed = playing !== was;
    was = playing;
    const other = e === "song" && playing && pressed; // a page's button while something else was playing: only the song changes
    if (!(changed || other) || performance.now() - pressedAt > 2500 || quiet()) return;
    pressedAt = -1e9;
    let el = pressed?.isConnected ? pressed : document.querySelector(BAR);
    if (!el) return;
    if (!el.matches(`${BAR}, ${NOW}`)) el = el.firstElementChild ?? el; // on pages the visible plate is the span inside
    const [cx, cy] = middle(el), w = el.offsetWidth, h = el.offsetHeight;
    if (!w) return;
    if (!playing) return void light("skye-flare hollow", cx, cy, w * 5, w * 5, [{ opacity: .8, scale: .85 }, { opacity: 0, scale: .4 }], { duration: 750, easing: "cubic-bezier(.4, 0, .7, .4)" });
    light("skye-flare hollow", cx, cy, w * 6.6, w * 6.6, [
      { opacity: 0, scale: .25 }, { opacity: 1, scale: .72, offset: .07 }, { opacity: .5, scale: .66, offset: .14 }, // catches, falters, takes
      { opacity: .95, scale: .92, offset: .27 }, { opacity: 0, scale: 1.08 }], { duration: 1500, easing: "ease-out" });
    light("skye-wave", cx, cy, w, h, [{ opacity: 0, scale: 1 }, { opacity: .9, scale: 1.12, offset: .08 }, { opacity: 0, scale: 2.5 }],
      { duration: 1400, delay: 90, easing: "cubic-bezier(.16, .8, .3, 1)" }).style.borderRadius = getComputedStyle(el).borderRadius;
  };
  Spicetify.Player.addEventListener("onplaypause", () => strike());
  Spicetify.Player.addEventListener("songchange", () => strike("song"));

  // ---- a rating: the stars catch light one after another; five of them light the air around them ----
  // capture: the stars in song rows keep their clicks to themselves
  document.addEventListener("click", (e) => {
    const star = e.target.closest?.(".skye-stars button");
    if (!star || quiet() || star.getAttribute("aria-pressed") === "true") return; // the same star again clears the rating
    const all = [...star.parentElement.children], n = all.indexOf(star) + 1, full = n === 5, gap = full ? 110 : 60;
    all.slice(0, n).forEach((b, i) => {
      const delay = i * gap, [cx, cy] = middle(b);
      b.firstElementChild.animate([{ scale: 1 }, { scale: full ? 1.5 : 1.22, offset: .3 }, { scale: 1 }], { duration: full ? 620 : 420, delay, easing: "ease-out" });
      light("skye-flare", cx, cy, full ? 64 : 38, full ? 64 : 38, [{ opacity: 0, scale: .3 }, { opacity: full ? 1 : .7, scale: 1, offset: .25 }, { opacity: 0, scale: .8 }], { duration: full ? 900 : 550, delay, easing: "ease-out" });
    });
    if (!full) return;
    const [cx, cy] = middle(star.parentElement);
    light("skye-flare", cx, cy, 340, 150, [{ opacity: 0, scale: .4 }, { opacity: .75, scale: .9, offset: .3 }, { opacity: 0, scale: 1.1 }], { duration: 1500, delay: 5 * gap - 60, easing: "ease-out" });
  }, true);
})();

// Skye cathedral mode: the interface sinks away and only the scene, the cover in its window, the title and the sung line stay.
// Entry: button in the player, or profile menu > "Cathedral after 3 minutes idle" (skye:cathedral-idle, "1" = on, off by default).
// Everything that hides the interface hangs on two classes on <body>; leave() takes them off before it does anything else.
(function skyeStage() {
  const P = window.Spicetify?.Player;
  if (!P?.origin?._state || !P.getProgress || !Spicetify.Playbar || !Spicetify.Platform?.History || !document.body) return setTimeout(skyeStage, 300);

  const IDLE = "skye:cathedral-idle", MOVE = 800, SHOW = 2500, IDLE_MS = 180000;
  const body = document.body, has = (c) => body.classList.contains(c);
  const calm = () => has("skye-still") || has("skye-away") || document.hidden; // change without motion
  const icon = (n) => `<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">${Spicetify.SVGIcons?.[n] || ""}</svg>`;
  const EXIT = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>';
  // one window per world, drawn in the same 100-wide box as the clip-paths in stage.css
  const FOIL = [[0, -7], [7, 0], [0, 7], [-7, 0]].map(([x, y]) => `<circle cx="${50 + x}" cy="${35 + y}" r="6.5"/>`).join("");
  const LANCET = "M1.5 173.5V86.6C1.5 50 20 18 50 1.7C80 18 98.5 50 98.5 86.6V173.5Z", ROUND = "M1.5 145.5V50A48.5 48.5 0 0 1 98.5 50V145.5Z";
  const RAYS = [30, 60, 90, 120, 150].map((d) => { const c = Math.cos(d * Math.PI / 180), s = Math.sin(d * Math.PI / 180); return `M${(50 - 19 * c).toFixed(1)} ${(52 - 19 * s).toFixed(1)}L${(50 - 47 * c).toFixed(1)} ${(52 - 47 * s).toFixed(1)}`; }).join("");
  const tracery = (cls, box, frame, d, more) => `<svg class="${cls}" viewBox="0 0 100 ${box}" preserveAspectRatio="none" fill="none" aria-hidden="true">
    <g class="stone"><path class="frame" d="${frame}"/><path d="${d}"/>${more}</g><g class="edge"><path d="${frame}"/><path d="${d}"/>${more}</g></svg>`;

  const stage = document.createElement("div");
  stage.id = "skye-stage";
  stage.tabIndex = -1;
  for (const [k, v] of [["role", "dialog"], ["aria-modal", "true"], ["aria-label", "Cathedral mode. Press Escape to leave"]]) stage.setAttribute(k, v);
  stage.innerHTML = `<div class="veil"></div><time></time>
    <div class="hall"><div class="nave">
      <div class="glow"></div><div class="floor"></div>
      <div class="window"><canvas width="240" height="420"></canvas><div class="tint"></div><img alt="" draggable="false"></div>
      ${tracery("gothic", 175, LANCET, "M2 81H98M7 81C7 66 15 51 28.5 43C42 51 50 66 50 81C50 66 58 51 71.5 43C85 51 93 66 93 81", `<circle cx="50" cy="35" r="16.5"/>${FOIL}`)}
      ${tracery("round", 147, ROUND, `M2 53H98M31 52A19 19 0 0 1 69 52${RAYS}`, "")}
    </div>
    <div class="words"><h2 dir="auto"></h2><p class="by" dir="auto"></p><p class="line" dir="auto"></p></div>
    <div class="run"><i></i></div>
    <div class="keys"><button type="button" data-do="back" aria-label="Previous" title="Previous">${icon("skip-back")}</button><button type="button" data-do="play"></button><button type="button" data-do="next" aria-label="Next" title="Next">${icon("skip-forward")}</button><button type="button" data-do="leave" title="Leave (Esc)">${EXIT}<span>Leave</span></button></div></div>`;
  const [time, glass, art, title, by, line, run, play] = ["time", "canvas", "img", "h2", ".by", ".line", ".run i", '[data-do="play"]'].map((q) => stage.querySelector(q));

  // ---- the song ----
  let open = false, song = "", lines = null, shown = null, second = -1, minute = "", awakeAt = 0, path = "", every = 0, deep = 0, gone = 0, back = null;
  const cover = (item) => (item?.metadata?.image_xlarge_url || item?.metadata?.image_large_url || item?.metadata?.image_url || item?.album?.images?.[0]?.url || "").replace(/^spotify:image:/, "https://i.scdn.co/image/");
  const picture = (src) => new Promise((done) => {
    const img = new Image();
    img.onload = () => done(img); img.onerror = () => done(null);
    if (src) img.src = src; else done(null);
    setTimeout(done, 4000, null);
  });
  // the cover's own colours as leaded diamond panes: a tiny copy, blown up hard-edged and turned 45 degrees
  const leadGlass = (img) => {
    const g = glass.getContext("2d"), tiny = document.createElement("canvas"), t = tiny.getContext("2d"), N = 14, S = 26;
    tiny.width = tiny.height = N;
    t.filter = "brightness(1.7) saturate(1.25)"; // glass with light behind it
    if (img) t.drawImage(img, 0, 0, N, N); else { t.fillStyle = "#777"; t.fillRect(0, 0, N, N); }
    t.filter = "none";
    for (let i = 0; i < N * N; i++) { t.fillStyle = i * 7919 % 5 < 2 ? `rgba(255,255,255,${i * 31 % 7 / 22})` : `rgba(0,0,0,${i * 17 % 7 / 16})`; t.fillRect(i % N, Math.floor(i / N), 1, 1); } // no two panes alike
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.translate(120, 120); g.scale(.8, 1.2); g.rotate(Math.PI / 4); g.translate(-N * S / 2, -N * S / 2);
    g.drawImage(tiny, 0, 0, N * S, N * S);
    g.strokeStyle = "rgba(6,6,8,.8)"; g.lineWidth = 2.2; g.beginPath();
    for (let i = 0; i <= N; i++) { g.moveTo(i * S, 0); g.lineTo(i * S, N * S); g.moveTo(0, i * S); g.lineTo(N * S, i * S); }
    g.stroke();
  };
  // biggest title the box in stage.css has room for; once per song or window size
  const fit = () => {
    for (let f = 1; f > .3; f *= .94) {
      title.style.setProperty("--fit", f.toFixed(3));
      if (title.scrollHeight <= title.clientHeight + 1 && title.scrollWidth <= title.clientWidth + 1) break;
    }
  };
  const fill = async (first) => {
    const item = P.data?.item, m = item?.metadata ?? {}, uri = song = item?.uri || "", src = cover(item);
    lines = null; shown = null;
    if (/^spotify:track:/.test(uri)) window.skyeLyrics?.(item).catch(() => null).then((got) => { if (song === uri) { lines = got?.lines ?? null; sing(); } }) // found by skye-ink.js;
    if (!first) stage.classList.add("dim"); // the candle goes out, the new song lights it again
    const [img] = await Promise.all([picture(src), !first && !calm() && new Promise((r) => setTimeout(r, 380))]);
    if (song !== uri) return;
    leadGlass(img);
    art.hidden = !img;
    if (img) art.src = src;
    title.textContent = m.title || item?.name || "";
    by.textContent = item?.artists?.map((a) => a.name).filter(Boolean).join(", ") || m.artist_name || m.album_title || "";
    shown = null; second = -1;
    fit(); sing();
    stage.classList.remove("dim");
  };
  // the sung line; before the first one, and all through a song without synced lyrics, the record it comes from
  const sing = () => {
    if (!open || !title.textContent) return;
    const now = P.getProgress() + 200;
    let i = (lines?.length ?? 0) - 1;
    while (i >= 0 && lines[i].startTime > now) i--;
    if (i === shown) return;
    shown = i;
    const album = String(P.data?.item?.metadata?.album_title || P.data?.item?.album?.name || "").replace(/\s+-\s+(Single|EP)$/i, "");
    const text = i < 0 ? ([by.textContent, title.textContent].includes(album) ? "" : album) : String(lines[i].text || "").replace(/[♪♫]/g, "").trim();
    line.classList.toggle("album", i < 0);
    if (text === line.textContent) return;
    line.textContent = text;
    if (text && !calm()) line.animate({ opacity: [0, 1], translate: ["0 10px", "0 0"] }, { duration: 650, easing: "cubic-bezier(.16, 1, .3, 1)" });
  };
  const show = () => { awakeAt = Date.now(); stage.classList.add("awake"); };
  const showKeys = () => {
    const is = P.isPlaying() ? "pause" : "play";
    if (play.dataset.is === is) return;
    play.dataset.is = is; play.innerHTML = icon(is); play.title = play.ariaLabel = is === "play" ? "Play" : "Pause";
  };
  const clock = new Intl.DateTimeFormat([], { hour: "numeric", minute: "2-digit" });
  const cinema = () => document.querySelector(".Root__cinema-view")?.childElementCount > 0;
  const here = () => { const l = Spicetify.Platform.History.location; return `${l?.pathname}${l?.search ?? ""}`; };
  const tick = () => {
    try {
      // Spotify opened something, or rewrote <body>'s classes: never sit on top of that
      if (!stage.isConnected || !has("skye-cathedral") || here() !== path || cinema()) return leave();
      if (document.hidden) return;
      if (Date.now() - awakeAt > SHOW && !stage.querySelector(".keys :focus-visible")) stage.classList.remove("awake");
      const now = clock.format(Date.now());
      if (now !== minute) time.textContent = minute = now;
      showKeys();
      if ((P.data?.item?.uri || "") !== song) return void fill().catch(fail);
      const all = P.getDuration() || 0, at = Math.min(P.getProgress() || 0, all), s = Math.floor(at / 1000);
      if (s !== second) { second = s; run.style.transform = `scaleX(${all ? (at / all).toFixed(4) : 0})`; }
      sing();
    } catch (e) { fail(e); }
  };
  const fail = (e) => { leave(); console.warn("[skye] cathedral closed", e); };

  // ---- in and out ----
  const enter = () => {
    if (open) return;
    open = true;
    try {
      clearTimeout(gone);
      back = document.activeElement?.matches(":focus-visible") ? document.activeElement : null; // a mouse user must not find Space on this button afterwards
      path = here();
      body.append(stage);
      title.textContent = by.textContent = line.textContent = "";
      fill(true).catch(fail);
      tick0();
      void stage.offsetWidth; // start the move from the hidden state
      body.classList.add("skye-cathedral-move", "skye-cathedral");
      stage.focus({ preventScroll: true });
      deep = setTimeout(() => open && body.classList.add("skye-cathedral-deep"), calm() ? 0 : MOVE + 20); // now Spotify stops painting the interface
      every = setInterval(tick, 250);
      addEventListener("resize", fit);
      button.active = true;
    } catch (e) { fail(e); }
  };
  const tick0 = () => { show(); showKeys(); time.textContent = minute = clock.format(Date.now()); };
  const leave = () => {
    body.classList.remove("skye-cathedral-deep");
    if (!open) return body.classList.remove("skye-cathedral");
    open = false;
    clearTimeout(deep); clearInterval(every); removeEventListener("resize", fit);
    void body.offsetWidth; // visible again before it fades in
    body.classList.remove("skye-cathedral");
    song = ""; lastInput = Date.now();
    clearTimeout(gone);
    gone = setTimeout(() => { body.classList.remove("skye-cathedral-move"); stage.remove(); }, calm() ? 0 : MOVE + 20);
    if (back?.isConnected) back.focus({ preventScroll: true }); else stage.blur();
    button.active = false;
  };

  addEventListener("keydown", (e) => {
    if (!open) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); leave(); }
    else if (e.key === "Tab") show();
    else if (e.key === "?" || ((e.ctrlKey || e.metaKey) && /^[klf,]$/i.test(e.key))) leave(); // search and dialogs: Spotify needs its interface for these
  }, true);
  let sx = -1, sy = -1;
  stage.addEventListener("mousemove", (e) => { // Chrome also reports a move when only the page under a resting pointer changed
    if (e.screenX === sx && e.screenY === sy) return;
    const first = sx < 0; sx = e.screenX; sy = e.screenY;
    if (!first) { awakeAt = Date.now(); if (!stage.classList.contains("awake")) show(); }
  }, { passive: true });
  stage.addEventListener("click", (e) => {
    const b = e.target.closest("[data-do]");
    if (!b) return show();
    ({ back: () => P.back(), play: () => P.togglePlay(), next: () => P.next(), leave })[b.dataset.do]();
    show();
    if (open && e.detail) stage.focus({ preventScroll: true }); // after a mouse click Space must play and pause again, not press this button
  });
  // a page change always brings the interface back
  Spicetify.Platform.History.listen?.(() => { if (open) leave(); });

  const button = new Spicetify.Playbar.Button("Cathedral mode", '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M3 14.5V8.5C3 5.3 5 2.6 8 1c3 1.6 5 4.3 5 7.5v6zM8 6.5v8M3 9.5h10"/></svg>', () => (open ? leave() : enter()));
  button.element.classList.add("skye-stage-button");

  // ---- after 3 minutes without mouse or keys, while music plays ----
  let lastInput = Date.now(), watch = 0;
  const touched = () => { lastInput = Date.now(); };
  const IN = ["mousemove", "mousedown", "wheel", "keydown", "touchstart"];
  const idle = (on) => {
    clearInterval(watch); touched();
    for (const n of IN) (on ? addEventListener : removeEventListener)(n, touched, { passive: true, capture: true });
    if (on) watch = setInterval(() => {
      if (open || document.hidden || Date.now() - lastInput < IDLE_MS || !P.isPlaying() || cinema() || document.querySelector('[role="dialog"], [role="menu"], #skye-sync')) return;
      enter();
      stage.classList.remove("awake"); // nobody is at the mouse
    }, 5000);
  };
  idle(localStorage.getItem(IDLE) === "1");
  try {
    new Spicetify.Menu.Item("Cathedral after 3 minutes idle", localStorage.getItem(IDLE) === "1", (item) => {
      const on = localStorage.getItem(IDLE) !== "1";
      localStorage.setItem(IDLE, on ? "1" : "0");
      item.setState(on);
      idle(on);
    }).register();
  } catch (e) { console.warn("[skye] no cathedral switch", e); }
  window.skyeCathedral = { enter, leave }; // test hook
})();
