// @ts-check
// Skye handwriting: the synced lyrics write themselves across Home and playlist pages. On/off with the pen button in the player.
const skyeInkCore = {
  /** "[00:12.30]text" lines -> [{ startTime, text }], in order */
  parse(lrc) {
    const out = [];
    for (const line of String(lrc || "").split(/\r?\n/)) {
      const stamps = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
      const text = line.replace(/\[[^\]]*\]|<[\d:.]+>/g, "").trim();
      for (const [, m, s] of stamps) out.push({ startTime: m * 60000 + s * 1000, text });
    }
    return out.sort((a, b) => a.startTime - b.startTime);
  },
  /** Biggest hand that fits: `wide` = word widths at 100px. -> { size, words: [{ x, y, turn }] }, x/y = word centre */
  layout(wide, W, H, rand, rtl) {
    let size = Math.min(H * 0.34, 210), rows;
    for (; ; size *= 0.93) {
      rows = [[]];
      let used = 0;
      for (const [i, w] of wide.entries()) {
        const px = (w * size) / 100, gap = size * 0.34;
        if (used && used + gap + px > W * 0.88) { rows.push([]); used = 0; }
        rows.at(-1).push(i);
        used += (used ? gap : 0) + px;
      }
      if (size < 26 || (rows.length * size * 1.5 <= H && Math.max(...wide) * size / 100 <= W * 0.88)) break;
    }
    const words = [];
    for (const [r, row] of rows.entries()) {
      const widths = row.map((i) => (wide[i] * size) / 100), ink = widths.reduce((a, b) => a + b, 0);
      // words are thrown across the page: up to 1.5 letters of extra air between them, where there is room
      const gap = size * 0.34 + (row.length > 1 ? Math.min(size * 1.5, (W - ink - row.length * size * 0.34) / row.length) * (0.3 + rand() * 0.7) : 0), all = ink + (row.length - 1) * gap;
      const band = H / rows.length, slope = (rand() - 0.65) * 0.42; // a hand drifts upwards more often than down
      const room = Math.max(0, band - size * 1.3) / 2;
      const rise = Math.min(Math.abs(slope) * all / 2, room) * Math.sign(slope);
      const start = Math.max(0, W - all) * (0.05 + rand() * 0.9);
      let x = start;
      for (const [k, i] of row.entries()) {
        const mid = x + widths[k] / 2, along = all ? ((mid - start) / all) * 2 - 1 : 0;
        const y = Math.min(H - size * 0.65, Math.max(size * 0.65, band * (r + 0.5) + rise * along + (rand() - 0.5) * size * 0.2));
        words[i] = { x: rtl ? W - mid : mid, y, turn: (rtl ? -1 : 1) * Math.atan2(rise * 2, all || 1) * 57.3 + (rand() - 0.5) * 9 };
        x += widths[k] + gap;
      }
    }
    return { size, words };
  },
  /** when each word is written, in ms from the start of the line: long words take longer, all done before the next line */
  timing(words, length) {
    const cost = words.map((w) => w.length + 1.5), all = cost.reduce((a, b) => a + b, 0), total = Math.min(length * 0.82, all * 85);
    let at = 0;
    return cost.map((c) => { const t = { delay: at, duration: (c / all) * total }; at += t.duration; return t; });
  },
};

function skyeInk() {
  const P = window.Spicetify?.Player;
  if (!P?.origin?._state || !P.getProgress || !Spicetify.Playbar || !Spicetify.Platform?.History || !document.body) return setTimeout(skyeInk, 300);

  const KEY = "skye:ink", RTL = /[\u0590-\u08ff]/;
  let on = localStorage.getItem(KEY) === "1", song = "", lines = null, shown = -1, moving = true, ink = null; // ink: the line on the page
  const page = document.createElement("div");
  page.id = "skye-ink";
  page.setAttribute("aria-hidden", "true"); // decoration: the lyrics screen is the readable copy
  const ash = document.createElement("div"); // what is left of the last line; under the page, so new words stay readable
  ash.id = "skye-ash";
  ash.setAttribute("aria-hidden", "true");
  document.body.append(ash, page);
  const pen = document.createElement("canvas").getContext("2d");
  const note = (o) => localStorage.setItem("skye:ink-check", JSON.stringify({ at: new Date().toISOString(), ...o }));

  // ---- lyrics: your own synced ones, then Spotify's, then LRCLIB (the first sources Lyrics Plus uses too) ----
  const usable = (list) => (list?.some((l) => l.text && l.startTime > 0) ? list : null);
  const key = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "");
  const find = async (item) => {
    const uri = item.uri, m = item.metadata ?? {};
    try {
      const own = usable(JSON.parse(localStorage.getItem("lyrics-plus:local-lyrics") || "{}")[uri]?.synced);
      if (own) return { from: "yours", lines: own };
    } catch (e) { console.warn("[skye] own lyrics unreadable", e); }
    try {
      const { lyrics } = await Spicetify.CosmosAsync.get(`https://spclient.wg.spotify.com/color-lyrics/v2/track/${uri.split(":")[2]}?format=json&vocalRemoval=false&market=from_token`);
      const own = lyrics?.syncType === "LINE_SYNCED" && usable(lyrics.lines.map((l) => ({ startTime: +l.startTimeMs, text: l.words === "♪" ? "" : l.words })));
      if (own) return { from: "Spotify", lines: own };
    } catch { /* most songs without lyrics end up here */ }
    const title = String(m.title || item.name || "").replace(/\s*[([](feat|ft|with|prod)\b[^)\]]*[)\]]/gi, "").replace(/\s+-\s+.*$/, "");
    const artist = m.artist_name || item.artists?.[0]?.name || "", long = P.getDuration() / 1000;
    const res = await fetch(`https://lrclib.net/api/search?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist)}`);
    if (!res.ok) throw new Error(`LRCLIB ${res.status}`);
    const best = (await res.json()).filter((c) => c.syncedLyrics && Math.abs(c.duration - long) <= 5 && key(c.trackName).includes(key(title)))
      .sort((a, b) => Math.abs(a.duration - long) - Math.abs(b.duration - long))[0];
    const got = usable(best && skyeInkCore.parse(best.syncedLyrics));
    return got ? { from: "LRCLIB", lines: got } : null;
  };
  // cathedral mode (skye-aura.js) shows the same song: ask once for both. Only a find is kept, so a miss can be tried again
  let asked = "", answer = null;
  const lyricsOf = (item) => {
    if (asked !== item.uri || !answer) {
      asked = item.uri;
      const mine = answer = find(item);
      const drop = () => { if (answer === mine) answer = null; };
      mine.then((got) => got || drop(), drop);
    }
    return answer;
  };
  window.skyeLyrics = lyricsOf;
  const load = async (tell) => {
    const item = P.data?.item, uri = item?.uri;
    song = uri || ""; lines = null; shown = -1; lift();
    if (!/^spotify:track:/.test(song)) return;
    let got = null;
    try { got = await lyricsOf(item); note({ song, from: got?.from ?? "none", lines: got?.lines.length ?? 0 }); }
    catch (e) { note({ song, error: String(e).slice(0, 200) }); }
    if (song !== uri) return; // skipped to another song meanwhile
    lines = got?.lines ?? null;
    if (tell && !lines) Spicetify.showNotification("No synced lyrics for this song, so there is nothing to write");
  };

  // ---- writing ----
  const has = (c) => document.body.classList.contains(c), calm = () => document.hidden || has("skye-still") || has("skye-away");
  // Word by word the line catches light and goes. At most 6 pieces and 14 embers, however long it was.
  const burn = ({ line, spots, wide, size }) => {
    const words = [...line.querySelectorAll("span")], n = Math.min(6, words.length), up = has("skye-angelic"), parts = [];
    for (const a of line.getAnimations({ subtree: true })) a.cancel(); // written long ago
    line.querySelector("i")?.remove();
    for (let g = 0; g < n; g++) {
      const from = Math.floor((g * words.length) / n), to = Math.floor(((g + 1) * words.length) / n), part = document.createElement("div"), mid = spots[(from + to) >> 1];
      part.className = "skye-ink-part";
      part.style.transformOrigin = `${mid.x}px ${mid.y}px`;
      part.append(...words.slice(from, to));
      parts.push(part);
    }
    line.append(...parts);
    const fire = line.cloneNode(true), late = 200 / n;
    fire.classList.add("skye-ink-fire");
    for (const el of ash.querySelectorAll(".skye-ink-line")) el.remove(); // fast songs: one fire at a time
    ash.append(line, fire);
    for (const [g, part] of parts.entries()) {
      const timing = { delay: g * late, fill: "both" }, turn = (g % 2 ? -1 : 1) * (up ? 0.6 : 2.5);
      part.animate({ opacity: [1, 0] }, { ...timing, duration: up ? 300 : 170 });
      fire.children[g].animate(up
        ? { opacity: [0, 1, 0], translate: ["0 0", `0 ${-size * 0.12}px`, `0 ${-size * 0.75}px`], scale: [1, 1.01, 1.05], offset: [0, 0.18, 1] }
        : { opacity: [0, 1, 0.55, 0], translate: ["0 0", "0 0", `0 ${-size * 0.07}px`, `0 ${-size * 0.28}px`], rotate: ["0deg", "0deg", `${turn / 3}deg`, `${turn}deg`], offset: [0, 0.13, 0.5, 1] },
      { ...timing, duration: up ? 1150 : 950, easing: "ease-out" });
    }
    setTimeout(() => { line.remove(); fire.remove(); }, 1400);
    const box = line.style, x0 = parseFloat(box.left), y0 = parseFloat(box.top), room = 14 - ash.querySelectorAll("i").length;
    for (let e = 0; e < room; e++) {
      const k = Math.floor(((e + Math.random()) * words.length) / room), el = document.createElement("i"), drift = (Math.random() - 0.5) * (up ? 30 : 110), rise = (up ? 130 : 90) + Math.random() * 130;
      const late = (k / words.length) * 200 + 60 + Math.random() * 160, duration = 850 + Math.random() * 650, big = 0.6 + Math.random() * 0.9;
      el.style.cssText = `left:${x0 + spots[k].x + (Math.random() - 0.5) * wide[k]}px;top:${y0 + spots[k].y + (Math.random() - 0.4) * size * 0.4}px`;
      ash.append(el);
      el.animate({ opacity: [0, 1, 0.75, 0], translate: ["0 0", `${drift * -0.15}px ${-rise * 0.2}px`, `${drift * 0.7}px ${-rise * 0.62}px`, `${drift}px ${-rise}px`], scale: [big * 0.5, big, big * 0.8, big * 0.25], offset: [0, 0.15, 0.6, 1] },
        { delay: late, duration, easing: "cubic-bezier(.2,.6,.5,1)", fill: "both" });
      setTimeout(() => el.remove(), late + duration + 40);
    }
  };
  const lift = (sung) => { // the old line leaves the page: burnt when it was sung to its end, else a plain fade
    const old = ink; ink = null;
    if (!sung) ash.replaceChildren();
    for (const el of [...page.children]) {
      if (el.dataset.gone) continue;
      el.dataset.gone = "1";
      if (has("skye-still")) { el.remove(); continue; }
      if (sung && el === old?.line && !calm()) { burn(old); continue; }
      el.animate({ opacity: [1, 0] }, { duration: 420, easing: "ease-out", fill: "forwards" });
      setTimeout(() => el.remove(), 430); // not onfinish: a window in the background may never report it
    }
  };
  /** follows the pen: starts where the song is, stops and goes on with it */
  const follow = (a, at) => { a.id = "ink"; a.currentTime = Math.max(0, at); if (!moving) a.pause(); return a; };
  // the light on the tip: one element, one animation for the whole line, on the edge of the wipe
  const candle = ({ line, spots, wide, size, when, end }, rtl, at) => {
    const el = document.createElement("i"), all = end + 380, frames = [{ opacity: 0, offset: 0 }], steps = Math.max(2, Math.min(7, Math.round(80 / when.length))), dir = rtl ? -1 : 1;
    let x, y;
    for (const [k, { delay, duration }] of when.entries()) for (let s = 0; s <= steps; s++) {
      const t = s / steps, along = (t - 0.5) * wide[k]; // the wipe runs from -12% to 112% of the word; on the paper between .097 and .903
      x = spots[k].x + along * dir;
      y = spots[k].y + Math.tan(spots[k].turn / 57.3) * along * dir + (s % 2 ? -0.13 : 0.11) * size;
      frames.push({ opacity: 1, translate: `${x}px ${y}px`, offset: (delay + duration * (0.097 + 0.806 * t)) / all });
    }
    frames[0].translate = frames[1].translate;
    frames.push({ opacity: 0, translate: `${x + size * 0.16 * dir}px ${y - size * 0.3}px`, offset: 1 }); // lifted off the paper
    line.append(el);
    follow(el.animate(frames, { duration: all }), at);
    return el;
  };
  // fresh ink is lit and settles. Lit when the pen gets there, and quicker in a long line, so only the last five or so are ever alight
  const glow = (now) => {
    if (!ink) return;
    const at = now - ink.start;
    if (at > ink.end + 380) ink.pen?.remove(); // by the song's clock: a background window may not run animations
    for (; ink.lit < ink.when.length && ink.when[ink.lit].delay <= at + 150; ink.lit++) {
      const { delay, duration } = ink.when[ink.lit], all = duration + Math.min(1300, (5 * ink.end) / ink.when.length);
      if (at < delay + all && !calm()) follow(ink.line.children[ink.lit].animate({ opacity: [1, 1, 0], offset: [0, duration / all, 1] }, { delay, duration: all, fill: "backwards", pseudoElement: "::after" }), at);
    }
  };
  const write = (i, now) => {
    lift(ink && i === shown + 1 && now - ink.start >= ink.end);
    const { text, startTime } = lines[i], words = String(text || "").replace(/[♪♫]/g, "").split(/\s+/).filter(Boolean);
    const main = document.querySelector(".Root__main-view")?.getBoundingClientRect();
    if (!words.length || !main?.width) return;
    const side = document.querySelector(".Root__right-sidebar")?.getBoundingClientRect(), right = side?.width ? side.right : main.right;
    const W = right - main.left - 48, H = main.height - 48, rtl = RTL.test(text);
    let seed = i * 7919 + words.length * 31 + 7;
    const rand = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }; // same line, same handwriting
    const line = document.createElement("div");
    line.className = "skye-ink-line";
    line.style.cssText = `left:${main.left + 24}px;top:${main.top + 24}px;width:${W}px;height:${H}px`;
    page.append(line);
    pen.font = `100px ${getComputedStyle(line).fontFamily}`;
    const widths = words.map((w) => pen.measureText(w).width), { size, words: spots } = skyeInkCore.layout(widths, W, H, rand, rtl);
    line.style.fontSize = `${size}px`;
    const length = (lines[i + 1]?.startTime ?? startTime + 5000) - startTime, when = skyeInkCore.timing(words, length), still = has("skye-still");
    for (const [k, word] of words.entries()) {
      const el = document.createElement("span");
      el.textContent = el.dataset.word = word;
      el.dir = rtl ? "rtl" : "ltr";
      el.style.cssText = `left:${spots[k].x}px;top:${spots[k].y}px;rotate:${spots[k].turn}deg`;
      line.append(el);
      if (still) continue;
      const hidden = rtl ? "inset(-30% -12% -30% 112%)" : "inset(-30% 112% -30% -12%)";
      follow(el.animate({ clipPath: [hidden, "inset(-30% -12% -30% -12%)"] }, { ...when[k], easing: "linear", fill: "backwards" }), now - startTime);
    }
    ink = { line, spots, wide: widths.map((w) => (w * size) / 100), size, when, start: startTime, end: when.at(-1).delay + when.at(-1).duration, lit: 0, pen: null };
    if (!calm() && now - startTime < ink.end) ink.pen = candle(ink, rtl, now - startTime);
  };

  // ---- the clock ----
  const here = () => { if (document.body.classList.contains("skye-cathedral")) return false; const p = Spicetify.Platform.History.location?.pathname ?? ""; return p === "/" || /^\/(playlist\/|collection\/tracks)/.test(p); };
  const tick = (tell) => {
    if (!on || !here()) { if (shown !== -1) { shown = -1; lift(); } return; }
    if ((P.data?.item?.uri || "") !== song) return void load(tell === true);
    if (moving !== P.isPlaying()) {
      moving = !moving;
      for (const a of page.getAnimations({ subtree: true })) if (a.id === "ink") moving ? a.play() : a.pause();
    }
    if (!lines) return;
    const now = P.getProgress() + 120; // the pen sets off a touch before the voice
    let i = lines.length - 1;
    while (i >= 0 && lines[i].startTime > now) i--;
    if (i !== shown) { if (i < 0) lift(); else write(i, now); shown = i; }
    glow(now);
  };
  setInterval(() => { if (!document.hidden) tick(); }, 100);

  const label = () => (on ? "Handwritten lyrics: on" : "Write the lyrics on the page");
  const button = new Spicetify.Playbar.Button(label(), '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10.6 2.2l2.6 2.6-6.4 6.4-3.4.8.8-3.4zM1.5 14.6c2-1.3 3.2.7 5 0s2.600-1 4.200-.2 2.300.4 3.800-.4"/></svg>', () => {
    on = !on;
    localStorage.setItem(KEY, on ? "1" : "0");
    button.active = on; button.label = label();
    song = ""; // look the lyrics up again, so a failed search gets another chance
    if (on && !here()) Spicetify.showNotification("On. Open Home or a playlist to see it");
    tick(true);
  });
  button.active = on;
  button.element.classList.add("skye-pen");
}
if (typeof module !== "undefined") module.exports = skyeInkCore; else skyeInk();
