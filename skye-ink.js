// @ts-check
// Skye handwriting: the synced lyrics write themselves on Home and playlist pages, word by word, where the page is empty: loud words strike, quiet ones are breathed, all of them move with the beat. On/off with the pen button in the player.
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
  /** Spotify's analysis of the song -> how loud it is (0..1, measured against the song itself), where the beats are, where sounds begin. null = nothing usable */
  hear(a) {
    const segs = (a?.segments ?? []).filter((s) => s.start >= 0 && s.loudness_max <= 5).map((s) => ({ at: s.start * 1000, end: (s.start + s.duration) * 1000, db: s.loudness_max, sure: s.confidence }));
    if (segs.length < 8) return null;
    const by = segs.map((s) => s.db).sort((x, y) => x - y), lo = by[Math.floor(by.length * 0.15)], span = Math.max(3, by[Math.floor(by.length * 0.95)] - lo);
    const mean = (from, to) => {
      let sum = 0, all = 0;
      for (const s of segs) { const len = Math.min(s.end, to) - Math.max(s.at, from); if (len > 0) { sum += len * Math.min(1, Math.max(0, (s.db - lo) / span)); all += len; } }
      return all ? sum / all : 0;
    };
    const loud = (from, to) => 0.5 * mean(from, to) + 0.5 * mean(from - 2500, to + 2500); // the word, and the part of the song it stands in
    const bars = (a.bars ?? []).map((x) => x.start);
    return {
      loud,
      beats: (a.beats ?? []).map((x) => ({ at: x.start * 1000, power: mean(x.start * 1000 - 40, x.start * 1000 + 220) * (bars.some((t) => Math.abs(t - x.start) < 0.04) ? 1 : 0.6) })),
      onset: (ms) => segs.reduce((best, s) => (s.sure > 0.25 && Math.abs(s.at - ms) < Math.min(130, Math.abs(best - ms) || 130) ? s.at : best), NaN),
    };
  },
  /** No analysis: lines that come back are the chorus, and a chorus is sung louder */
  guess(lines) {
    const key = (t) => String(t || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ""), seen = {};
    for (const l of lines) seen[key(l.text)] = (seen[key(l.text)] || 0) + 1;
    return lines.map((l) => 0.42 + (seen[key(l.text)] > 1 ? 0.24 : 0) + (/!/.test(l.text) ? 0.12 : 0));
  },
  /** What a word means shows in how it stands there */
  ways: [
    ["sink", /^(fall|falls|falling|fallen|fell|down|drown\w*|sink\w*|rain\w*|tears?|cry|crying|cried|دموع\S*|مطر)$/],
    ["rise", /^(rise|rising|fly|flying|high|higher|sky|heaven\w*|angels?|dream\w*|float\w*|wings?|stars?|سما\S*|نجوم)$/],
    ["throb", /^(hearts?|heartbeat|love|loves|loved|loving|alive|قلب\S*|حب\S*)$/],
    ["blaze", /^(burn\w*|fire|flames?|hell|light|lights|sun|نار\S*)$/],
    ["shiver", /^(cold|shak\w+|scared|afraid|fear\w*|scream\w*|shiver\w*|ghosts?|خوف\S*)$/],
    ["drift", /^(gone|away|leav\w+|left|goodbye|lost|lose|losing|alone|lonely|fad\w+|forget\w*|وداع\S*|وحيد\S*)$/],
  ],
  wayOf(text) {
    const words = text.toLowerCase().split(" ").map((w) => w.replace(/^[^\p{L}]+|[^\p{L}]+$|['’]\w+$/gu, ""));
    return skyeInkCore.ways.find(([, is]) => words.some((w) => is.test(w)))?.[0] ?? "";
  },
  /** The whole song as words: [{ text, line, at, write, gone, power, way }], ms of song time. Never more than three are due at once. */
  plan(lines, music) {
    const out = [], guess = skyeInkCore.guess(lines);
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
        const start = at === startTime ? at : Math.max(music?.onset(at) || at, out.at(-1).at + 90); // on the sound itself, where one begins close by
        out.push({ text: g, line, at: start, write: Math.min(slot, g.length * 75 + 140), way: skyeInkCore.wayOf(g), power: music ? music.loud(start, start + slot) : guess[line] + (g === groups.at(-1) ? 0.1 : 0) - (g.length < 4 ? 0.12 : 0) });
        at += slot;
      }
    }
    for (const [i, t] of out.entries()) {
      const next = out.findIndex((o) => o.line > t.line), turn = next < 0 ? Infinity : out[next === i + 1 ? i + 2 : next]?.at ?? Infinity; // a new line finds only the last word of the old one
      t.gone = Math.min(t.at + t.write + 2300, out[i + 3]?.at ?? Infinity, turn);
    }
    // the top quarter of a song strikes. Counted within the song, so a lullaby has its big words too, and a loud song is not all shouting
    const by = out.map((t) => t.power).sort((x, y) => x - y), top = by[Math.floor(by.length * 0.75)], low = by[Math.floor(by.length * 0.25)];
    for (const [i, t] of out.entries()) t.kind = t.power >= top && t.power > low + 0.05 && t.text.length > 2 && out[i - 1]?.kind !== "strike" ? "strike" : t.power <= low && t.power < top - 0.05 ? "breath" : "";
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
  place({ covered, W, H, wide, tall = 1.05, base, prev, others, rand, rtl }) {
    const dir = rtl ? -1 : 1, lead = 0.2 + rand() * 0.7, fall = -0.15 + rand() * 1.15; // where the hand would like to go on
    const tx = W * (rtl ? 0.94 - rand() * 0.3 : 0.06 + rand() * 0.3), ty = H * (0.08 + rand() * 0.5);
    let best = null;
    for (const scale of [1, 0.84, 0.7, 0.58]) {
      const size = Math.min(base * scale, ((W - 24) * 100) / wide), w = (wide * size) / 100, h = size * tall;
      for (let y = h / 2 + 10; y <= H - h / 2 - 10; y += 18) for (let x = w / 2 + 12; x <= W - w / 2 - 12 + 0.5; x += 24) {
        if (others.some((o) => Math.abs(o.x - x) < (o.w + w) / 2 + 14 + size * 0.3 && Math.abs(o.y - y) < (o.h + h) / 2 * 0.9)) continue;
        const l = x - w / 2, r = x + w / 2, t = y - h / 2, b = y + h / 2;
        let cost = covered(l - 8, t, r + 8, b) * 160 + covered(l - size * 0.6, t - size * 0.5, r + size * 0.6, b + size * 0.5) * 5 + (1 - scale) * 3.2;
        if (best && cost >= best.cost) continue;
        let way = Math.hypot((x - tx) / W, (y - ty) / H) * 2 + (others.some((o) => (x - o.x) * dir < 0 && y - o.y > -base * 1.2 && y - o.y < base * 0.8) ? (prev ? 9 : 3) : 0); // a fresh start, up where a page begins, and never where it reads as coming before a word still there
        if (prev) {
          const gap = (x - prev.x) * dir - (prev.w + w) / 2, down = y - prev.y;
          const back = down < -base * 0.45 || (down < base * 0.8 && gap < base * 0.1); // would be read before the last word
          way = Math.min(way + (down < -base * 0.45 ? 8 : 2), back ? 12 : Math.hypot(gap - lead * base, (down - fall * base) * 1.3) / (base * 3));
        }
        cost += way;
        if (!best || cost < best.cost) best = { x, y, w, h, size, cost };
      }
    }
    return best;
  },
  /** One value that jumps on every hit and falls back. hits: [{ t, p }] -> keyframes [{ v, offset }] over `all` ms */
  pulse(hits, all, rest, jump) {
    const out = [{ t: 0, v: rest(0) }];
    for (const [i, { t, p }] of hits.entries()) {
      if (t < 60 || t > all - 40) continue;
      const back = Math.min(t + 330, (hits[i + 1]?.t ?? all) - 55, all);
      if (t - 50 > out.at(-1).t) out.push({ t: t - 50, v: rest(t) });
      if (t > out.at(-1).t) out.push({ t, v: rest(t) + jump * p });
      if (back > t) out.push({ t: back, v: rest(back) });
    }
    if (out.at(-1).t < all) out.push({ t: all, v: rest(all) });
    return out.map(({ t, v }) => ({ v, offset: t / all }));
  },
};

function skyeInk() {
  const P = window.Spicetify?.Player;
  if (!P?.origin?._state || !P.getProgress || !Spicetify.Playbar || !Spicetify.Platform?.History || !document.body) return setTimeout(skyeInk, 300);

  const KEY = "skye:ink", RTL = /[\u0590-\u08ff]/;
  let on = localStorage.getItem(KEY) === "1", song = "", words = null, music = null, moving = true, where = "", scrolled = 0;
  const shown = new Map(); // word of the plan -> what is on the page: { el, spot }, or {} once it stepped aside
  // the ink's own sheet: inside a shadow root none of Spotify's rules are tried on a moving word (three quarters of the cost)
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    .line { position: absolute; font-family: Gabriola, "Segoe Script", "Segoe UI", cursive; font-weight: 400; line-height: 1.3; color: var(--skye-strong); font-feature-settings: "ss04"; }
    .line span { position: absolute; left: 50%; top: 50%; translate: -50% -50%; white-space: nowrap; text-shadow: 0 0 3px rgba(var(--skye-bg-rgb), .9), 0 2px 16px rgba(var(--skye-bg-rgb), .85); }
    /* fresh ink, lit. Short glow: the wipe would cut a wide one with a straight edge */
    .line span::after { content: attr(data-word); position: absolute; left: 0; top: 0; opacity: 0; text-shadow: 0 0 .03em rgb(var(--skye-accent-rgb)), 0 0 .07em rgba(var(--skye-accent-rgb), .9), 0 0 .16em rgba(var(--skye-accent-rgb), .7); }
    :host(.up) .line span::after { color: var(--skye-accent-ink); }
    /* loud words get the full flourishes of the hand, quiet ones are thin ink */
    .strike { font-feature-settings: "ss06"; }
    .strike.other { font-feature-settings: "ss07"; }
    .breath span { opacity: .82; }
    .line span::after { will-change: opacity; }
    .line, .line span { will-change: scale, translate, opacity; }   /* moved as a picture, not drawn again at every size */
    .fire span { color: var(--skye-accent); text-shadow: 0 0 .02em rgb(var(--skye-accent-rgb)), 0 0 .08em rgba(var(--skye-accent-rgb), .55); }
    .fire span::after { content: none; }
    /* eaten paper: the letters drift up behind still holes, so they crumble as they rise. One element, gone in 1.3 s */
    :host(:not(.up)) .fire {
      --hole: transparent 0 14%, #000 56%;
      --holes: radial-gradient(48% 30% at 30% 40%, var(--hole)) 0 0 / 23px 31px, radial-gradient(30% 50% at 62% 55%, var(--hole)) 5px 9px / 41px 29px, radial-gradient(60% 36% at 45% 60%, var(--hole)) 11px 3px / 59px 47px, radial-gradient(26% 44% at 70% 30%, var(--hole)) 0 13px / 37px 61px;
      -webkit-mask: var(--holes); mask: var(--holes); -webkit-mask-composite: source-in; mask-composite: intersect;
    }`);
  const layer = (id) => {
    const host = document.createElement("div"), root = host.attachShadow({ mode: "open" });
    host.id = id;
    host.setAttribute("aria-hidden", "true"); // decoration: the lyrics screen is the readable copy
    root.adoptedStyleSheets = [sheet];
    return root;
  };
  const glow = document.createElement("canvas"), haze = glow.getContext("2d"); // the light words throw into the room, behind the whole interface. Soft, so an eighth of the size will do: a window-wide layer per word filled the graphics memory
  glow.id = "skye-ink-glow"; glow.hidden = true; glow.setAttribute("aria-hidden", "true");
  const ash = layer("skye-ash"); // what is left of the last words; under the page, so new ones stay readable
  const page = layer("skye-ink");
  const sky = document.createElement("canvas"), air = sky.getContext("2d"); // every spark, on one canvas: as elements each one was restyled every frame
  sky.id = "skye-ink-sparks";
  sky.setAttribute("aria-hidden", "true");
  sky.hidden = true;
  document.body.append(glow, ash.host, page.host, sky);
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
  // how the song sounds. Spotify has no analysis for some songs, then the lyrics alone decide
  const listen = async (uri) => {
    try {
      const late = new Promise((_, no) => setTimeout(no, 4000, new Error("too slow")));
      return skyeInkCore.hear(await Promise.race([Spicetify.CosmosAsync.get(`https://spclient.wg.spotify.com/audio-attributes/v1/audio-analysis/${uri.split(":")[2]}?format=json`), late]));
    } catch { return null; }
  };
  const load = async (tell) => {
    const item = P.data?.item, uri = item?.uri;
    song = uri || ""; words = music = null; clear();
    if (!/^spotify:track:/.test(song)) return;
    let got = null, heard = null;
    try { [got, heard] = await Promise.all([lyricsOf(item), listen(uri)]); note({ song, from: got?.from ?? "none", lines: got?.lines.length ?? 0, heard: heard?.beats.length ?? 0 }); }
    catch (e) { note({ song, error: String(e).slice(0, 200) }); }
    if (song !== uri) return; // skipped to another song meanwhile
    music = heard;
    fit(); dip(); // the slow part of the first spark, before anyone is watching
    words = got ? skyeInkCore.plan(got.lines, music) : null;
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
  const drop = (el) => { const all = el.getAnimations({ subtree: true }); el.remove(); for (const a of all) a.cancel(); }; // the page keeps a removed word for as long as one of its paused animations is not cancelled
  const sweep = (el, ms) => setTimeout(() => drop(el), ms); // not onfinish: a window in the background may never report it
  // ---- sparks: each is { draw(now) -> false when it is over }. The canvas sleeps when there are none ----
  const sparks = new Set(), dot = document.createElement("canvas");
  let tint = "", heard = 0, then = 0; // heard: a clock that stops with the music
  dot.width = dot.height = 64;
  const dip = () => { // the light in this song's colour
    const style = getComputedStyle(page.host), accent = style.getPropertyValue("--skye-accent-rgb").trim(), core = style.getPropertyValue("--ink-core").trim(), key = `${accent}|${core}`;
    if (key === tint) return;
    tint = key; screw();
    const c = dot.getContext("2d"), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [at, rgb, a] of [[0, core, 1], [0.1, core, 0.9], [0.2, accent, 0.75], [0.42, accent, 0.24], [0.7, accent, 0.06], [1, accent, 0]]) g.addColorStop(at, `rgba(${rgb},${a})`);
    c.clearRect(0, 0, 64, 64); c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  };
  const bulb = document.createElement("canvas"), lamps = new Set(), SOFT = 8; // lamps: { x, y, w, h, room, all, born, from, out }
  bulb.width = bulb.height = 64;
  const screw = () => { // the lamp in this mode's colours
    const style = getComputedStyle(page.host), [accent, paper] = ["accent", "bg"].map((n) => style.getPropertyValue(`--skye-${n}-rgb`).trim()), c = bulb.getContext("2d"), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [at, rgb, a] of has("skye-angelic") ? [[0, paper, 0.9], [0.34, paper, 0.5], [0.6, accent, 0.2], [1, accent, 0]] : [[0, accent, 0.72], [0.36, accent, 0.34], [0.68, accent, 0.1], [1, accent, 0]]) g.addColorStop(at, `rgba(${rgb},${a})`);
    c.clearRect(0, 0, 64, 64); c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  };
  /** how bright a lamp is now; its road is a list of { v, offset } */
  const shine = ({ room, all, born }) => {
    const t = Math.min(1, Math.max(0, (heard - born) / all)), i = Math.max(1, room.findIndex((k) => k.offset >= t)), a = room[i - 1], b = room[i];
    return Math.min(1, a.v + (b.v - a.v) * Math.min(1, Math.max(0, (t - a.offset) / (b.offset - a.offset || 1))));
  };
  const glimmer = (now) => {
    haze.clearRect(0, 0, glow.width, glow.height);
    for (const l of lamps) {
      const left = l.out ? 1 - (now - l.out) / 600 : 1;
      if (left <= 0) { lamps.delete(l); continue; }
      haze.globalAlpha = l.out ? l.from * left * left : shine(l);
      haze.drawImage(bulb, (l.x - l.w / 2) / SOFT, (l.y - l.h / 2) / SOFT, l.w / SOFT, l.h / SOFT);
    }
    if (!lamps.size) glow.hidden = true;
  };
  const put = (x, y, size, alpha) => { if (alpha > 0.01) { air.globalAlpha = Math.min(1, alpha); air.drawImage(dot, x - size / 2, y - size / 2, size, size); } };
  // ---- one clock for everything that moves. Each animation on its own made Spotify redraw the whole window at the monitor's full rate; now one picture shows them all ----
  const acts = new Set(), FRAME = 11; // FRAME: ms to wait before asking for the next picture, 60 to 75 a second on any monitor
  const beat = window.skyeBeat = { on: false, next: null }; // next: the castle (skye.js) waiting to be drawn in the same picture
  const fly = (now) => {
    const gone = Math.max(0, now - then);
    then = now;
    const castle = beat.next; beat.next = null; castle?.(now);
    if (moving) heard += Math.min(100, gone);
    for (const act of acts) {
      if (act.song && !moving) continue;
      if (act.a.playState === "idle" || !act.a.effect.target?.isConnected) { acts.delete(act); act.a.cancel(); continue; } // cancelled, or its word is gone
      act.a.currentTime = act.at = Math.min(act.at + gone, act.end);
      if (act.at >= act.end) { acts.delete(act); if (!act.fill) act.a.cancel(); } // drop() finds only those that still show something
    }
    if (!sky.hidden) {
      air.clearRect(0, 0, sky.width, sky.height);
      for (const s of sparks) if (!s.draw(now)) sparks.delete(s);
      if (!sparks.size) sky.hidden = true;
    }
    if (!glow.hidden) glimmer(now);
    beat.on = [...acts, ...sparks, ...lamps].some((x) => moving || !x.song); // paused: what follows the song needs no pictures
    if (beat.on) setTimeout(() => requestAnimationFrame(fly), has("skye-away") ? 45 : sky.hidden ? 28 : FRAME); // sparks fly fast; without one, 30 a second look the same; behind your game 20
  };
  const wake = () => { if (!beat.on) { beat.on = true; then = performance.now(); requestAnimationFrame(fly); } };
  /** runs an animation on that clock. song: it stops when the music does */
  const play = (a, at = 0, song = false) => { a.pause(); a.currentTime = at; acts.add({ a, at, song, end: a.effect.getComputedTiming().endTime, fill: /forwards|both/.test(a.effect.getTiming().fill) }); wake(); return a; };
  const fit = () => { if (sky.width !== innerWidth || sky.height !== innerHeight) { sky.width = innerWidth; sky.height = innerHeight; } };
  const light = (draw, song = false) => {
    const s = { draw, song, remove: () => sparks.delete(s) };
    sparks.add(s);
    if (sky.hidden) {
      fit();
      air.globalCompositeOperation = has("skye-angelic") ? "source-over" : "lighter";
      dip(); sky.hidden = false;
    }
    wake();
    return s;
  };
  /** "up": they rise from a burning word; "out": a struck word throws them */
  const embers = ({ x, y, w, size }, count, how, wait = 0) => Array.from({ length: Math.min(count, 48 - sparks.size) }, () => {
    const angelic = has("skye-angelic"), side = Math.random() - 0.5, out = how === "out", big = 9 + Math.random() ** 2 * 17, x0 = x + side * w * (out ? 0.7 : 1), y0 = y + (Math.random() - 0.4) * size * 0.4;
    const drift = out ? side * (w * 0.9 + 220) : (Math.random() - 0.5) * (angelic ? 24 : 80), rise = out ? (Math.random() - 0.3) * size * 1.8 : 50 + Math.random() * 100, sway = Math.random() * 6;
    const start = performance.now() + wait + Math.random() * (out ? 40 : 260), length = 800 + Math.random() * 800;
    return light((now) => {
      const t = (now - start) / length;
      if (t >= 1) return false;
      if (t > 0) {
        const e = 1 - (1 - t) ** (out ? 3 : 1.7);
        put(x0 + drift * e + Math.sin(sway + t * 5) * 5 * t, y0 - rise * e + (out ? size * 0.45 * t * t : 0), big * (1 - 0.6 * t), Math.min(1, t * 8) * (1 - t * t) * (0.78 + 0.22 * Math.sin(now / 45 + sway * 9)));
      }
      return true;
    });
  });
  // how a word goes: a quiet one is breathed out, the others catch light. A sinking word falls, all others rise
  const burn = (el, word, spot) => {
    const { size } = spot, up = has("skye-angelic"), soft = word.kind === "breath", turn = (Math.random() < 0.5 ? -1 : 1) * 2.5, to = word.way === "sink" ? 1 : -1;
    if (soft) {
      ash.append(el);
      play(el.animate({ opacity: [1, 0] }, { duration: 1100, easing: "ease-out", fill: "both" }));
      play(el.animate({ translate: ["0 0", `${turn * 6}px ${to * size * 0.45}px`] }, { duration: 1100, easing: "ease-out", fill: "both", composite: "add" })); // on top of where the music left it
      return sweep(el, 1120);
    }
    const now = getComputedStyle(el), at = { translate: now.translate, scale: now.scale }; // where the music left it
    for (const a of el.getAnimations({ subtree: true })) a.cancel();
    Object.assign(el.style, at);
    const fire = el.cloneNode(true);
    fire.classList.add("fire");
    ash.append(el, fire);
    play(el.animate({ opacity: [1, 0] }, { duration: up ? 240 : 90, fill: "both" })); // white must not linger over the red: together they are pink
    const slow = { duration: up ? 1250 : 1050, easing: "ease-out", fill: "both" };
    play(fire.animate(up ? { opacity: [0, 0.9, 0], offset: [0, 0.2, 1] } : { opacity: [0, 1, 0.55, 0], offset: [0, 0.16, 0.5, 1] }, slow));
    play(fire.animate(up
      ? { translate: ["0 0", `0 ${to * size * 0.1}px`, `0 ${to * size * 0.7}px`], offset: [0, 0.2, 1] }
      : { translate: ["0 0", "0 0", `0 ${to * size * 0.08}px`, `0 ${to * size * 0.35}px`], rotate: ["0deg", "0deg", `${turn / 3}deg`, `${turn}deg`], offset: [0, 0.16, 0.5, 1] },
    { ...slow, composite: "add" }));
    sweep(el, 1300); sweep(fire, 1300);
    embers(spot, word.kind === "strike" ? 16 : 8, "up");
  };
  const leave = ({ el, spot, lamp, tips, sparks, word }, sung) => {
    for (const t of [...(tips ?? []), ...(sparks ?? [])]) t.remove();
    if (lamp) {
      lamp.from = shine(lamp); lamp.out = performance.now(); lamp.song = false;
      wake();
    }
    if (!el) return;
    el.dataset.gone = "1";
    if (has("skye-still")) return drop(el);
    if (sung && !calm()) return burn(el, word, spot);
    play(el.animate({ opacity: [1, 0] }, { duration: 420, easing: "ease-out", fill: "forwards" }));
    sweep(el, 430);
  };
  const clear = () => { for (const word of shown.values()) leave(word); shown.clear(); };
  /** the words on the page step aside and do not come back: the page moved under them */
  const aside = () => { for (const [word, on] of shown) { leave(on); shown.set(word, {}); } };
  /** follows the pen: starts where the song is, stops and goes on with it */
  const follow = (a, at) => play(a, at, true);
  const LEAD = 260; // the light sets off this long before the word, to arrive on it
  /** a spark with a tail flies from the last word to this one, writes it, and lifts off. x, y: the word's middle, turn: its slope, at: song time since the word began */
  const comet = (word, { x, y, w, size }, turn, from, dir, write, at) => {
    const strike = word.kind === "strike", cos = Math.cos(turn / 57.3), sin = Math.sin(turn / 57.3), on = (dx, dy) => [x + dx * cos - dy * sin, y + dx * sin + dy * cos];
    const [bx, by] = strike ? [x, y] : on(-w * 0.5 * dir, 0), [ax, ay] = from ? [from.x + (from.w / 2) * dir, from.y] : [bx - 150 * dir, by - 90];
    const far = Math.hypot(bx - ax, by - ay) || 1, bow = Math.min(far * 0.45, 150) * (word.at % 2 < 1 ? -1 : 1), end = strike ? 0 : write, zero = heard - at, thin = has("skye-angelic") ? 0.6 : 1; // a big dark spark on ivory looks like a blot
    const where = (t) => {
      if (t < 0) { const k = Math.max(0, 1 + t / LEAD) ** 1.6, u = 1 - k, lift = 4 * k * u * bow; return [ax * u + bx * k - ((by - ay) / far) * lift, ay * u + by * k + ((bx - ax) / far) * lift]; } // a swung curve, faster and faster
      if (strike) return [bx, by];
      if (t < end) return on((t / end - 0.5) * w * dir, Math.sin(t / 34) * size * 0.11);
      return on((w / 2 + (t - end) * 0.0004 * size) * dir, -(((t - end) / 380) ** 2) * size * 0.4);
    };
    return light(() => {
      const t = heard - zero;
      if (t > end + 380) return false;
      for (let k = 13; k >= 0; k--) { // the tail is where it was a moment ago
        const s = t - k * 11, late = Math.max(0, s - end) / 380;
        if (s < -LEAD || (strike && s > 60)) continue;
        put(...where(s), size * (k ? 0.42 : 0.8) * thin * (1 - k * 0.055), (k ? 0.5 * (1 - k / 14) : 1) * (1 - late) * Math.min(1, (s + LEAD) / 60));
      }
      return true;
    }, true);
  };
  let last = null; // the word written before this one
  const write = (word, now) => {
    const i = words.indexOf(word), view = look(word.line), rtl = RTL.test(word.text);
    if (!view) return {};
    const { box, covered } = view, W = box.width, H = box.height;
    let seed = i * 7919 + word.text.length * 31 + 7;
    const rand = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }; // same word, same hand
    rand();
    const el = document.createElement("div"), ink = document.createElement("span");
    el.className = "line";
    for (const n of [ash, page]) n.host.classList.toggle("up", has("skye-angelic"));
    page.append(el);
    if (hand.of !== has("skye-angelic")) hand = { of: has("skye-angelic"), font: getComputedStyle(el).fontFamily };
    pen.font = `100px ${hand.font}`;
    const { kind, way, power } = word, strike = kind === "strike", real = pen.measureText(word.text).width, wide = real + (strike ? 70 : 0); // room for the flourishes
    const base = Math.min(H * 0.17, 148) * (strike ? 1.3 : kind === "breath" ? 0.84 : 1) * (word.text.length < 4 ? 0.86 : 1), prev = last?.i === i - 1 ? last.spot : null;
    const found = skyeInkCore.place({ covered, W, H, wide, tall: strike ? 1.25 : 0.9, base, prev: words[i - 1]?.line === word.line ? prev : null, others: [...page.children, ...ash.children].map((e) => e.spot).filter(Boolean), rand, rtl });
    if (!found) { el.remove(); return {}; } // no room left between the words still here
    last = { i, spot: found };
    el.spot = found;
    const { size } = found, w = (real * size) / 100, x = box.left + found.x, y = box.top + found.y, turn = -2 + (rand() - 0.5) * 7, spot = { x, y, w, size };
    el.style.cssText = `left:${x - w / 2}px;top:${y - size * 0.65}px;width:${w}px;height:${size * 1.3}px;font-size:${size}px;rotate:${turn}deg`;
    if (kind) el.classList.add(kind);
    if (i % 2) el.classList.add("other"); // the same letter is not drawn the same way every time
    ink.textContent = ink.dataset.word = word.text;
    ink.dir = rtl ? "rtl" : "ltr";
    el.append(ink);
    const on = { el, spot, word }, at = now - word.at;
    if (has("skye-still")) return on;
    const time = strike ? Math.min(word.write, 190) : word.write, hidden = rtl ? "inset(-.9em -.7em -.9em calc(100% + .7em))" : "inset(-.9em calc(100% + .7em) -.9em -.7em)";
    follow(ink.animate({ clipPath: [hidden, "inset(-.9em -.7em)"] }, { duration: time, fill: "backwards" }), at);
    if (calm()) return on;
    const all = word.gone - word.at + 400, hits = (music?.beats ?? []).filter((b) => b.at > word.at + time && b.at < word.at + all).map((b) => ({ t: b.at - word.at, p: b.power }));
    if (way === "throb") for (let i = hits.length || 3; i-- > 0;) { const h = hits[i] ??= { t: time + 150 + i * 850, p: 0.7 }; h.p = Math.max(h.p, 0.7) * 1.5; if ((hits[i + 1]?.t ?? Infinity) - h.t > 400) hits.splice(i + 1, 0, { t: h.t + 190, p: h.p * 0.6 }); } // lub-dub
    const { pulse } = skyeInkCore, held = Math.min(1, (word.gone - word.at) / 1800), grow = (strike ? 0.09 : kind === "breath" ? 0.05 : 0.035) * held;
    // the voice holds the word: it swells, and every beat goes through it
    follow(el.animate(pulse(hits, all, (t) => 1 + (grow * t) / all, 0.06).map(({ v, offset }) => ({ scale: v, offset })), { duration: all, fill: "both" }), at);
    const go = { sink: [0, 0.32], rise: [0.05, -0.36], drift: [rtl ? -0.4 : 0.4, -0.06] }[way] ?? (kind === "breath" ? [0, -0.12] : null);
    if (go) follow(el.animate({ translate: ["0 0", `${go[0] * size}px ${go[1] * size}px`] }, { duration: all, easing: "cubic-bezier(.4,0,.7,1)", fill: "both" }), at);
    if (way === "shiver") follow(el.animate({ translate: Array.from({ length: 25 }, (_, i) => `${i ? (rand() - 0.5) * size * 0.05 : 0}px ${i ? (rand() - 0.5) * size * 0.05 : 0}px`) }, { duration: 1300, iterations: Math.ceil(all / 1300) }), at);
    // arriving: struck into the page, or breathed onto it
    follow(ink.animate(strike ? { scale: [1.7, 0.95, 1.02, 1], offset: [0, 0.45, 0.7, 1] } : { scale: [0.94, 1] }, { duration: strike ? 380 : time + 200, easing: "ease-out", fill: "backwards" }), at);
    // fresh ink is lit, settles, and lights up again on the beat
    const calmed = Math.min(all - 1, time + 700), low = strike ? 0.4 : 0.12;
    follow(ink.animate(pulse(hits, all, (t) => (t <= time ? 1 : t >= calmed ? low : 1 - ((1 - low) * (t - time)) / (calmed - time)), 0.6).map(({ v, offset }) => ({ opacity: Math.min(1, v), offset })), { duration: all, fill: "backwards", pseudoElement: "::after" }), at);
    // and it lights the room behind the page
    const rest = strike ? 0.62 : kind === "breath" ? 0.28 : 0.45, room = pulse(hits, all, (t) => (t < 90 ? 0 : rest), 0.45);
    if (strike) room.splice(1, 0, { v: 1, offset: 70 / all }, { v: rest, offset: Math.min(0.9, 480 / all) });
    room.sort((a, b) => a.offset - b.offset);
    const lamp = { x, y, w: w * 1.5 + size * 4, h: size * (strike ? 6 : 4), room, all, born: heard - at, song: true };
    if (glow.hidden) {
      glow.width = Math.ceil(innerWidth / SOFT); glow.height = Math.ceil(innerHeight / SOFT);
      glow.hidden = false;
    }
    dip(); lamps.add(lamp); wake();
    if (at < 200) {
      if (strike) embers(spot, 20, "out", Math.max(0, -at));
      if (way === "blaze") on.sparks = [0.15, 0.45, 0.75].flatMap((t) => embers(spot, 5, "up", Math.max(0, all * t - at)));
    }
    if (at > word.write) return { ...on, lamp };
    const start = prev && { ...prev, x: box.left + prev.x, y: box.top + prev.y };
    return { ...on, lamp, tips: [comet(word, spot, turn, start, rtl ? -1 : 1, word.write, at)] };
  };

  // ---- the clock ----
  const here = () => { if (has("skye-cathedral") || has("skye-lyrics-open")) return false; const p = Spicetify.Platform.History.location?.pathname ?? ""; return p === "/" || /^\/(playlist\/|collection\/tracks)/.test(p); };
  const tick = (tell) => {
    if (!on || !here()) return clear();
    if ((P.data?.item?.uri || "") !== song) return void load(tell === true);
    if (moving !== P.isPlaying()) {
      moving = !moving;
      if (moving) wake();
    }
    const path = Spicetify.Platform.History.location?.pathname, now = P.getProgress() + 120; // the pen sets off a touch before the voice
    if (path !== where || performance.now() - scrolled < 250) { where = path; room = null; aside(); }
    if (!words) return;
    const soon = now + 60, due = words.filter((w) => w.at - LEAD <= soon && soon < w.gone), rest = performance.now() - scrolled < 250 || (!room && performance.now() - handled < 150);
    for (const [word, on] of shown) {
      if (!due.includes(word)) { shown.delete(word); leave(on, soon >= word.gone && soon - word.gone < 700); }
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
