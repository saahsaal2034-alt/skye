// Skye theme companion: background layer + mouse parallax, "playing" state for the
// progress sheen, the castle lit in the colour of the current cover, and a cover card beside the lyrics.
// Only transform/opacity change per frame; the rAF loop sleeps once the layer settles.

// ---- startup watchdog ----
// Spicetify sometimes never finishes starting: Lyrics Plus then shows an empty "!" page and everything that
// needs the player waits forever. Reload once per Spotify launch if that happens, and note why in skye:boot.
(function skyeBoot() {
  const errors = [];
  const note = (e) => errors.length < 5 && errors.push(String(e?.stack || e?.message || e).slice(0, 300));
  const onError = (e) => note(e.error || e.message), onReject = (e) => note(e.reason);
  addEventListener("error", onError);
  addEventListener("unhandledrejection", onReject);
  const t0 = Date.now();
  const save = (state) => {
    removeEventListener("error", onError);
    removeEventListener("unhandledrejection", onReject);
    localStorage.setItem("skye:boot", JSON.stringify({
      state, at: new Date().toISOString(), ms: Date.now() - t0, react: !!window.Spicetify?.React,
      platform: !!window.Spicetify?.Platform?.History, player: !!window.Spicetify?.Player?.origin?._state, errors,
    }));
  };
  const check = () => {
    const ev = window.Spicetify?.Events?.webpackLoaded;
    // Spicetify drops the callback list once the event has fired
    if (ev && !ev.callbacks && Spicetify.Player?.origin?._state) return save("ready");
    if (Date.now() - t0 < 25000) return setTimeout(check, 500);
    const again = sessionStorage.getItem("skye:reloaded");
    save(again ? "stalled-twice" : "stalled-reloading");
    if (!again) { sessionStorage.setItem("skye:reloaded", "1"); location.reload(); }
    else window.Spicetify?.showNotification?.("Spicetify did not finish loading. Close and reopen Spotify.", true);
  };
  check();
})();

// ---- colour helpers (no Spotify needed) ----
const hsl = (h, s, l) => { // degrees, %, % -> [r, g, b]
  s /= 100; l /= 100;
  const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return [f(0), f(8), f(4)];
};
// cover pixels (rgba) -> { h, s } or null when there is no real colour. Pinks become blood red: no pink in this kingdom.
const pickColour = (px) => {
  const bins = new Float64Array(24), x = new Float64Array(24), y = new Float64Array(24);
  let all = 0; // light in the whole cover: colour is judged against it, so dark covers count as much as bright ones
  for (let i = 0; i < px.length; i += 4) {
    const [r, g, b] = [px[i] / 255, px[i + 1] / 255, px[i + 2] / 255], max = Math.max(r, g, b), c = max - Math.min(r, g, b);
    all += max * max;
    if (c < .035) continue;
    const h = 60 * (max === r ? ((g - b) / c + 6) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4), n = Math.floor(h / 15) % 24, w = c * c;
    bins[n] += w; x[n] += w * Math.cos(h * Math.PI / 180); y[n] += w * Math.sin(h * Math.PI / 180);
  }
  const near = (a, n) => a[n] + .6 * (a[(n + 1) % 24] + a[(n + 23) % 24]);
  let best = 0;
  for (let n = 1; n < 24; n++) if (near(bins, n) > near(bins, best)) best = n;
  const power = all ? Math.sqrt(near(bins, best) / all) : 0; // 0 grey .. 1 nothing but one pure colour
  if (power < .13) return null;
  let h = (Math.atan2(near(y, best), near(x, best)) * 180 / Math.PI + 360) % 360, s = Math.min(1, power * 1.7);
  if (h > 278 && h < 350) h = 354;
  if (h > 65 && h < 165) s *= .6; // green stone looks sick at full strength
  return { h: Math.round(h), s: +s.toFixed(2) };
};

(function skye() {
  // where the pictures are: beside Spotify's own files, or, installed from Marketplace, in the assets folder next to this script
  const from = document.currentScript?.src;
  skye.home ??= from && new URL(from).origin !== location.origin ? new URL("assets/", from).href : "";
  // only what the backdrop and the Gothic/Angelic button need; anything using the player goes in whenPlayer()
  if (!window.Spicetify?.Topbar?.Button || !document.body) {
    setTimeout(skye, 300);
    return;
  }
  // Player.origin._state does not exist for a moment at startup, and Player.isPlaying() throws without it
  const whenPlayer = (fn) => {
    if (Spicetify.Player?.addEventListener && Spicetify.Player.origin?._state) fn();
    else setTimeout(whenPlayer, 300, fn);
  };

  const MAX = 20;          // px of travel at the window edge
  // The theme's own animation switch (profile menu). It replaces Windows' "animation effects" setting,
  // which, when off, silently disabled every animation.
  const STILL = "skye:still";
  const isStill = () => document.body.classList.contains("skye-still");
  const isAngelic = () => document.body.classList.contains("skye-angelic");
  document.body.classList.toggle("skye-still", localStorage.getItem(STILL) === "1");
  whenPlayer(() => { try {
    new Spicetify.Menu.Item("Skye animations", !isStill(), (item) => {
      const still = document.body.classList.toggle("skye-still");
      localStorage.setItem(STILL, still ? "1" : "0");
      item.setState(!still);
    }).register();
  } catch (e) { console.warn("[skye] no menu switch", e); } });

  // ---- liquid glass switch (the glass itself is further down) ----
  const FLAT = "skye:flat";
  document.body.classList.toggle("skye-flat", localStorage.getItem(FLAT) === "1");
  whenPlayer(() => { try {
    new Spicetify.Menu.Item("Liquid glass", !document.body.classList.contains("skye-flat"), (item) => {
      const flat = document.body.classList.toggle("skye-flat");
      localStorage.setItem(FLAT, flat ? "1" : "0");
      item.setState(!flat);
    }).register();
  } catch (e) { console.warn("[skye] no glass switch", e); } });
  // ---- song colours switch: the castle, its glass and the accents take the cover's colour (Gothic only) ----
  const GREY = "skye:grey";
  let song = null; // { h: hue 0-360, s: strength 0-1 }, null for a black-and-white cover
  const isRed = () => song.h > 335 || song.h < 14; // light red is pink, so reds go darker instead
  const isLit = () => !!song && !isAngelic() && localStorage.getItem(GREY) !== "1";
  whenPlayer(() => { try {
    new Spicetify.Menu.Item("Song colours", localStorage.getItem(GREY) !== "1", (item) => {
      const grey = localStorage.getItem(GREY) !== "1";
      localStorage.setItem(GREY, grey ? "1" : "0");
      item.setState(!grey);
      glassReady?.(true);
    }).register();
  } catch (e) { console.warn("[skye] no colour switch", e); } });
  // ---- menus fade out: they are removed at once, so leave a copy where they stood ----
  const POPUP = ".main-contextMenu-menu, [data-encore-id='popover']";
  const spots = new WeakMap();
  const popupsIn = (n) => n.nodeType !== 1 ? [] : [...(n.matches(POPUP) ? [n] : []), ...n.querySelectorAll(POPUP)];
  new MutationObserver((records) => {
    if (isStill()) return;
    for (const r of records) {
      for (const n of r.addedNodes) for (const el of popupsIn(n)) if (!el.closest(".skye-ghost")) setTimeout(() => el.isConnected && spots.set(el, el.getBoundingClientRect()), 300);
      for (const n of r.removedNodes) for (const el of popupsIn(n)) {
        const at = spots.get(el);
        if (!at?.width || el.isConnected) continue;
        spots.delete(el);
        const ghost = el.cloneNode(true);
        ghost.classList.add("skye-ghost");
        ghost.setAttribute("aria-hidden", "true");
        ghost.inert = true;
        Object.assign(ghost.style, { left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px`, height: `${at.height}px` });
        document.body.append(ghost);
        setTimeout(() => ghost.remove(), 200);
      }
    }
  }).observe(document.body, { childList: true, subtree: true });

  // put a class on <body> for `ms`, restarting the CSS animations tied to it if it is already there
  const timers = {};
  const pulse = (cls, ms) => {
    clearTimeout(timers[cls]);
    document.body.classList.remove(cls);
    void document.body.offsetWidth;
    document.body.classList.add(cls);
    timers[cls] = setTimeout(() => document.body.classList.remove(cls), ms);
  };

  const bg = document.createElement("div");
  bg.id = "skye-bg";
  const dust = document.createElement("div");
  dust.id = "skye-dust";
  dust.append(document.createElement("i"), document.createElement("i"));
  document.body.prepend(bg, dust);
  document.body.classList.add("skye-has-bg");

  // ---- Gothic ⇄ Angelic toggle ----
  const KEY = "skye:mode";
  const ICON_MOON = `<span class="skye-ico skye-ico-moon"></span>`;
  const ICON_HALO = `<span class="skye-ico skye-ico-halo"></span>`;
  const fade = document.createElement("div");
  fade.id = "skye-fade";
  let glassReady = null; // set below: repaints the glass from the new backdrop
  const setMode = (angelic) => {
    document.body.classList.toggle("skye-angelic", angelic);
    document.documentElement.classList.toggle("skye-ivory", angelic); // the page behind <body>
    localStorage.setItem(KEY, angelic ? "angelic" : "gothic");
    btn.icon = angelic ? ICON_HALO : ICON_MOON;
    btn.label = angelic ? "Angelic · switch to Gothic" : "Gothic · switch to Angelic";
    glassReady?.();
  };
  const toggle = async () => {
    const toAngelic = !document.body.classList.contains("skye-angelic");
    if (isStill()) return setMode(toAngelic);
    if (document.startViewTransition) {
      const img = new Image(); img.crossOrigin = "anonymous"; // decode first, or the circle opens onto an empty backdrop
      img.src = `${skye.home}${toAngelic ? "angelic" : "gothic"}-bg.webp`;
      await Promise.race([img.decode().catch(() => {}), new Promise((r) => setTimeout(r, 500))]);
      const r = btn?.element?.getBoundingClientRect();
      const cx = r ? r.left + r.width / 2 : innerWidth / 2, cy = r ? r.top + r.height / 2 : 0;
      const far = Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy));
      const root = document.documentElement;
      root.classList.add("skye-flip");
      let swapped = false;
      const vt = document.startViewTransition(() => { swapped = true; setMode(toAngelic); });
      setTimeout(() => { if (!swapped) vt.skipTransition(); }, 800); // no frame drawn: still switch, just without the circle
      vt.ready.then(() => root.animate(
        { clipPath: [`circle(0 at ${cx}px ${cy}px)`, `circle(${far}px at ${cx}px ${cy}px)`] },
        { duration: 900, easing: "cubic-bezier(.65, 0, .35, 1)", pseudoElement: "::view-transition-new(root)" },
      )).catch(() => {});
      vt.finished.catch(() => {}).then(() => root.classList.remove("skye-flip"));
      return;
    }
    // cover the screen in the target mode's base colour, swap underneath, then reveal (opacity only)
    fade.style.background = toAngelic ? "#d6cbb7" : "#08080a";
    document.body.append(fade); // only while it is used: a sheet over the whole window slows every scroll
    void fade.offsetWidth;
    fade.classList.add("on");
    setTimeout(() => {
      setMode(toAngelic);
      requestAnimationFrame(() => setTimeout(() => { fade.classList.remove("on"); setTimeout(() => fade.remove(), 600); }, 60));
    }, 330);
  };
  const btn = new Spicetify.Topbar.Button("Gothic · switch to Angelic", ICON_MOON, toggle, false, true);
  btn.element?.classList.add("skye-toggle");
  setMode(localStorage.getItem(KEY) === "angelic");

  // ---- backdrop drift + liquid glass ----
  // One WebGL canvas behind the interface redraws the backdrop, bent, inside every piece of glass. A CSS
  // backdrop-filter per piece did the same job but cost more than half the frame rate in Spotify.
  const SHELF = "[data-testid='home-page'] section[data-shelf]";
  const GLASS = ".Root__globalNav .main-globalNav-navLink, .Root__globalNav .main-topBar-searchBar, .main-actionButtons-button," +
    ".main-userWidget-box, .main-nowPlayingBar-container, .main-actionBar-ActionBarRow, .main-nowPlayingView-section:not(.main-nowPlayingView-musicVideo)," +
    ".main-entityHeader-container:not(.main-entityHeader-withBackgroundImage, .main-entityHeader-contentFullBleed)," +
    "#skye-now, .view-homeShortcutsGrid-shortcut, .x-sortBox-sortDropdown, .x-filterBox-expandButton," +
    "[data-testid='playlist-toolbar'] [class*='button-primary__inner'], .main-yourLibraryX-listItem[aria-selected='true'] [data-encore-id='listRow']," + SHELF;
  const HOT = ".main-trackList-trackListRow, .main-card-cardContainer, .main-yourLibraryX-listItem [data-encore-id='listRow']"; // glass only while hovered
  const PANEL = ".Root__main-view, .Root__right-sidebar, .Root__nav-bar"; // scrolled glass must not leave its panel
  const ROOM = 28; // #skye-bg is this much larger than the window on each side
  const VERT = `#version 300 es
    in vec2 at; uniform vec4 rect; uniform vec2 size; out vec2 p;
    void main() { p = rect.xy + at * rect.zw; gl_Position = vec4(p / size * vec2(2, -2) + vec2(-1, 1), 0, 1); }`;
  const FRAG = `#version 300 es
    precision highp float;
    in vec2 p; out vec4 o;
    uniform vec4 rect, clip; uniform vec2 rad, size, mouse, shift; uniform vec3 tint, drop;
    uniform float alpha, dpr, lit, zoom, hover, light, raise, turn; uniform sampler2D pic, was;
    float box(vec2 q, vec2 h, float r) { vec2 a = abs(q) - h + r; return length(max(a, 0.)) + min(max(a.x, a.y), 0.) - r; }
    vec3 look(vec2 s) {
      vec2 c = size * .5, at = ((s - c - shift) / zoom + c + ${ROOM}.) / (size + ${2 * ROOM}.);
      vec3 now = textureLod(pic, at, 1.).rgb;
      return turn < 1. ? mix(textureLod(was, at, 1.).rgb, now, turn) : now;
    }
    void main() {
      vec2 h = rect.zw * .5, q = p - rect.xy - h;
      float r = min(rad.x, min(h.x, h.y)), d = box(q, h, r);
      float a = clamp(.5 - d * dpr, 0., 1.) * clamp(.5 - box(p - clip.xy - clip.zw * .5, clip.zw * .5, rad.y) * dpr, 0., 1.) * alpha;
      if (a <= 0.) discard;
      float bezel = min(36., min(h.x, h.y) * .84), rn = max(r, bezel);
      vec2 e = abs(q) - h + rn, n = (e.x > 0. && e.y > 0. ? normalize(e) : e.x > e.y ? vec2(1, 0) : vec2(0, 1)) * vec2(q.x < 0. ? -1. : 1., q.y < 0. ? -1. : 1.);
      float t = clamp(1. + d / bezel, 0., 1.), bend = (1. - sqrt(1. - t * t)) * bezel * 1.3;
      vec2 m = p - mouse, s = p - n * bend - m * .34 * hover * exp(-dot(m, m) / 3200.);          // rim, then the droplet under the pointer
      vec2 w = p - drop.xy; float l = length(w) + .001, f = l - drop.z * 520.;
      s += w / l * sin(f / 14.) * exp(-f * f / 2600.) * exp(-drop.z * 4.5) * 12. * step(drop.z, 1.2);   // the ring a click leaves
      vec2 split = n * bend * .13; vec3 c = vec3(0);
      for (int i = 0; i < 5; i++) {
        vec2 j = s + (i == 0 ? vec2(0) : i == 1 ? vec2(2, 1) : i == 2 ? vec2(-1, 2) : i == 3 ? vec2(-2, -1) : vec2(1, -2)) * 1.3;
        c += (bend < .01 ? look(j) : vec3(look(j - split).r, look(j).g, look(j + split).b)) * .2;
      }
      c = mix(vec3(dot(c, vec3(.299, .587, .114))), c, 1.2) * lit;
      float near = exp(-dot(m, m) / 52000.) * light;
      c += tint * (pow(t, 9.) * (.07 + near * max(dot(n, -m / (length(m) + .001)), 0.) * .7) + near * hover * .05);
      c = mix(c, tint, raise * (.06 + .42 * smoothstep(-1.7, -.5, d)));   // the gliding piece brings its own rim
      o = vec4(clamp(c, 0., 1.) * a, a);
    }`;
  const canvas = document.createElement("canvas");
  canvas.id = "skye-glass";
  bg.after(canvas); // under the dust
  const pictures = {};
  for (const mode of ["gothic", "angelic"]) {
    const img = pictures[mode] = new Image();
    img.onload = () => bake();
    img.crossOrigin = "anonymous"; // WebGL may only use pictures loaded this way
    img.src = `${skye.home}${mode}-bg.webp`;
  }
    // the backdrop exactly as user.css paints #skye-bg: picture, two veils, vignette. Keep the two in step.
  const paint = (w, h) => {
    const c = document.createElement("canvas"), g = c.getContext("2d"), light = isAngelic(), img = pictures[light ? "angelic" : "gothic"];
    c.width = w; c.height = h;
    const k = Math.max(w / img.naturalWidth, h / img.naturalHeight), iw = img.naturalWidth * k, ih = img.naturalHeight * k;
    g.drawImage(img, (w - iw) * .5, (h - ih) * (light ? .35 : .4), iw, ih);
    if (isLit()) { // recolour the stone and sky, then a light rising behind the castle
      const { h: hue, s } = song;
      g.globalCompositeOperation = "color"; g.globalAlpha = .6 + .3 * s;
      g.fillStyle = `hsl(${hue} ${16 + 24 * s}% 45%)`; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = "soft-light"; g.globalAlpha = .5 + .5 * s;
      const f = g.createRadialGradient(w * .62, h * .38, 0, w * .62, h * .38, w * .6);
      f.addColorStop(0, `hsl(${hue} ${30 + 40 * s}% 74%)`); f.addColorStop(.55, `hsl(${hue} ${20 + 25 * s}% 40%)`); f.addColorStop(1, `hsl(${hue} 30% 14%)`);
      g.fillStyle = f; g.fillRect(0, 0, w, h);
      if (isRed()) { g.globalCompositeOperation = "multiply"; g.globalAlpha = .4 + .35 * s; g.fillStyle = `hsl(${hue} 62% 38%)`; g.fillRect(0, 0, w, h); }
      g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    }
    const oval = (rx, ry, cy, stops) => {
      g.save();
      g.translate(w / 2, h * cy); g.scale(w * rx, h * ry);
      const f = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      for (const [at, colour] of stops) f.addColorStop(at, colour);
      g.fillStyle = f; g.fillRect(-9, -9, 18, 18);
      g.restore();
    };
    if (light) {
      g.fillStyle = "rgba(92,74,46,.16)"; g.fillRect(0, 0, w, h);
      oval(.55, .5, .6, [[0, "rgba(214,203,183,.5)"], [.7, "rgba(214,203,183,.2)"], [1, "rgba(214,203,183,0)"]]);
      oval(1.2, .95, .35, [[.55, "rgba(120,96,58,0)"], [1, "rgba(120,96,58,.3)"]]);
    } else {
      const f = g.createLinearGradient(0, 0, 0, h);
      f.addColorStop(0, "rgba(8,8,10,.32)"); f.addColorStop(.3, "rgba(8,8,10,.18)"); f.addColorStop(1, "rgba(8,8,10,.42)");
      g.fillStyle = f; g.fillRect(0, 0, w, h);
      oval(.6, .55, .58, [[0, "rgba(8,8,10,.46)"], [.7, "rgba(8,8,10,.3)"], [1, "rgba(8,8,10,.18)"]]);
      oval(1.15, .95, .4, [[.45, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,.7)"]]);
    }
    return c;
  };
  const pieces = new Map(); // element -> { r: corner radius, panel, shelf, hover: 0..1 }
  let gl = null, u = {}, baked = false, drawn = "";
  const startGl = () => {
    baked = false;
    gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, powerPreference: "high-performance" });
    if (!gl) return;
    const program = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(program, s);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn("[skye] glass off:", gl.getProgramInfoLog(program)); gl = null; return; }
    gl.useProgram(program);
    u = new Proxy({}, { get: (seen, name) => seen[name] ??= gl.getUniformLocation(program, name) });
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "at");
    gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const unit of [0, 1]) { // the backdrop now, and the one it is turning from
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    unit = 0;
  };
  let unit = 0, turn = 1, turnedAt = 0; // which texture holds the newest backdrop; how far the change to it has come, since when
  const TURN = .9; // seconds
  const relight = (soft) => { // accents, and the recoloured picture over the plain one
    const lit = isLit(), st = document.body.style;
    document.body.classList.toggle("skye-lit", lit);
    for (const [name, sat, l] of lit && isRed() ? [["button", 72, 50], ["button-active", 82, 64]] : [["button", 58, 74], ["button-active", 70, 86]]) {
      const c = lit && hsl(song.h, sat * (.35 + .65 * song.s), l);
      if (c) { st.setProperty(`--spice-${name}`, `rgb(${c})`); st.setProperty(`--spice-rgb-${name}`, c.join()); }
      else { st.removeProperty(`--spice-${name}`); st.removeProperty(`--spice-rgb-${name}`); }
    }
    const old = [...bg.children], pic = pictures[isAngelic() ? "angelic" : "gothic"].naturalWidth ? paint(innerWidth + 2 * ROOM, innerHeight + 2 * ROOM) : null;
    if (lit && pic) {
      bg.append(pic);
      if (soft) pic.animate({ opacity: [0, 1] }, TURN * 1000);
      setTimeout(() => old.forEach((c) => c.remove()), soft ? TURN * 1000 : 0);
    } else for (const c of old) {
      if (soft) c.animate({ opacity: [1, 0] }, { duration: TURN * 1000, fill: "forwards" }).onfinish = () => c.remove(); else c.remove();
    }
    return pic;
  };
  const bake = (change) => {
    const soft = change === true && !isStill() && !document.hidden, pic = relight(soft);
    if (!gl || !pic) return;
    const W = Math.round(innerWidth * devicePixelRatio), H = Math.round(innerHeight * devicePixelRatio);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; gl.viewport(0, 0, W, H); }
    if (soft && baked) unit = 1 - unit;
    turn = soft && baked ? 0 : 1; turnedAt = performance.now();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(u.pic, unit); gl.uniform1i(u.was, 1 - unit);
    baked = true;
    drawn = "";
    for (const el of pieces.keys()) measure(el); // corners can differ per mode
    if (soft) wake(TURN * 1000 + 100);
    draw();
  };
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); gl = null; });
  canvas.addEventListener("webglcontextrestored", () => { startGl(); bake(); });

  const radius = (el, part) => parseFloat(getComputedStyle(el, part).borderTopLeftRadius) || 0;
  const measure = (el) => {
    const shelf = el.matches(SHELF), r = radius(el, shelf ? "::before" : null), old = pieces.get(el);
    if (old) old.r = r; else pieces.set(el, { r, panel: el.closest(PANEL), shelf, hover: 0 });
  };
  const findGlass = () => {
    const now = new Set(document.querySelectorAll(GLASS));
    for (const [el, g] of pieces) if (!now.has(el)) pieces.delete(el);
    for (const el of now) if (!pieces.has(el)) measure(el);
  };

  let x = 0, y = 0, breath = 0, zoom = 1;                       // backdrop: shift, breathing
  let mx = -999, my = -999, px = -999, py = -999, vx = 0, vy = 0; // pointer, and the droplet that chases it on a spring
  let clickX = 0, clickY = 0, clickAt = -1e9, last = 0, awake = 0;
  let rest = 0, scrolled = -1e9, slow = 0, drift = 0;
  const wake = (ms = 900) => {
    awake = Math.max(awake, performance.now() + ms);
    if (rest) { clearTimeout(rest); rest = 0; requestAnimationFrame(tick); }
  };
  // The hovered song, card or library row: one piece of glass that slides and stretches from one to the next.
  // `off` is how far each edge (left, top, right, bottom) still is from its place, so scrolling doesn't disturb it.
  let hotEl = null, aim = false, placed = "";
  const glide = { el: null, on: 0, r: 0, off: [0, 0, 0, 0], v: [0, 0, 0, 0], k: [0, 0, 0, 0] };
  const kind = (el) => el.matches(".main-trackList-trackListRow") ? 1 : el.matches(".main-card-cardContainer") ? 2 : 3;
  const setHot = (el) => {
    if (el === hotEl) return;
    hotEl?.removeAttribute("data-skye-hot");
    hotEl = el;
    if (!el) return;
    el.setAttribute("data-skye-hot", "");
    const from = glide.el, slide = from?.isConnected && glide.on > .15 && kind(from) === kind(el) && from.closest(PANEL) === el.closest(PANEL);
    const a = slide && from.getBoundingClientRect(), b = slide && el.getBoundingClientRect();
    if (slide && Math.hypot(a.x - b.x, a.y - b.y) < 700) {
      const edges = ["left", "top", "right", "bottom"];
      glide.off = edges.map((e, i) => a[e] + glide.off[i] - b[e]);
      // the edge in front runs ahead, the one behind follows: that is the stretch
      glide.k = [0, 1, 2, 3].map((i) => (glide.off[i] < 0) === (i > 1) ? 620 : 250);
    } else { glide.off = [0, 0, 0, 0]; glide.v = [0, 0, 0, 0]; glide.on = 0; }
    glide.el = el; glide.r = radius(el);
  };
  // the space between two songs belongs to the nearer one, so the hover never drops out
  const under = (px, py) => document.elementFromPoint(px, py)?.closest(HOT) ?? null;
  const target = () => {
    const hit = document.elementFromPoint(mx, my);
    if (!hit?.closest(PANEL)) return null;
    const on = hit.closest(HOT);
    if (on) return on;
    for (const [ax, ay, reach] of [[0, 1, 40], [1, 0, 24]]) {
      let a = null, b = null, da = 99, db = 99;
      for (let d = 4; d <= reach && !(a && b); d += 4) {
        if (!a && (a = under(mx - ax * d, my - ay * d))) da = d;
        if (!b && (b = under(mx + ax * d, my + ay * d))) db = d;
      }
      if (a && b && kind(a) === kind(b)) return da <= db ? a : b;
    }
    return null;
  };
  const draw = () => {
    if (!gl || !baked) return;
    const flat = document.body.classList.contains("skye-flat"), still = isStill(), light = isAngelic(), W = innerWidth, H = innerHeight;
    const list = [], panels = new Map(), cinema = document.querySelector(".Root__cinema-view")?.childElementCount > 0;
    const piece = (el, g, moving) => {
      if (cinema && g.panel) return;
      let { left, top, width, height } = el.getBoundingClientRect();
      if (moving) { const [l, t, r, b] = glide.off; left += l; top += t; width += r - l; height += b - t; }
      if (width < 8 || height < 8) return;
      if (g.shelf) { left -= 14; top -= 14; width += 28; height += 24; } // its ::before tray
      let c = null;
      if (g.panel) { c = panels.get(g.panel); if (!c) panels.set(g.panel, c = g.panel.getBoundingClientRect()); }
      const x0 = c ? c.left : 0, y0 = c ? c.top : 0, x1 = c ? c.right : W, y1 = c ? c.bottom : H;
      if (left > x1 || top > y1 || left + width < x0 || top + height < y0) return;
      list.push([left, top, width, height, x0, y0, x1 - x0, y1 - y0, g.r, c ? 24 : 0, moving ? glide.on : 1, g.hover, moving ? 1 : 0]);
    };
    if (!flat) {
      for (const [el, g] of pieces) piece(el, g, false);
      if (glide.on > .01 && glide.el?.isConnected) piece(glide.el, { r: glide.r, panel: glide.el.closest(PANEL), hover: glide.on }, true);
    }
    const age = still ? 9 : Math.min(9, (performance.now() - clickAt) / 1000), ring = age > 1.2 ? 9 : age;
    // nothing moved since the last picture: leave the canvas alone, so the graphics card has nothing to do
    const now = [W, H, light, still, x, y, zoom * 2000, px, py, ring * 200, turn * 100, ...list.flat().map((v, i) => i % 13 > 9 ? v * 100 : v)].map((v) => Math.round(v * 10)).join();
    if (now === drawn) return;
    drawn = now;
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (!list.length) return;
    gl.uniform2f(u.size, W, H); gl.uniform1f(u.dpr, devicePixelRatio);
    gl.uniform2f(u.shift, x, y); gl.uniform1f(u.zoom, zoom);
    gl.uniform2f(u.mouse, px, py); gl.uniform1f(u.light, still ? 0 : 1);
    gl.uniform3f(u.drop, clickX, clickY, ring);
    gl.uniform1f(u.lit, light ? 1.03 : 1.25); gl.uniform1f(u.turn, turn);
    const rim = light ? [1, .95, .82] : isLit() ? hsl(song.h, 75 * song.s, isRed() ? 56 : 84).map((v) => v / 255) : [.84, .89, 1];
    gl.uniform3f(u.tint, ...rim);
    for (const p of list) {
      gl.uniform4f(u.rect, p[0], p[1], p[2], p[3]); gl.uniform4f(u.clip, p[4], p[5], p[6], p[7]); gl.uniform2f(u.rad, p[8], p[9]);
      gl.uniform1f(u.alpha, p[10]); gl.uniform1f(u.hover, p[11]); gl.uniform1f(u.raise, p[12]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  };
  const tick = (now) => {
    const still = isStill(), away = document.body.classList.contains("skye-away"), drifting = !still && !away;
    // no frames are asked for while nothing moves; the slow backdrop needs about 30 a second, and none behind another window
    if (now < awake) requestAnimationFrame(tick);
    else rest = setTimeout(() => { rest = 0; requestAnimationFrame(tick); }, drifting ? 30 : 500);
    const dt = Math.min(.034, (now - last) / 1000), ease = (k) => 1 - Math.exp(-dt * k);
    last = now;
    if (drifting && (slow += dt) > .03) {
      if (document.body.classList.contains("skye-playing")) breath += slow;
      drift += slow; slow = 0;
      dust.children[0].style.transform = `translate3d(0, ${-(drift * 480 / 46 % 480)}px, 0)`;
      dust.children[1].style.transform = `translate3d(0, ${-(drift * 6 % 480)}px, 0)`;
    }
    const seen = mx > -900 && !still;
    x += ((seen ? -(mx / innerWidth - .5) * 2 * MAX : 0) - x) * ease(7);
    y += ((seen ? -(my / innerHeight - .5) * 2 * MAX : 0) - y) * ease(7);
    zoom = still ? 1 : 1.025 - .025 * Math.cos(breath * Math.PI / 24);
    const at = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${zoom.toFixed(5)})`;
    if (at !== placed) bg.style.transform = placed = at;
    if (seen && px < -900) { px = mx; py = my; }
    for (let i = 0; i < 4; i++) { // four small steps keep the spring stable at any frame rate
      vx += ((mx - px) * 420 - vx * 26) * dt / 4; vy += ((my - py) * 420 - vy * 26) * dt / 4;
      px += vx * dt / 4; py += vy * dt / 4;
    }
    if (turn < 1) turn = Math.min(1, (performance.now() - turnedAt) / 1000 / TURN);
    if (aim && performance.now() - scrolled > 110) { aim = false; setHot(mx > -900 ? target() : null); }
    if (hotEl && !hotEl.isConnected) { hotEl = null; aim = true; }
    glide.on += (!!hotEl - glide.on) * (still ? 1 : ease(hotEl ? 22 : 12));
    for (let step = 0; step < 4; step++) for (let i = 0; i < 4; i++) {
      glide.v[i] += (-glide.off[i] * glide.k[i] - glide.v[i] * 1.5 * Math.sqrt(glide.k[i] || 1)) * dt / 4;
      glide.off[i] = still ? 0 : glide.off[i] + glide.v[i] * dt / 4;
    }
    for (const [el, g] of pieces) g.hover += ((!still && seen && el.matches(":hover")) - g.hover) * ease(9);
    draw();
  };
  // tells user.css that the page is scrolled, so the tabs above it can get a backing
  const pageMoved = (el) => {
    if (!(el.clientHeight > 300 && el.closest?.(".Root__main-view"))) return;
    document.querySelector(".main-topBar-container")?.toggleAttribute("data-skye-scrolled", el.scrollTop > 8);
  };
  addEventListener("pointermove", (e) => { mx = e.clientX; my = e.clientY; aim = true; wake(); }, { passive: true });
  document.addEventListener("mouseleave", () => { mx = my = -999; px = py = -999; vx = vy = 0; aim = true; wake(); });
  addEventListener("pointerdown", (e) => { clickX = e.clientX; clickY = e.clientY; clickAt = performance.now(); wake(1300); }, { passive: true });
  for (const type of ["scroll", "wheel", "keydown", "transitionrun", "animationstart"]) document.addEventListener(type, (e) => {
    if (type === "scroll") { scrolled = performance.now(); aim = true; pageMoved(e.target); }
    else if (type.length > 7 && document.body.classList.contains("skye-away")) return; // Spotify's own small animations, behind another window
    wake();
  }, { passive: true, capture: true });
  let resizeTimer = 0;
  addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(bake, 80); wake(); });
  startGl(); bake(); findGlass();
  document.body.classList.toggle("skye-gl", !!gl); // user.css leaves the hover plate to the gliding glass
  glassReady = bake;
  requestAnimationFrame(tick);


  // ---- playing state (gates the progress-bar sheen animation) ----
  whenPlayer(() => {
    const syncPlaying = () => document.body.classList.toggle("skye-playing", !!Spicetify.Player.isPlaying());
    Spicetify.Player.addEventListener("onplaypause", syncPlaying);
    syncPlaying();
  });

  // ---- page and track changes drive the entrance animations ----
  whenPlayer(() => Spicetify.Player.addEventListener("songchange", () => pulse("skye-song", 1000)));
  // Labels for user.css, set before the element is first painted. Doing this in CSS instead (nth-child, [style*="..."],
  // :has) made the browser re-check the whole page each time the song list moved: 18 fps while scrolling.
  const each = (root, sel, fn) => { if (root.matches(sel)) fn(root); root.querySelectorAll(sel).forEach(fn); };
  const LABELS = [
    ['#lyrics-cinema, .Root__cinema-view, .lyrics-lyricsContainer-LyricsContainer, [data-testid="lyrics-npv-section"], [data-testid="lyrics-container"]', "data-skye-lyrics"],
    ['section[data-shelf-collapsable] [style*="--onboarding-card-color-dark"]', "data-skye-tip"],
    ['section[data-shelf-collapsable] [style*="--onboarding-card-color-light"]', "data-skye-tip-art"],
    ['section[data-shelf-collapsable] [style*="--onboarding-card-color-dark"] p[style*="font-size"]', "data-skye-tip-title"],
    ['[role="listitem"] > a > div[style*="background-color"]', "data-skye-tile"],
  ];
  const LYRICS = ".lyrics-lyricsContainer-LyricsContainer";
  const label = (root) => { for (const [sel, name] of LABELS) each(root, sel, (el) => el.setAttribute(name, "")); };
  // entrance order of cards and rows: the place of their slot among its neighbours, 0-7
  const place = (el) => { let n = 0; while (n < 7 && (el = el?.previousElementSibling)) n++; return n; };
  const cascade = (root) => each(root, ".main-card-card, .main-card-cardContainer, .main-trackList-trackListRow", (el) => {
    const p = el.parentElement;
    el.style.setProperty("--i", Math.max(place(p), p?.parentElement?.childElementCount === 1 ? place(p.parentElement) : 0));
  });
  label(document.body);
  const watchPages = () => {
    const h = Spicetify.Platform?.History;
    if (!h?.listen) return setTimeout(watchPages, 300);
    let last = h.location?.pathname;
    h.listen((e) => {
      const path = (e?.location ?? e)?.pathname;
      if (path === last) return; // query-only changes (typing in search) must not replay it
      last = path;
      document.querySelector(".main-topBar-container")?.removeAttribute("data-skye-scrolled");
      pulse("skye-enter", 1600); cascade(document.body);
    });
    pulse("skye-enter", 2500); cascade(document.body); // first page, slower to load
  };
  watchPages();
  document.body.classList.toggle("skye-away", !document.hasFocus());
  addEventListener("blur", () => document.body.classList.add("skye-away"));
  addEventListener("focus", () => { document.body.classList.remove("skye-away"); wake(); });

  // ---- the song's colour, read from its cover once per song ----
  const cover = (item) => {
    const url = item?.metadata?.image_xlarge_url || item?.metadata?.image_large_url || item?.metadata?.image_url || item?.album?.images?.[0]?.url || "";
    return url.replace(/^spotify:image:/, "https://i.scdn.co/image/");
  };
  let lastUri = "";
  const updateSong = async () => {
    const item = Spicetify.Player.data?.item, uri = item?.uri;
    if (!uri || uri === lastUri) return;
    lastUri = uri;
    let next = null, error, seen;
    const note = (o) => localStorage.setItem("skye:song-colour", JSON.stringify({ at: new Date().toISOString(), ...o }));
    note({ reading: true });
    try {
      const img = new Image(), c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
      img.crossOrigin = "anonymous";
      await new Promise((done, fail) => { img.onload = done; img.onerror = () => fail(new Error("cover did not load")); img.src = cover(item); }); // decode() can wait forever in a covered window
      c.width = c.height = 32;
      g.drawImage(img, 0, 0, 32, 32);
      const { data } = g.getImageData(0, 0, 32, 32);
      next = pickColour(data);
      let light = 0, colour = 0; // for the note: tells a black-and-white cover from one that came back empty
      for (let i = 0; i < data.length; i += 4) { const hi = Math.max(data[i], data[i + 1], data[i + 2]); light += hi; colour += hi - Math.min(data[i], data[i + 1], data[i + 2]); }
      seen = [light, colour].map((v) => Math.round(v / 1024));
    } catch (e) { error = String(e?.message || e).slice(0, 120); } // local files and ads have no readable cover: plain castle
    if (uri !== lastUri) return;
    note({ ...next, seen, error });
    if (next?.h === song?.h && next?.s === song?.s) return;
    song = next;
    bake(true);
  };
  whenPlayer(() => { Spicetify.Player.addEventListener("songchange", updateSong); updateSong(); });

  // ---- cover card with controls beside the lyrics (Lyrics Plus) ----
  const stage = document.createElement("aside");
  stage.id = "skye-now";
  stage.setAttribute("aria-label", "Now playing");
  const icon = (d) => `<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">${d}</svg>`;
  const ICONS = Object.fromEntries(["shuffle", "skip-back", "play", "pause", "skip-forward", "repeat", "repeat-once"].map((n) => [n, icon(Spicetify.SVGIcons?.[n] || "")]));
  stage.innerHTML = `<div class="skye-now-art"><img alt="" draggable="false"></div><strong></strong><span class="skye-now-by"></span>
    <input type="range" min="0" max="1000" value="0" aria-label="Song position"><div class="skye-now-time"><span>0:00</span><span>0:00</span></div>
    <div class="skye-now-keys">${["shuffle", "skip-back", "play", "skip-forward", "repeat"].map((n) => `<button type="button" data-do="${n}">${ICONS[n]}</button>`).join("")}</div>`;
  const [art, title, by, seek, times] = ["img", "strong", ".skye-now-by", "input", ".skye-now-time"].map((q) => stage.querySelector(q));
  const clock = (ms) => { const t = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
  let dragging = false, shown = "";
  const showTime = () => {
    if (!stage.isConnected || dragging) return;
    const P = Spicetify.Player, all = P.getDuration() || 0, at = Math.min(P.getProgress() || 0, all), key = `${Math.floor(at / 500)}|${all}`;
    if (key === shown) return; // twice a second is enough
    shown = key;
    seek.value = all ? at / all * 1000 : 0;
    seek.style.setProperty("--at", `${seek.value / 10}%`);
    seek.setAttribute("aria-valuetext", `${clock(at)} of ${clock(all)}`);
    times.children[0].textContent = clock(at); times.children[1].textContent = clock(all);
  };
  const showKeys = () => {
    if (!stage.isConnected) return;
    const P = Spicetify.Player, key = (n) => stage.querySelector(`[data-do="${n}"]`);
    const set = (el, svg, label, on) => { if (el.dataset.is !== svg) { el.dataset.is = svg; el.innerHTML = ICONS[svg]; } el.title = el.ariaLabel = label; if (on != null) el.setAttribute("aria-pressed", String(on)); };
    const playing = P.isPlaying(), shuffle = !!P.getShuffle?.(), repeat = P.getRepeat?.() || 0;
    set(key("play"), playing ? "pause" : "play", playing ? "Pause" : "Play");
    set(key("skip-back"), "skip-back", "Previous"); set(key("skip-forward"), "skip-forward", "Next");
    set(key("shuffle"), "shuffle", "Shuffle", shuffle);
    set(key("repeat"), repeat === 2 ? "repeat-once" : "repeat", ["Repeat", "Repeating all", "Repeating this song"][repeat], repeat > 0);
  };
  const showSong = () => {
    if (!stage.isConnected) return;
    const item = Spicetify.Player.data?.item, m = item?.metadata ?? {}, src = cover(item);
    title.textContent = m.title || item?.name || "";
    by.textContent = item?.artists?.map((a) => a.name).filter(Boolean).join(", ") || m.artist_name || "";
    if (art.getAttribute("src") !== src) { art.hidden = !src; if (src) art.src = src; else art.removeAttribute("src"); }
    shown = ""; showTime(); showKeys();
  };
  art.onerror = () => { art.hidden = true; };
  art.onload = () => { art.hidden = false; };
  stage.addEventListener("click", (e) => {
    const P = Spicetify.Player;
    ({ shuffle: () => P.toggleShuffle(), "skip-back": () => P.back(), play: () => P.togglePlay(), "skip-forward": () => P.next(), repeat: () => P.toggleRepeat() })[e.target.closest("[data-do]")?.dataset.do]?.();
    setTimeout(showKeys, 250); // Spotify answers a moment later
  });
  seek.oninput = () => { dragging = true; seek.style.setProperty("--at", `${seek.value / 10}%`); times.children[0].textContent = clock(seek.value / 1000 * Spicetify.Player.getDuration()); };
  seek.onchange = () => { dragging = false; shown = ""; Spicetify.Player.seek(Math.max(2, Math.round(seek.value / 1000 * Spicetify.Player.getDuration()))); }; // Spicetify reads 0-1 as a fraction
  const seatCard = (el) => { if (!el.classList.contains("fad-enabled") && stage.parentElement !== el) { el.append(stage); whenPlayer(showSong); } };
  each(document.body, LYRICS, seatCard);
  whenPlayer(() => {
    Spicetify.Player.addEventListener("songchange", showSong);
    Spicetify.Player.addEventListener("onplaypause", showKeys);
    Spicetify.Player.addEventListener("onprogress", showTime);
  });

  // ---- remove promo/onboarding blocks that have no stable selector (matched by visible text) ----
  // shortcut: English UI text only; add the localized strings if Spotify's language changes.
  // Hidden elements get a data attribute (CSS hides it); React leaves attributes it didn't set alone,
  // whereas an inline style can be wiped on the next re-render.
  const hide = (el) => el && !el.hasAttribute("data-skye-hide") && el.setAttribute("data-skye-hide", "");
  // climb from `el` to the largest ancestor that still does NOT contain `stopText` (a neighbour's text)
  const climbUntil = (el, ok) => {
    let best = null;
    for (let i = 0; el && i < 12 && el !== document.body; i++, el = el.parentElement) {
      if (!ok(el)) break;
      best = el;
    }
    return best;
  };
  // saturation of a computed colour, 0..1 (transparent / grey -> 0)
  const chroma = (c) => {
    const m = c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);
    if (!m || (m[4] !== undefined && +m[4] < 0.2)) return 0;
    const v = [+m[1], +m[2], +m[3]];
    return (Math.max(...v) - Math.min(...v)) / 255;
  };
  // elements holding exactly this text (case-insensitive)
  const leavesWithText = (text) => {
    const root = document.querySelector(".Root__right-sidebar"), found = [];
    if (!root) return found;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) if (n.data.length < 40 && n.data.trim().toLowerCase() === text) found.push(n.parentElement);
    return found;
  };
  let reported = false;
  let barChanged = true, sideChanged = true;
  const sweep = () => {
    try {
      findGlass();
      if (performance.now() - scrolled < 200) return void later(); // the rest can wait until the scroll ends
      for (const ad of document.querySelectorAll('[data-testid="home-ad-card"]')) hide(ad.closest("section"));
      // Jam invite card: from the "Start a Jam" text, climb while the block mentions no queue text
      if (sideChanged) for (const t of leavesWithText("start a jam")) {
        if (t.closest("[data-skye-hide]")) continue;
        hide(climbUntil(t, (el) => !/now playing|next from|next up|next in queue|recently played/i.test(el.textContent)));
      }
      // Now-playing bar: BPM / key badges from another extension, incl. a text-less colour swatch
      const bar = document.querySelector(".Root__now-playing-bar, [data-testid='now-playing-bar']");
      sideChanged = false;
      if (bar && barChanged) {
        barChanged = false;
        for (const el of bar.querySelectorAll("span, div")) {
          if (el.hasAttribute("data-skye-key") || el.querySelector("img, svg, button")) continue;
          // Spotify's key pill: short text on an inline colour from the song's key (8A, C♯m, ...)
          if (el.style.backgroundColor && el.textContent.trim().length <= 6) { el.setAttribute("data-skye-key", ""); continue; }
          const t = el.textContent.trim();
          if (!el.children.length && /^\d{1,2}[AB]$/.test(t)) { el.setAttribute("data-skye-key", ""); continue; }
          if (!el.children.length && /^\d{2,3}\s*BPM$/i.test(t)) { el.setAttribute("data-skye-bpm", ""); continue; }
          // small, text-less, strongly coloured box = the swatch
          if (t) continue;
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.width < 48 && r.height < 32 && chroma(getComputedStyle(el).backgroundColor) > 0.18)
            el.setAttribute("data-skye-key", "");
        }
        for (const bpm of bar.querySelectorAll("[data-skye-bpm]"))
          if (bpm.parentElement.querySelector(":scope > .Psc6sReKFsPXwnz1kvAR, :scope > [data-skye-key]")) bpm.parentElement.setAttribute("data-skye-tags", "");
      }
    } catch (e) {
      if (!reported) {
        reported = true;
        Spicetify.showNotification?.(`Skye cleanup error: ${e?.message || e}`, true);
      }
    }
  };
  let sweepTimer = 0;
  // Throttled, not debounced: Spotify mutates the player several times a second, so a
  // "wait until quiet" debounce never fires. At most one pass per 400ms.
  // Watch <body>, not .Root: this runs before Spotify finishes building the page, and a .Root found
  // now can be replaced later, leaving the observer on a detached node that never fires.
  const later = () => { sweepTimer ||= setTimeout(() => { sweepTimer = 0; sweep(); }, 400); };
  new MutationObserver((records) => {
    const entering = document.body.classList.contains("skye-enter");
    for (const r of records) {
      if (r.target.closest?.(".Root__now-playing-bar")) barChanged = true;
      else if (r.target.closest?.(".Root__right-sidebar")) sideChanged = true;
      for (const n of r.addedNodes) if (n.nodeType === 1 && n.isConnected) { label(n); each(n, LYRICS, seatCard); if (entering) cascade(n); }
      if (r.target === document.body || r.target.matches?.(".Root__top-container")) barChanged = sideChanged = true; // whole panels swapped
    }
    later();
  }).observe(document.body, { childList: true, subtree: true });
  sweep();
  setInterval(() => { if (!document.hidden) { barChanged = sideChanged = true; label(document.body); each(document.body, LYRICS, seatCard); sweep(); } updateSong(); }, 5000); // safety net if mutations are ever missed
})();
