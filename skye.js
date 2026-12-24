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
  const POPUP = ".main-contextMenu-menu, .yp9K_GG6MgsoxKPtPMPE, [data-encore-id='popover']";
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

  // ---- Spotify hears of a hover once the pointer settles ----
  // It opens a tooltip for everything the pointer passes and lays the page out several times for each, which froze a
  // moving pointer down to 6 fps. React takes every hover from mouseover/mouseout, so those two are held back here and
  // sent on as one step. Presses, drags, menus and leaving the window go through at once; CSS :hover is not involved.
  const SETTLE = 110, FLOATING = "[data-tippy-root], #context-menu, [role='menu'], [role='dialog'], [data-testid='dialog-root']";
  let trail = [], at = null, spot = null, settling = 0, sending = false, moved = 0;
  // Even one of Spotify's tooltips means about eight page layouts, a 100 ms stall. So the plain ones are not opened at all:
  // one label of our own, moved from place to place, says the same. Which elements have one, and its words, React knows.
  const tip = document.createElement("div"), tipText = document.createTextNode("");
  tip.id = "skye-tip"; tip.className = "main-contextMenu-tippy"; tip.setAttribute("aria-hidden", "true"); tip.append(tipText); document.body.append(tip);
  let tipTimer = 0;
  const hideTip = () => { clearTimeout(tipTimer); tip.classList.remove("on"); };
  const showTip = (el, words, side) => {
    if (!el.isConnected) return;
    const b = el.getBoundingClientRect(), x = b.left + b.width / 2, beside = side.startsWith("right"), below = side.startsWith("bottom") || b.top < 48;
    tipText.data = words;
    // near an edge it lines up with that edge, so its own width never has to be measured
    const across = x < 160 ? [Math.max(8, b.left), "0"] : x > innerWidth - 160 ? [Math.min(innerWidth - 8, b.right), "-100%"] : [x, "-50%"];
    tip.style.transform = beside ? `translate(${b.right + 10}px, ${b.top + b.height / 2}px) translateY(-50%)`
      : `translate(${across[0]}px, ${below ? b.bottom + 10 : b.top - 10}px) translate(${across[1]}, ${below ? "0" : "-100%"})`;
    tip.classList.add("on");
  };
  /** the plain tooltip Spotify hangs on this element, if it has one */
  const tooltipOf = (el) => {
    let f = el[Object.keys(el).find((k) => k.startsWith("__reactFiber$"))]?.return;
    for (; f && !(f.stateNode instanceof Element); f = f.return) {
      const p = f.memoizedProps;
      if (p?.trigger !== "hover-or-focus" || p.interactive !== false || !p.menu) continue;
      const words = p.menu.props?.children?.props?.children;
      return typeof words === "string" ? { words: el.getAttribute("aria-label") || words, side: p.placement ?? "top", own: p.children?.props?.onMouseEnter } : null;
    }
    return null;
  };
  const tell = () => {
    clearTimeout(settling); settling = 0; hideTip();
    if (at && !at.isConnected) at = document.elementFromPoint(spot.clientX, spot.clientY);
    // what was hovered may be gone (play turns into pause): its nearest parent still there is what the pointer leaves
    const from = trail.find((n) => n.isConnected) ?? null, to = at, shared = { bubbles: true, cancelable: true, view: window, ...spot };
    if (from === to) return;
    trail = []; for (let n = to; n?.nodeType === 1; n = n.parentNode) trail.push(n);
    sending = true;
    const muted = []; // React reads its handlers from these props while the event runs; they are put back right after
    for (let el = to; el?.nodeType === 1 && !el.contains(from); el = el.parentNode) {
      const props = el[Object.keys(el).find((k) => k.startsWith("__reactProps$"))], t = props?.onMouseEnter && !Object.isFrozen(props) && tooltipOf(el);
      if (!t) continue;
      muted.push([props, props.onMouseEnter]); props.onMouseEnter = t.own;
      if (muted.length === 1) tipTimer = setTimeout(showTip, 200, el, t.words, t.side);
    }
    try {
      from?.dispatchEvent(new MouseEvent("mouseout", { ...shared, relatedTarget: to }));
      to?.dispatchEvent(new MouseEvent("mouseover", { ...shared, relatedTarget: from }));
    } finally { sending = false; for (const [props, was] of muted) props.onMouseEnter = was; }
  };
  // a stall must not pass for a rest: the moves that waited behind it arrive before the next frame, so look again then
  const settled = () => {
    const left = SETTLE - (performance.now() - moved);
    if (left > 4) return void (settling = setTimeout(settled, left));
    const mine = settling;
    requestAnimationFrame(() => { if (settling !== mine) return; if (performance.now() - moved < SETTLE) settled(); else tell(); });
  };
  const hover = (e) => {
    if (sending) return;
    e.stopImmediatePropagation();
    const to = e.type === "mouseover" ? e.target : e.relatedTarget;
    spot = { clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, buttons: e.buttons, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey };
    if (to === at && settling) return;
    at = to;
    if (!to || e.buttons || to.closest?.(FLOATING) || trail[0]?.closest?.(FLOATING)) return tell();
    clearTimeout(settling); hideTip(); settling = setTimeout(settled, SETTLE);
  };
  for (const type of ["mouseover", "mouseout"]) addEventListener(type, hover, true);
  addEventListener("pointermove", () => { moved = performance.now(); }, { capture: true, passive: true });
  addEventListener("pointerdown", () => { if (settling) tell(); hideTip(); }, true);
  for (const type of ["wheel", "blur"]) addEventListener(type, hideTip, { passive: true });

  // ---- backdrop drift + liquid glass ----
  // One WebGL canvas behind the interface redraws the backdrop, bent, inside every piece of glass. A CSS
  // backdrop-filter per piece did the same job but cost more than half the frame rate in Spotify.
  const GLASS = ".Root__globalNav .main-globalNav-searchContainer, .main-nowPlayingBar-container," + // few, large sheets
    ".main-yourLibraryX-listItem[aria-selected='true'] [data-encore-id='listRow']";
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
    uniform float alpha, dpr, lit, zoom, hover, light, raise, turn; uniform sampler2D pic, was, air;
    float box(vec2 q, vec2 h, float r) { vec2 a = abs(q) - h + r; return length(max(a, 0.)) + min(max(a.x, a.y), 0.) - r; }
    vec3 look(vec2 s) {
      vec2 c = size * .5, at = ((s - c - shift) / zoom + c + ${ROOM}.) / (size + ${2 * ROOM}.);
      vec3 now = textureLod(pic, at, 1.).rgb;
      vec4 a = textureLod(air, at, 0.);   // the living castle, bent with the rest
      return (turn < 1. ? mix(textureLod(was, at, 1.).rgb, now, turn) : now) * (1. - a.a) + a.rgb;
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
  // ---- the living castle: fog, moonlight, candles, far lightning (Gothic); shafts, motes, moving air (Angelic) ----
  // Fog is soft, so it is painted small (AIR), once per backdrop step, and laid over the picture; the glass bends the same texture.
  const QUIET = "skye:castle"; // "1" = off
  const isAlive = () => localStorage.getItem(QUIET) !== "1";
  // windows of gothic-bg.webp in its own pixels: centre x, centre y, half width, half height
  const CANDLES = [
    [772.6, 268, 2.3, 8], [784, 267, 2.3, 8], [795.4, 262, 2.4, 8.5], [831.8, 230, 1.8, 6], [818, 260, 2.2, 7.5], // great hall and its gable
    [865, 287.2, 1.4, 6.5], [868.2, 287, 1.4, 6.5], [843.8, 310, 2.1, 5], [885.6, 309, 1.6, 7.5],                 // middle house
    [862.8, 202.4, 1.3, 3], [891.9, 201.8, 1.3, 3.2], [885.2, 170, 1.2, 3], [868.8, 171, 1.2, 3],                 // high tower
    [768.2, 334, 1.6, 5], [909.2, 320, 1.6, 3.5], [984.4, 270.6, 1.4, 4], [995.2, 320.4, 1.3, 5], [723, 300.5, 1.1, 3], // outer towers and gate
  ];
  // the same picture cut in depth, painter's order (sky first): valley, castle on its rock, the ground in front
  const DEPTH = [
    ["#f00", [0, 300, 180, 250, 260, 235, 310, 262, 380, 235, 470, 240, 540, 290, 600, 278, 660, 300, 716, 310, 1064, 300, 1160, 250, 1215, 280, 1290, 225, 1344, 222, 1344, 756, 0, 756]],
    ["#00f", [400, 640, 440, 570, 480, 532, 540, 492, 600, 452, 640, 412, 665, 400, 667, 322, 697, 322, 699, 350, 716, 340, 716, 275, 730, 232, 744, 268, 752, 250, 757, 205, 764, 228, 775, 165, 782, 208, 822, 197, 832, 185, 848, 215,
      852, 190, 849, 160, 853, 135, 860, 158, 876, 80, 893, 158, 900, 135, 905, 160, 905, 188, 898, 215, 912, 212, 918, 201, 925, 205, 938, 240, 958, 246, 956, 214, 974, 152, 992, 214, 990, 270, 1000, 278,
      1007, 295, 1011, 275, 1015, 318, 1036, 318, 1033, 295, 1048, 248, 1065, 295, 1064, 360, 1088, 362, 1090, 348, 1110, 350, 1112, 390, 1160, 390, 1165, 366, 1225, 378, 1240, 425, 1200, 470, 1000, 560, 800, 600]],
    ["#000", [0, 540, 170, 540, 260, 560, 310, 610, 440, 592, 560, 625, 590, 640, 700, 600, 740, 592, 800, 610, 830, 570, 900, 540, 985, 520, 1020, 545, 1110, 535, 1190, 520, 1200, 470, 1290, 445, 1344, 445, 1344, 756, 0, 756]],
  ];
  const AIR = `#version 300 es
    precision highp float;
    in vec2 p; out vec4 o;
    uniform vec4 cover; uniform vec3 fog, moon, bolt; uniform vec2 sway; uniform float t, live, day; uniform sampler2D noise, depth;
    float n(vec2 q) { return textureLod(noise, q, 0.).r; }
    float roll(vec2 q, float s) { return n(q + (n(q * .7 + vec2(-s, s * .6)) - .5) * .22 + vec2(s, 0)); }   // folds into itself instead of sliding by
    float hash(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
    void over(vec3 c, float a) { o = vec4(c * a, a) + o * (1. - a); }
    float mote(vec2 v, float cell) {
      vec2 g = v / cell, id = floor(g); float h = hash(id), r = 1.8 + 2.6 * hash(id + 7.);
      vec2 c = (fract(g) - .5) * cell - (vec2(h, hash(id + 3.)) - .5) * cell * .7 - vec2(sin(t * .3 + h * 40.), cos(t * .23 + h * 60.)) * 5.;
      return step(.55, h) * exp(-dot(c, c) / (r * r)) * (.5 + .5 * sin(t * (.4 + h * .5) + h * 90.));
    }
    void main() {
      vec2 at = vec2(p.x, 1. - p.y), v = at * cover.xy + cover.zw;   // v: pixels of the picture
      o = vec4(0);
      if (day > .5) {   // light only ever moves here, it is never added: gaps between the shafts darken, gold is laid on
        vec2 d = v - vec2(672, -130); float a = d.x / d.y;
        float ray = smoothstep(.36, .66, .6 * n(vec2(a * .8 + t * .0035, t * .0021)) + .4 * n(vec2(a * 2.1 - t * .005, .5 + t * .003)));
        float reach = smoothstep(640., 120., v.y) * smoothstep(1.9, 1., abs(a)) * live;
        over(vec3(.54, .47, .36), .18 * (1. - ray) * reach);
        over(vec3(.80, .66, .39), .20 * ray * reach);
        float air = roll(v / vec2(900, 420), t * .006);
        over(vec3(.50, .43, .34), .20 * smoothstep(.45, .8, air) * smoothstep(430., 640., v.y) * live);
        float ring = (length((v - vec2(672, 137)) / vec2(101, 23)) - 1.) * 5.;
        over(vec3(.90, .74, .42), .34 * exp(-ring * ring) * (.55 + .45 * sin(t * .42)) * live);
        vec2 fall = vec2(sin(t * .05) * 30., -t * 5.);
        over(vec3(.80, .60, .24), min(1., mote(v + fall, 74.) + .8 * mote(v * 1.3 + fall * 1.6 + 31., 62.)) * (.25 + .6 * ray) * live);
      } else {
        vec3 z = texture(depth, v / vec2(1344, 756)).rgb;   // valley, sky, castle
        float quiet = .45 + .55 * live;
        // moonlight breathing behind moving cloud
        vec2 m = (v - vec2(690, 170)) / vec2(430, 230);
        float cloud = smoothstep(.15, .85, roll((v - sway * .1) / vec2(1000, 520), t * .005));
        o.rgb += moon * z.g * exp(-dot(m, m)) * (.09 + .035 * sin(t * .33) + .07 * cloud) * quiet;
        over(vec3(.02), z.g * .16 * (1. - cloud) * live);
        // lightning far behind the mountains: only the sky and the valley mist carry it
        vec2 b = (v - bolt.xy) / vec2(420, 210);
        o.rgb += mix(moon, vec3(dot(moon, vec3(.3, .6, .1))), .3) * bolt.z * exp(-dot(b, b)) * (z.g * .50 + z.r * .10);
        // fog, back to front; each bank is nearer, larger, quicker, and slides more under the pointer
        vec2 q = v - sway * .25;
        over(fog * 1.25, z.r * smoothstep(300., 430., q.y) * smoothstep(690., 560., q.y) * smoothstep(.25, .85, roll(q / vec2(720, 250), t * .008)) * .44 * quiet);
        q = v - sway * .6;
        over(fog, (z.r + z.b) * smoothstep(400., 530., q.y + 40. * n(vec2(q.x / 500., t * .01))) * smoothstep(690., 600., q.y) * smoothstep(.28, .85, roll(q / vec2(860, 300) + .37, t * .013)) * .46 * quiet);
        q = v - sway * 1.1;
        over(fog * .72, smoothstep(500., 720., q.y) * smoothstep(.3, .85, roll(q / vec2(1250, 420) + .71, t * .021)) * .42 * quiet);
      }
      o += (hash(p * 917.) - .5) / 255. * step(.002, o.a);   // eight bits band in the dark
    }`;
  const HERE = `vec2 c = size * .5;`; // screen <-> backdrop, as in look()
  const SHOW = `#version 300 es
    precision highp float;
    in vec2 p; out vec4 o;
    uniform vec2 size, shift; uniform float zoom; uniform sampler2D air;
    void main() {
      ${HERE} o = textureLod(air, ((p - c - shift) / zoom + c + ${ROOM}.) / (size + ${2 * ROOM}.), 0.);
      o += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255. * step(.002, o.a);
    }`;
  const FLAME = `#version 300 es
    in vec4 win; uniform vec4 cover; uniform vec2 size, shift; uniform float zoom, t, live; out vec2 q, at; flat out vec2 h; flat out float f;
    void main() {
      float id = float(gl_InstanceID), s = fract(id * .618034);   // each window is lit in its turn, and flickers on its own
      float on = smoothstep(s * .7, s * .7 + .3, live), w = t * (.8 + s * .6) + id * 17.;
      f = mix(.22, .80 + .12 * sin(w * 2.1) * sin(w * 1.3) + .08 * sin(w * 5.3 + sin(w * 1.9) * 2.) - .22 * pow(max(sin(w * .37), 0.), 24.), on);
      h = win.zw; q = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * (h + 30.);
      ${HERE} at = (win.xy + q - cover.zw) / cover.xy;
      vec2 p = (at * (size + ${2 * ROOM}.) - ${ROOM}. - c) * zoom + c + shift;
      gl_Position = vec4(p / size * vec2(2, -2) + vec2(-1, 1), 0, 1);
    }`;
  const LIGHT = `#version 300 es
    precision highp float;
    in vec2 q, at; flat in vec2 h; flat in float f; out vec4 o; uniform vec3 glow; uniform sampler2D air;
    void main() {
      float r = q.y < 0. ? h.x : .2;   // round arch, square sill
      vec2 e = abs(q) - h + r; float d = length(max(e, 0.)) + min(max(e.x, e.y), 0.) - r;
      float core = smoothstep(.6, -.7, d) * (.62 + .38 * smoothstep(-h.y, h.y, q.y)) * f, fade = max(1. - max(d, 0.) / 29., 0.);
      float seen = 1. - textureLod(air, at, 0.).a * .8;   // fog passes in front
      o = vec4(glow * (1. + .25 * f) * core * .95 + glow * f * fade * fade * (.30 * exp(-max(d, 0.) / 3.) + .10), core * .9) * seen;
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
  const pieces = new Map(); // element -> { r: corner radius, panel, hover: 0..1 }
  let gl = null, glass = null, u = {}, baked = false, drawn = "";
  const startGl = () => {
    baked = false;
    gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, powerPreference: "high-performance" });
    if (!gl) return;
    const build = (vert, frag, what) => {
      const program = gl.createProgram();
      for (const [type, code] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(program, s);
      }
      gl.bindAttribLocation(program, 0, "at");
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn(`[skye] ${what} off:`, gl.getProgramInfoLog(program)); return null; }
      return { program, u: new Proxy({}, { get: (seen, name) => seen[name] ??= gl.getUniformLocation(program, name) }) };
    };
    glass = build(VERT, FRAG, "glass");
    if (!glass) { gl = null; return; }
    u = glass.u;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const unit of [0, 1]) { // the backdrop now, and the one it is turning from
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    unit = 0;
    startAir(build);
    gl.useProgram(glass.program);
    gl.uniform1i(u.air, 2);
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
    fitAir(soft);
    if (soft && baked) unit = 1 - unit;
    turn = soft && baked ? 0 : 1; turnedAt = performance.now();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.useProgram(glass.program);
    gl.uniform1i(u.pic, unit); gl.uniform1i(u.was, 1 - unit);
    baked = true;
    drawn = "";
    for (const el of pieces.keys()) measure(el); // corners can differ per mode
    if (soft) wake(TURN * 1000 + 100);
    draw();
  };
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); gl = null; });
  canvas.addEventListener("webglcontextrestored", () => { startGl(); bake(); });

  const radius = (el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
  const measure = (el) => {
    const r = radius(el), old = pieces.get(el);
    if (old) old.r = r; else pieces.set(el, { r, panel: el.closest(PANEL), hover: 0 });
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
  const wake = (ms = 600) => {
    awake = Math.max(awake, performance.now() + ms);
    if (rest) { clearTimeout(rest); rest = 0; requestAnimationFrame(tick); }
  };
  // The hovered song, card or library row: one piece of glass that slides and stretches from one to the next.
  // `off` is how far each edge (left, top, right, bottom) still is from its place, so scrolling doesn't disturb it.
  let hotEl = null, aim = false, aimed = 0, placed = "";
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
      for (let d = 8; d <= reach && !(a && b); d += 8) {
        if (!a && (a = under(mx - ax * d, my - ay * d))) da = d;
        if (!b && (b = under(mx + ax * d, my + ay * d))) db = d;
      }
      if (a && b && kind(a) === kind(b)) return da <= db ? a : b;
    }
    return null;
  };
  let air = null, airShown = 0, airKey = ""; // GL parts of the living castle; airShown counts its pictures, so draw() knows when to repaint
  // where the picture lies in the oversized backdrop (background-size: cover), as a map from 0-1 to its pixels
  const lie = () => {
    const w = innerWidth + 2 * ROOM, h = innerHeight + 2 * ROOM, iw = 1344, ih = 756, k = Math.max(w / iw, h / ih);
    return [w / k, h / k, -(w - iw * k) * .5 / k, -(h - ih * k) * (isAngelic() ? .35 : .4) / k];
  };
  const airColours = () => {
    if (!isLit()) return [[.38, .41, .46], [.78, .84, .96], [.84, .89, 1]];
    const { s } = song, red = isRed(), h = red ? 2 : song.h; // light red is pink, and so is red leaning to blue
    return [hsl(h, 10 + 28 * s, red ? 17 : 38), hsl(h, 25 + 35 * s, red ? 20 : 66), hsl(h, 20 + 70 * s, red ? 42 : 68)].map((c) => c.map((v) => v / 255));
  };
  const texture = (at, wrap, w, h, inner, format, data) => {
    gl.activeTexture(gl.TEXTURE0 + at);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, wrap);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, gl.UNSIGNED_BYTE, data);
    return t;
  };
  const cloudNoise = () => { // five octaves in one tile: the shader then needs a single read
    const N = 256, sum = new Float32Array(N * N), bytes = new Uint8Array(N * N);
    for (let cells = 4, gain = .5; cells <= 64; cells *= 2, gain *= .5) {
      const g = Float32Array.from({ length: cells * cells }, Math.random), size = N / cells;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const a = Math.floor(i / size), b = Math.floor(j / size), s = (v) => v * v * (3 - 2 * v), fx = s(i / size - a), fy = s(j / size - b), a1 = (a + 1) % cells, b1 = (b + 1) % cells;
        sum[j * N + i] += gain * ((g[b * cells + a] * (1 - fx) + g[b * cells + a1] * fx) * (1 - fy) + (g[b1 * cells + a] * (1 - fx) + g[b1 * cells + a1] * fx) * fy);
      }
    }
    let lo = 9, hi = 0;
    for (const v of sum) { if (v < lo) lo = v; if (v > hi) hi = v; }
    sum.forEach((v, i) => { bytes[i] = (v - lo) / (hi - lo) * 255; });
    return bytes;
  };
  const cutDepth = () => { // needs the Gothic picture: branches and spires stay in front of the light because they are dark
    const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true }), w = c.width = 448, h = c.height = 252;
    g.drawImage(pictures.gothic, 0, 0, w, h);
    const seen = g.getImageData(0, 0, w, h).data;
    g.fillStyle = "#0f0"; g.fillRect(0, 0, w, h);
    g.scale(w / 1344, h / 756);
    for (const [colour, line] of DEPTH) {
      g.fillStyle = colour; g.beginPath();
      for (let i = 0; i < line.length; i += 2) g.lineTo(line[i], line[i + 1]);
      g.fill();
    }
    const cut = g.getImageData(0, 0, w, h), d = cut.data, ramp = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));
    for (let i = 0; i < d.length; i += 4) { d[i] *= ramp(seen[i + 1], 24, 62); d[i + 1] *= ramp(seen[i + 1], 62, 112); }
    return cut;
  };
  const startAir = (build) => {
    const paint = build(VERT, AIR, "living castle"), show = paint && build(VERT, SHOW, "living castle"), flame = show && build(FLAME, LIGHT, "candles");
    if (!flame) { air = null; texture(2, gl.CLAMP_TO_EDGE, 1, 1, gl.RGBA8, gl.RGBA, new Uint8Array(4)); return; }
    const old = air; // a restored context goes on where it was
    air = { t: 40, live: 0, n: 0, wait: 60 + Math.random() * 60, bolt: 9, boltX: 700, hush: 0, colours: airColours(), ...old, paint, show, flame, w: 0, h: 0, cut: false, fbo: gl.createFramebuffer(), candles: gl.createVertexArray() };
    airKey = "";
    air.tex = texture(2, gl.CLAMP_TO_EDGE, 1, 1, gl.RGBA8, gl.RGBA, new Uint8Array(4));
    texture(3, gl.REPEAT, 256, 256, gl.R8, gl.RED, cloudNoise());
    texture(4, gl.CLAMP_TO_EDGE, 1, 1, gl.RGBA8, gl.RGBA, new Uint8Array(4));
    const quad = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    gl.bindVertexArray(air.candles);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(CANDLES.flat()), gl.STATIC_DRAW);
    const win = gl.getAttribLocation(flame.program, "win");
    gl.enableVertexAttribArray(win); gl.vertexAttribPointer(win, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(win, 1);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.useProgram(paint.program); gl.uniform1i(paint.u.noise, 3); gl.uniform1i(paint.u.depth, 4);
    for (const p of [show, flame]) { gl.useProgram(p.program); gl.uniform1i(p.u.air, 2); }
  };
  const fitAir = (soft) => { // on every new backdrop: size, depth, colours
    if (!air) return;
    const k = Math.min(.25, 640 / (innerWidth + 2 * ROOM)), w = Math.round((innerWidth + 2 * ROOM) * k), h = Math.round((innerHeight + 2 * ROOM) * k);
    if (w !== air.w || h !== air.h) {
      air.w = w; air.h = h;
      gl.activeTexture(gl.TEXTURE2);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, air.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, air.tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    if (!air.cut && pictures.gothic.naturalWidth) {
      air.cut = true;
      gl.activeTexture(gl.TEXTURE4);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cutDepth());
    }
    if (!soft || document.body.classList.contains("skye-away")) air.colours = airColours();
    air.n++;
  };
  // one step of the slow clock (about 30 a second, none while away or still). Paused, it settles and then costs nothing.
  const moveAir = (step) => {
    if (!air || !isAlive()) return;
    const on = document.body.classList.contains("skye-playing"), was = air.live, to = airColours();
    air.live = Math.min(1, Math.max(0, was + (on ? step / 5 : -step / 3)));
    air.t += step * air.live;
    let moved = air.live > 0 || was > 0;
    if (air.bolt < 3) { air.bolt += step; moved = true; }
    else if (!isAngelic() && (air.wait -= step * air.live) <= 0) strike();
    air.colours = air.colours.map((c, i) => c.map((v, j) => { const gap = to[i][j] - v; if (Math.abs(gap) < .002) return to[i][j]; moved = true; return v + gap * (1 - Math.exp(-step * (gap < 0 ? 12 : 2.2))); })); // the old colour goes out before the new one is up: blue and red in equal parts would be pink
    const hush = Math.min(1, Math.max(0, air.hush + (stage.isConnected ? step : -step))); // lyrics stand before the castle: the candles burn low for them
    if (hush !== air.hush) { air.hush = hush; moved = true; }
    if (moved || Math.abs(x - air.x) + Math.abs(y - air.y) > .5) air.n++;
  };
  const strike = () => { if (air) { air.bolt = 0; air.boltX = 380 + Math.random() * 760; air.wait = 60 + Math.random() * 60; } };
  const paintAir = () => { // the small picture of fog and light
    if (!air) return;
    const still = isStill(), on = isAlive(), { paint, w, h, t, bolt } = air, key = [air.n, still, on].join();
    if (key === airKey) return;
    airKey = key; airShown++;
    gl.bindFramebuffer(gl.FRAMEBUFFER, air.fbo);
    if (!on) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return; }
    const v = paint.u, [fog, moon] = air.colours;
    air.x = x; air.y = y;
    gl.viewport(0, 0, w, h); gl.disable(gl.BLEND);
    gl.useProgram(paint.program);
    gl.uniform4f(v.rect, 0, 0, 1, 1); gl.uniform2f(v.size, 1, 1);
    gl.uniform4f(v.cover, ...lie()); gl.uniform2f(v.sway, x, y);
    gl.uniform3f(v.fog, ...fog); gl.uniform3f(v.moon, ...moon);
    // one swell of light, half a second up and two down: never a flicker (photosensitivity)
    gl.uniform3f(v.bolt, air.boltX, 210, still || bolt > 3 ? 0 : Math.min(1, bolt / .45) ** 2 * Math.exp(-Math.max(0, bolt - .45) * 1.9));
    gl.uniform1f(v.t, t); gl.uniform1f(v.live, still ? 1 : air.live); gl.uniform1f(v.day, isAngelic() ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
  };
  const putAir = (v, W, H) => { gl.uniform2f(v.size, W, H); gl.uniform2f(v.shift, x, y); gl.uniform1f(v.zoom, zoom); };
  const showAir = (W, H) => {
    if (!air || !isAlive()) return;
    gl.useProgram(air.show.program);
    putAir(air.show.u, W, H); gl.uniform4f(air.show.u.rect, 0, 0, W, H);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  // shortcut: drawn over the glass, so a window under a bent rim stays straight; sample them in look() if it ever shows
  const showCandles = (W, H) => {
    if (!air || !isAlive() || isAngelic()) return;
    const { program, u: v } = air.flame;
    gl.useProgram(program); gl.bindVertexArray(air.candles);
    putAir(v, W, H); gl.uniform4f(v.cover, ...lie());
    gl.uniform1f(v.t, air.t); gl.uniform1f(v.live, isStill() ? 1 : air.live); gl.uniform3f(v.glow, ...air.colours[2].map((v) => v * (1 - .6 * air.hush)));
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, CANDLES.length);
    gl.bindVertexArray(null);
  };
  window.skyeLive = { strike, get air() { return air; } }; // for testing
  const draw = () => {
    if (!gl || !baked) return;
    paintAir();
    const flat = document.body.classList.contains("skye-flat"), still = isStill(), light = isAngelic(), W = innerWidth, H = innerHeight;
    const list = [], panels = new Map(), cathedral = document.body.classList.contains("skye-cathedral"), cinema = document.querySelector(".Root__cinema-view")?.childElementCount > 0;
    const piece = (el, g, moving) => {
      if (cathedral || cinema && g.panel) return;
      let { left, top, width, height } = el.getBoundingClientRect();
      if (moving) { const [l, t, r, b] = glide.off; left += l; top += t; width += r - l; height += b - t; }
      if (width < 8 || height < 8) return;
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
    const now = [W, H, light, still, airShown, x, y, zoom * 2000, px, py, ring * 200, turn * 100, ...list.flat().map((v, i) => i % 13 > 9 ? v * 100 : v)].map((v) => Math.round(v * 10)).join();
    if (now === drawn) return;
    drawn = now;
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    showAir(W, H);
    if (!list.length) return showCandles(W, H);
    gl.useProgram(glass.program);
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
    showCandles(W, H);
  };
  // The sheen on the progress bar and the ring round the play button (user.css), in the castle's picture. As CSS animations, even
  // stepped ones, they had the whole window drawn at the monitor's full rate for as long as music played.
  const small = [[".Root__now-playing-bar [data-testid='playback-progressbar'] .x-progressBar-fillColor", "--skye-sheen", () => breath % 5 / 5], ["[data-testid='control-button-playpause']", "--skye-ring", () => Math.min(1, breath % 3 / 2.1)]];
  const shimmer = () => { for (const s of small) { if (!s[3]?.isConnected) s[3] = document.querySelector(s[0]); s[3]?.style.setProperty(s[1], s[2]().toFixed(3)); } };
  // does this transition or animation move a sheet of glass? Only then must the glass follow it at full speed
  const shifts = ({ type, target, pseudoElement, propertyName: name }) => {
    if (pseudoElement || !target.contains) return false;
    if (type === "animationstart" || /^(transform|translate|scale|rotate)$/.test(name)) return [...pieces.keys(), glide.el].some((el) => el && target.contains(el));
    return /^(width|height|m(in|ax)-|margin|padding|flex|grid|inset|top|left|right|bottom|.*gap)/.test(name) && !target.closest("[data-testid$='progressbar'], [data-testid$='progress-bar'], .progress-bar, .lyrics-lyricsContainer-LyricsContainer");
  };
  // while the drawn lyrics (skye-ink.js) move, in their picture: two clocks made Spotify draw everything twice
  const soon = () => { const b = window.skyeBeat; if (b?.on) b.next = tick; else requestAnimationFrame(tick); };
  const tick = (now) => {
    const still = isStill(), away = document.body.classList.contains("skye-away"), drifting = !still && !away;
    // no frames are asked for while nothing moves; the slow backdrop needs about 20 a second, 12 once you have not touched Spotify for ten seconds, and none behind another window
    if (now < awake) setTimeout(soon, 12); // 60 to 75 a second: on a page as big as Home every picture costs 3 ms and more
    else rest = setTimeout(() => { rest = 0; soon(); }, !drifting ? 500 : now - awake > 1e4 ? 80 : 46);
    const dt = Math.min(.1, (now - last) / 1000), ease = (k) => 1 - Math.exp(-dt * k);
    last = now;
    if (drifting && (slow += dt) > .045) {
      if (document.body.classList.contains("skye-playing")) { breath += slow; shimmer(); }
      moveAir(slow);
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
    // asking what lies under the pointer is the dearest step here: 25 times a second at most
    if (aim && now - aimed > 40 && performance.now() - scrolled > 110) { aim = false; aimed = now; setHot(mx > -900 ? target() : null); }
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
    else if (type.length > 7 && (document.body.classList.contains("skye-away") || !shifts(e))) return;
    wake();
  }, { passive: true, capture: true });
  let resizeTimer = 0;
  addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(bake, 80); wake(); });
  startGl(); bake(); findGlass();
  document.body.classList.toggle("skye-gl", !!gl); // user.css leaves the hover plate to the gliding glass
  glassReady = bake;
  requestAnimationFrame(tick);
  whenPlayer(() => { if (gl && air) try { // without WebGL the picture simply stays still, as before
    new Spicetify.Menu.Item("Living castle", isAlive(), (item) => {
      localStorage.setItem(QUIET, isAlive() ? "1" : "0");
      item.setState(isAlive());
      air.n++; wake();
    }).register();
  } catch (e) { console.warn("[skye] no castle switch", e); } });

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
    ['[data-testid="playlist-toolbar"] :is([class*="button--leading"], [class*="button--both"])', "data-skye-lead"],
    ['[data-testid="playlist-toolbar"] :is([class*="button--trailing"], [class*="button--both"])', "data-skye-trail"],
    ['#lyrics-cinema, .Root__cinema-view, .lyrics-lyricsContainer-LyricsContainer, [data-testid="lyrics-npv-section"], [data-testid="lyrics-container"]', "data-skye-lyrics"],
    ['section[data-shelf-collapsable] [style*="--onboarding-card-color-dark"]', "data-skye-tip"],
    ['section[data-shelf-collapsable] [style*="--onboarding-card-color-light"]', "data-skye-tip-art"],
    ['section[data-shelf-collapsable] [style*="--onboarding-card-color-dark"] p[style*="font-size"]', "data-skye-tip-title"],
    ['[role="listitem"] > a > div[style*="background-color"]', "data-skye-tile"],
  ];
  const LYRICS = ".lyrics-lyricsContainer-LyricsContainer";
  const label = (root) => { for (const [sel, name] of LABELS) each(root, sel, (el) => el.setAttribute(name, "")); };
  // the playing row in the library. A :has() rule did this at twice the cost of scrolling the list
  setInterval(() => {
    if (!document.hidden) for (const row of document.querySelectorAll(".main-yourLibraryX-listItem"))
      row.toggleAttribute("data-skye-on", !!row.querySelector("[data-encore-id='listRowTitle'].encore-internal-color-text-bright-accent"));
  }, 1000);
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
  const away = () => { document.body.classList.toggle("skye-away", document.hidden); if (!document.hidden) wake(); }; // hidden, not merely behind another window: it is watched on a second monitor
  away(); document.addEventListener("visibilitychange", away);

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
    melt(); // also after a switch between Gothic and Angelic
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
    shown = ""; showTime(); showKeys(); melt();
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
  // the cover melted into colour behind the words: one small picture a song, stretched. Nothing is blurred while you watch
  const mist = document.createElement("canvas");
  mist.id = "skye-mist"; mist.width = 192; mist.height = 128;
  let melted = "";
  const melt = async () => {
    const src = cover(Spicetify.Player.data?.item), key = `${src}|${isAngelic()}`;
    if (!mist.isConnected || key === melted) return;
    melted = key;
    const W = mist.width, H = mist.height, img = new Image(), c = document.createElement("canvas"), t = c.getContext("2d", { willReadFrequently: true });
    img.crossOrigin = "anonymous";
    const ok = src && await new Promise((done) => { img.onload = () => done(true); img.onerror = () => done(false); img.src = src; });
    if (key !== melted) return; // skipped to another song meanwhile
    const g = mist.getContext("2d", { willReadFrequently: true });
    g.clearRect(0, 0, W, H);
    if (!ok) return; // no cover to read: the castle shows
    c.width = c.height = 48;
    t.drawImage(img, 0, 0, 48, 48);
    const pic = t.getImageData(0, 0, 48, 48), d = pic.data;
    for (let i = 0; i < d.length; i += 4) { // no pink: whatever leans from red to blue becomes blood red
      const red = d[i], green = d[i + 1], blue = d[i + 2];
      if (red >= blue && red - green > 24 && blue - green > (red - green) * .12) { const k = green * .35; d[i] = red * .78; d[i + 1] = k; d[i + 2] = k * 1.1; }
    }
    t.putImageData(pic, 0, 0);
    g.filter = `blur(17px) saturate(${isAngelic() ? .8 : 1.35})`;
    g.drawImage(c, -34, -66, W + 68, W + 68); // past the edges, so the blur does not pull them in
    g.filter = "none";
    g.fillStyle = isAngelic() ? "rgba(236, 228, 211, .74)" : "rgba(8, 8, 10, .46)";
    g.fillRect(0, 0, W, H);
    const px = g.getImageData(0, 0, W, H); // a breath of grain: smooth colour this dark would show steps
    for (let i = 0; i < px.data.length; i++) if (i % 4 < 3) px.data[i] += Math.random() * 3 - 1.5;
    g.putImageData(px, 0, 0);
    if (!isStill()) mist.animate({ opacity: [0, 1] }, { duration: 900, easing: "ease-out" });
  };
  const seatCard = (el) => { if (!el.classList.contains("fad-enabled") && stage.parentElement !== el) { el.append(mist, stage); whenPlayer(showSong); } };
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
