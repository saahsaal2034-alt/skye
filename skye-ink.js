// @ts-check
// Skye handwriting: the synced lyrics write themselves on Home and playlist pages, word by word, where the page is empty. On/off with the pen button in the player.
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
  /** The whole song as words: [{ text, line, at, write, gone }], ms of song time. Never more than three are due at once. */
  plan(lines) {
    const out = [];
    for (const [line, { text, startTime }] of lines.entries()) {
      const words = String(text || "").replace(/[♪♫]/g, "").split(/\s+/).filter(Boolean);
      if (!words.length) continue;
      const cost = (w) => w.length + 1.5, all = words.reduce((a, w) => a + cost(w), 0);
      const length = (lines[line + 1]?.startTime ?? startTime + 5000) - startTime, per = Math.min((length * 0.86) / all, 165);
      const groups = [];
      for (const w of words) { // words sung faster than three a second share a stroke, or nobody could read them
        const last = groups.at(-1);
        if (last && cost(last) * per < 330 && last.length + w.length < 15) groups[groups.length - 1] += ` ${w}`; else groups.push(w);
      }
      if (groups.length > 1 && cost(groups.at(-1)) * per < 250 && groups.at(-2).length < 13) groups.push(groups.splice(-2).join(" "));
      let at = startTime;
      for (const g of groups) {
        const slot = cost(g) * per;
        out.push({ text: g, line, at, write: Math.min(slot, g.length * 75 + 140) });
        at += slot;
      }
    }
    for (const [i, t] of out.entries()) {
      const next = out.findIndex((o) => o.line > t.line), turn = next < 0 ? Infinity : out[next === i + 1 ? i + 2 : next]?.at ?? Infinity; // a new line finds only the last word of the old one
      t.gone = Math.min(t.at + t.write + 2300, out[i + 3]?.at ?? Infinity, turn);
    }
    return out;
  },
  /** Where the page is full. rects: [left, top, right, bottom, weight]. -> covered(l, t, r, b) = share of that box, 0 = empty scenery */
  chart(rects, W, H) {
    const C = 10, cols = Math.ceil(W / C) + 1, rows = Math.ceil(H / C) + 1, sum = new Float32Array(cols * rows);
    for (const [l, t, r, b, weight = 1] of rects) {
      const x1 = Math.min(cols - 1, Math.ceil(r / C)), y1 = Math.min(rows - 1, Math.ceil(b / C));
      for (let y = Math.max(0, Math.floor(t / C)); y < y1; y++) for (let x = Math.max(0, Math.floor(l / C)); x < x1; x++) { const k = (y + 1) * cols + x + 1; sum[k] = Math.max(sum[k], weight); }
    }
    for (let y = 1; y < rows; y++) for (let x = 1, row = 0; x < cols; x++) { row += sum[y * cols + x]; sum[y * cols + x] = row + sum[(y - 1) * cols + x]; }
    const at = (v, most) => Math.min(most - 1, Math.max(0, Math.round(v / C)));
    return (l, t, r, b) => {
      const x0 = at(l, cols), x1 = at(r, cols), y0 = at(t, rows) * cols, y1 = at(b, rows) * cols, area = (x1 - x0) * (y1 - y0) / cols;
      return area ? (sum[y1 + x1] - sum[y0 + x1] - sum[y1 + x0] + sum[y0 + x0]) / area : 1;
    };
  },
  /** The best open spot for one word. `wide` = its width at 100px, `prev` = the word before it in this line, `others` = words still on the page. -> { x, y, w, h, size }, x/y = centre */
  place({ covered, W, H, wide, base, prev, others, rand, rtl }) {
    const dir = rtl ? -1 : 1, lead = 0.25 + rand() * 0.9, fall = -0.15 + rand() * 1.15; // where the hand would like to go on
    const tx = W * (rtl ? 0.92 - rand() * 0.5 : 0.08 + rand() * 0.5), ty = H * (0.08 + rand() * 0.5);
    let best = null;
    for (const scale of [1, 0.82, 0.66, 0.52]) {
      const size = Math.min(base * scale, ((W - 24) * 100) / wide), w = (wide * size) / 100, h = size * 1.05;
      for (let y = h / 2 + 10; y <= H - h / 2 - 10; y += 18) for (let x = w / 2 + 12; x <= W - w / 2 - 12 + 0.5; x += 24) {
        if (others.some((o) => Math.abs(o.x - x) < (o.w + w) / 2 + 14 && Math.abs(o.y - y) < (o.h + h) / 2 * 0.9)) continue;
        const l = x - w / 2, r = x + w / 2, t = y - h / 2, b = y + h / 2;
        let cost = covered(l - 8, t, r + 8, b) * 90 + covered(l - size * 0.6, t - size * 0.5, r + size * 0.6, b + size * 0.5) * 5 + (1 - scale) * 3.2;
        if (best && cost >= best.cost) continue;
        let way = Math.hypot((x - tx) / W, (y - ty) / H) * 2 + (others.some((o) => (x - o.x) * dir < 0 && y - o.y > -base * 1.2 && y - o.y < base * 0.8) ? 3 : 0); // a fresh start, up where a page begins, and never where it reads as coming before a word still there
        if (prev) {
          const gap = (x - prev.x) * dir - (prev.w + w) / 2, down = y - prev.y;
          const back = down < -base * 0.45 || (down < base * 0.8 && gap < base * 0.1); // would be read before the last word
          way = Math.min(way + 2, back ? 9 : Math.hypot(gap - lead * base, (down - fall * base) * 1.3) / (base * 3));
        }
        cost += way;
        if (!best || cost < best.cost) best = { x, y, w, h, size, cost };
      }
    }
    return best;
  },
};

function skyeInk() {
  const P = window.Spicetify?.Player;
  if (!P?.origin?._state || !P.getProgress || !Spicetify.Playbar || !Spicetify.Platform?.History || !document.body) return setTimeout(skyeInk, 300);

  const KEY = "skye:ink", RTL = /[\u0590-\u08ff]/;
  let on = localStorage.getItem(KEY) === "1", song = "", words = null, moving = true, where = "", scrolled = 0;
  const shown = new Map(); // word of the plan -> what is on the page: { el, spot }, or {} once it stepped aside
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
    song = uri || ""; words = null; clear();
    if (!/^spotify:track:/.test(song)) return;
    let got = null;
    try { got = await lyricsOf(item); note({ song, from: got?.from ?? "none", lines: got?.lines.length ?? 0 }); }
    catch (e) { note({ song, error: String(e).slice(0, 200) }); }
    if (song !== uri) return; // skipped to another song meanwhile
    words = got ? skyeInkCore.plan(got.lines) : null;
    if (tell && !words) Spicetify.showNotification("No synced lyrics for this song, so there is nothing to write");
  };

  // ---- writing ----
  const has = (c) => document.body.classList.contains(c), calm = () => document.hidden || has("skye-still") || has("skye-away");
  /** the main view's free room. Looking at every text and picture stalls a big page (0.2 s on Home), so a look lasts 20 s, or until the page moves */
  let room = null, hand = {}, handled = 0; // hand: the font of this mode; handled: when the pointer last moved
  addEventListener("resize", () => { room = null; });
  addEventListener("pointermove", () => { handled = performance.now(); }, { passive: true });
  const look = (line) => {
    const main = document.querySelector(".Root__main-view"), box = main?.getBoundingClientRect();
    if (!box?.width) return null;
    if (room && room.at > scrolled && (room.line === line || performance.now() - room.at < 20000)) return room;
    const rects = [], range = document.createRange(), M = 6;
    const add = (r, clip, weight) => {
      const l = Math.max(r.left, clip.left, box.left), t = Math.max(r.top, clip.top, box.top), e = Math.min(r.right, clip.right, box.right), b = Math.min(r.bottom, clip.bottom, box.bottom);
      if (e - l > 3 && b - t > 3) rects.push([l - box.left - M, t - box.top - M, e - box.left + M, b - box.top + M, weight]);
    };
    const off = new Set(); // shelves out of sight need no closer look
    for (const el of main.querySelectorAll("section")) { const r = el.getBoundingClientRect(); if (r.bottom < box.top || r.top > box.bottom) off.add(el); }
    for (const el of main.querySelectorAll("img, button, input, [role='button'], .view-homeShortcutsGrid-shortcut, .main-card-card, [data-encore-id='card']")) { if (off.has(el.closest("section"))) continue; const r = el.getBoundingClientRect(); if (r.height < box.height * 0.8) add(r, r); }
    for (const el of main.querySelectorAll("[role='row']")) { const r = el.getBoundingClientRect(); add(r, r, 0.055); } // the gaps in a table are the last resort
    const texts = document.createTreeWalker(main, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, (n) => n.nodeType === 3 ? NodeFilter.FILTER_ACCEPT : off.has(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP);
    for (let n; (n = texts.nextNode());) {
      if (!n.data.trim() || !n.parentElement) continue;
      const clip = n.parentElement.getBoundingClientRect();
      if (clip.bottom < box.top || clip.top > box.bottom || !clip.width) continue;
      range.selectNodeContents(n);
      add(range.getBoundingClientRect(), clip);
    }
    return (room = { line, at: performance.now(), box, covered: skyeInkCore.chart(rects, box.width, box.height) });
  };
  const sweep = (el, ms) => setTimeout(() => el.remove(), ms); // not onfinish: a window in the background may never report it
  // the word catches light and goes: one piece, at most five embers
  const burn = (el, { x, y, w, size }) => {
    const up = has("skye-angelic"), turn = (Math.random() < 0.5 ? -1 : 1) * 2.5;
    for (const a of el.getAnimations({ subtree: true })) a.cancel(); // written long ago
    const fire = el.cloneNode(true);
    fire.classList.add("skye-ink-fire");
    ash.append(el, fire);
    el.animate({ opacity: [1, 0] }, { duration: up ? 240 : 90, fill: "both" }); // white must not linger over the red: together they are pink
    fire.animate(up
      ? { opacity: [0, 0.9, 0], translate: ["0 0", `0 ${-size * 0.1}px`, `0 ${-size * 0.7}px`], scale: [1, 1.01, 1.04], offset: [0, 0.2, 1] }
      : { opacity: [0, 1, 0.55, 0], translate: ["0 0", "0 0", `0 ${-size * 0.08}px`, `0 ${-size * 0.35}px`], rotate: ["0deg", "0deg", `${turn / 3}deg`, `${turn}deg`], offset: [0, 0.16, 0.5, 1] },
    { duration: up ? 1250 : 1050, easing: "ease-out", fill: "both" });
    sweep(el, 1300); sweep(fire, 1300);
    for (let e = Math.min(5, 14 - ash.querySelectorAll(":scope > i").length); e > 0; e--) {
      const dot = document.createElement("i"), drift = (Math.random() - 0.5) * (up ? 24 : 70), rise = 50 + Math.random() * 80, delay = Math.random() * 260, duration = 800 + Math.random() * 600, big = 0.45 + Math.random() * 0.6;
      dot.style.cssText = `left:${x + (Math.random() - 0.5) * w}px;top:${y + (Math.random() - 0.4) * size * 0.4}px`;
      ash.append(dot);
      dot.animate({ opacity: [0, 1, 0.75, 0], translate: ["0 0", `${drift * -0.15}px ${-rise * 0.2}px`, `${drift * 0.7}px ${-rise * 0.62}px`, `${drift}px ${-rise}px`], scale: [big * 0.5, big, big * 0.8, big * 0.25], offset: [0, 0.15, 0.6, 1] },
        { delay, duration, easing: "cubic-bezier(.2,.6,.5,1)", fill: "both" });
      sweep(dot, delay + duration + 40);
    }
  };
  const leave = ({ el, spot }, sung) => {
    if (!el) return;
    el.dataset.gone = "1";
    if (has("skye-still")) return el.remove();
    if (sung && !calm()) return burn(el, spot);
    el.animate({ opacity: [1, 0] }, { duration: 420, easing: "ease-out", fill: "forwards" });
    sweep(el, 430);
  };
  const clear = () => { for (const word of shown.values()) leave(word); shown.clear(); };
  /** the words on the page step aside and do not come back: the page moved under them */
  const aside = () => { for (const [word, on] of shown) { leave(on); shown.set(word, {}); } };
  /** follows the pen: starts where the song is, stops and goes on with it */
  const follow = (a, at) => { a.id = "ink"; a.currentTime = at; if (!moving) a.pause(); };
  let last = null; // the word written before this one
  const write = (word, now) => {
    const i = words.indexOf(word), view = look(word.line), rtl = RTL.test(word.text);
    if (!view) return {};
    const { box, covered } = view, W = box.width, H = box.height;
    let seed = i * 7919 + word.text.length * 31 + 7;
    const rand = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }; // same word, same hand
    rand();
    const el = document.createElement("div"), ink = document.createElement("span");
    el.className = "skye-ink-line";
    page.append(el);
    if (hand.of !== has("skye-angelic")) hand = { of: has("skye-angelic"), font: getComputedStyle(el).fontFamily };
    pen.font = `100px ${hand.font}`;
    const base = Math.min(H * 0.125, 104) * (word.text.length < 4 ? 0.86 : 1);
    const spot = skyeInkCore.place({ covered, W, H, wide: pen.measureText(word.text).width, base, prev: last?.i === i - 1 && words[i - 1].line === word.line ? last.spot : null, others: [...page.children, ...ash.children].map((e) => e.spot).filter(Boolean), rand, rtl });
    if (!spot) { el.remove(); return {}; } // no room left between the words still here
    last = { i, spot };
    el.spot = spot;
    const { w, size } = spot, x = box.left + spot.x, y = box.top + spot.y, turn = -2 + (rand() - 0.5) * 7;
    el.style.cssText = `left:${x - w / 2}px;top:${y - size * 0.65}px;width:${w}px;height:${size * 1.3}px;font-size:${size}px;rotate:${turn}deg`;
    ink.textContent = ink.dataset.word = word.text;
    ink.dir = rtl ? "rtl" : "ltr";
    el.append(ink);
    const on = { el, spot: { ...spot, x, y } }, at = now - word.at;
    if (has("skye-still")) return on;
    const hidden = rtl ? "inset(-30% -12% -30% 112%)" : "inset(-30% 112% -30% -12%)", all = word.write + 1500;
    follow(ink.animate({ clipPath: [hidden, "inset(-30% -12% -30% -12%)"] }, { duration: word.write, fill: "backwards" }), at);
    if (calm()) return on;
    // fresh ink is lit and settles; the light on the pen runs along the edge of the wipe
    follow(ink.animate({ opacity: [1, 1, 0], offset: [0, word.write / all, 1] }, { duration: all, fill: "backwards", pseudoElement: "::after" }), at);
    if (at > word.write) return on;
    const tip = document.createElement("i"), dir = rtl ? -1 : 1, steps = Math.max(3, Math.min(14, word.text.length * 2)), end = word.write + 380, frames = [];
    for (let s = 0; s <= steps; s++) { // the wipe runs from -12% to 112% of the word; on the paper between .097 and .903
      frames.push({ opacity: 1, translate: `${w / 2 + (s / steps - 0.5) * w * dir}px ${size * (0.65 + (s % 2 ? -0.12 : 0.1))}px`, offset: (word.write * (0.097 + (0.806 * s) / steps)) / end });
    }
    frames.unshift({ ...frames[0], opacity: 0, offset: 0 });
    frames.push({ opacity: 0, translate: `${w / 2 + (w / 2 + size * 0.16) * dir}px ${size * 0.3}px`, offset: 1 }); // lifted off the paper
    el.append(tip);
    follow(tip.animate(frames, { duration: end, fill: "both" }), at);
    return { ...on, tip, end };
  };

  // ---- the clock ----
  const here = () => { if (document.body.classList.contains("skye-cathedral")) return false; const p = Spicetify.Platform.History.location?.pathname ?? ""; return p === "/" || /^\/(playlist\/|collection\/tracks)/.test(p); };
  const tick = (tell) => {
    if (!on || !here()) return clear();
    if ((P.data?.item?.uri || "") !== song) return void load(tell === true);
    if (moving !== P.isPlaying()) {
      moving = !moving;
      for (const a of page.getAnimations({ subtree: true })) if (a.id === "ink") moving ? a.play() : a.pause();
    }
    const path = Spicetify.Platform.History.location?.pathname, now = P.getProgress() + 120; // the pen sets off a touch before the voice
    if (path !== where || performance.now() - scrolled < 250) { where = path; room = null; aside(); }
    if (!words) return;
    const soon = now + 60, due = words.filter((w) => w.at <= soon && soon < w.gone), rest = performance.now() - scrolled < 250 || (!room && performance.now() - handled < 150);
    for (const [word, on] of shown) {
      if (!due.includes(word)) { shown.delete(word); leave(on, soon >= word.gone && soon - word.gone < 700); }
      else if (on.tip && now - word.at > on.end) { on.tip.remove(); on.tip = null; } // by the song's clock: a background window may not run animations
    }
    for (const word of due) if (!shown.has(word)) shown.set(word, rest ? {} : write(word, now));
  };
  addEventListener("scroll", (e) => { if (e.target instanceof Element && e.target.closest(".Root__main-view")) scrolled = performance.now(); }, { passive: true, capture: true });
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
