// Skye synced lyrics: LRCLIB, then NetEase (asked directly, no proxy), on the live position of the player.
// Pure helpers first (no Spotify needed), so they can be tested outside the app.
const SkyeLyricsCore = {
  key: (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, ""),
  /** "Song - Remastered 2009 (feat. X)" -> "Song". Live, remix and the like stay: they are other recordings */
  clean(title) {
    const extra = /^\s*(feat|ft|featuring|with|prod)\b|\b(re-?master(ed)?|(single|album|radio|original|extended|explicit|clean|mono|stereo|deluxe|taylor's) (version|edit|mix)|radio edit|mono|stereo|bonus track|explicit|from ["“'].*|from the .*)\b/i;
    let t = String(title ?? "").replace(/\s*[([]([^)\]]*)[)\]]/g, (all, inside) => (extra.test(inside) ? "" : all));
    t = t.replace(/\s+[-–—]\s+([^-–—]*)$/, (all, tail) => (extra.test(tail) ? "" : all)).replace(/\s+(feat|ft)\.?\s.*$/i, "");
    return t.trim() || String(title ?? "").trim();
  },
  /** which other recording it is, from what stands in brackets or after a dash: "live", "remix", ... */
  take(title) {
    const extras = [...String(title ?? "").matchAll(/[([]([^)\]]*)[)\]]|\s[-–—]\s+(.*)$/g)].map((m) => m[1] ?? m[2]).join(" ").toLowerCase();
    return [...new Set(extras.match(/\b(live|remix|acoustic|instrumental|karaoke|sped up|slowed|nightcore|demo|cover)\b/g) ?? [])].sort().join();
  },
  /** is it this song? A wrong song is worse than none */
  same(want, title, artists) {
    const { key, clean, take } = SkyeLyricsCore, bare = (t) => key(clean(t).replace(/\s*[([][^)\]]*[)\]]|\s[-–—]\s.*$/g, "") || t);
    const who = key(want.artist), by = artists.map(key);
    return bare(title) === bare(want.title) && take(title) === take(want.title) && by.some((a) => a && who && (a.includes(who) || who.includes(a)));
  },
  /** .lrc text -> [{ at, text }] in order, or null. An empty text is a break in the singing */
  lrc(text) {
    const out = [], shift = +(/\[offset:\s*([+-]?\d+)\]/i.exec(text ?? "")?.[1] ?? 0); // the format's own rule: plus means sooner
    for (const row of String(text ?? "").split(/\r?\n/)) {
      const words = row.replace(/\[[^\]]*\]|<\d+:[\d.]+>/g, "").trim();
      for (const [, m, s, f] of row.matchAll(/\[(\d+):(\d+)(?:[.:](\d+))?\]/g)) out.push({ at: Math.max(0, m * 60000 + s * 1000 + +`0.${f ?? 0}` * 1000 - shift), text: words });
    }
    return SkyeLyricsCore.tidy(out);
  },
  /** NetEase word timing: "[start,length](start,length,0)word(start,length,0)word" -> [{ at, text, words: [{ at, end, text }] }] */
  yrc(text) {
    const out = [];
    for (const row of String(text ?? "").split(/\r?\n/)) {
      const head = /^\[(\d+),\d+\]/.exec(row);
      if (!head) continue; // credits are in {"t":...} rows
      const words = [...row.slice(head[0].length).replace(/[（）\u3000]/g, (c) => ({ "（": "(", "）": ")" })[c] ?? " ").matchAll(/\((\d+),(\d+),-?\d+\)((?:(?!\(\d+,\d+,-?\d+\)).)*)/g)].map((m) => ({ at: +m[1], end: +m[1] + +m[2], text: m[3] })).filter((w) => w.text);
      for (const [i, w] of words.entries()) if (/^[,.!?;:)…]/.test(words[i + 1]?.text ?? "")) w.text = w.text.trimEnd(); // "ooh , I'm"
      const line = words.map((w) => w.text).join("");
      if (line.trim()) out.push({ at: +head[1], text: line.trim(), words });
    }
    return SkyeLyricsCore.tidy(out);
  },
  tidy(lines) {
    const credit = /^\s*(作词|作曲|编曲|制作人|制作|混音|母带|录音|监制|出品|词|曲|lyrics by|composed by|produced by|written by)\s*[:：]/i;
    const out = lines.filter((l) => !credit.test(l.text)).sort((a, b) => a.at - b.at);
    // a break is only worth a row when it lasts; the same goes for two in a row
    const kept = out.filter((l, i) => l.text || (i > 0 && out[i - 1].text && i < out.length - 1 && out[i + 1].at - l.at > 4000));
    return kept.filter((l) => l.text).length > 1 && kept.at(-1).at > 0 ? kept : null;
  },
  /** closest length first, in steps of 2 seconds; on a tie word timing, then LRCLIB */
  rank(versions, length) {
    const step = (v) => Math.floor(Math.abs(v.length - length) / 2000), out = [];
    const twin = (a, b) => a.words === b.words && a.lines.length === b.lines.length && a.lines.every((l, i) => Math.abs(l.at - b.lines[i].at) <= 150 && SkyeLyricsCore.key(l.text) === SkyeLyricsCore.key(b.lines[i].text)); // nobody could tell them apart
    const good = versions.filter((v) => Math.abs(v.length - length) <= 10000) // further off it is another recording and would run out of step
      .sort((a, b) => step(a) - step(b) || !!b.words - !!a.words || (b.from === "LRCLIB") - (a.from === "LRCLIB") || Math.abs(a.length - length) - Math.abs(b.length - length));
    for (const v of good) if (!out.some((o) => twin(o, v))) out.push(v);
    return out.slice(0, 6);
  },
  /** the mark a version is remembered by */
  sign: (v) => (v.words ? "w" : "l") + v.lines.map((l) => Math.round(l.at / 100) + SkyeLyricsCore.key(l.text)).join("|"),
  /** the line that is on at `t`, -1 before the first. `near`: where it was, nearly always right */
  lineAt(lines, t, near = -1) {
    let i = near >= 0 && near < lines.length && lines[near].at <= t ? near : -1;
    while (i + 1 < lines.length && lines[i + 1].at <= t) i++;
    return i;
  },
};
if (typeof module !== "undefined") module.exports = SkyeLyricsCore;

(function skyeLyrics() {
  if (typeof window === "undefined") return; // loaded by the test runner
  const P = window.Spicetify?.Player, core = SkyeLyricsCore;
  if (!P?.origin?._state || !P.getProgress || !Spicetify.Playbar || !Spicetify.Platform?.History || !document.body) return setTimeout(skyeLyrics, 300);

  const LEAD = 120, STEP = 100, FREE = 3000; // ms: a line lights this much early; one press of Earlier/Later; how long your own scrolling is left alone
  const own = (uri) => { // from the sync maker: made by you, so they come first
    try {
      const lines = JSON.parse(localStorage.getItem("lyrics-plus:local-lyrics") || "{}")[uri]?.synced?.map((l) => ({ at: +l.startTime, text: String(l.text ?? "").replace(/^♪$/, "") }));
      return lines && core.tidy(lines) ? [{ from: "Yours", words: false, length: 0, lines: core.tidy(lines) }] : [];
    } catch { return []; }
  };

  // ---- saved per song: { versions, pick, shift }. IndexedDB, because localStorage is full after a few hundred songs ----
  const db = new Promise((ok, no) => {
    const r = indexedDB.open("skye-lyrics", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("songs");
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  db.catch((e) => console.warn("[skye] lyrics cannot be saved", e));
  const ask = async (mode, run) => { const s = (await db).transaction("songs", mode).objectStore("songs"); return new Promise((ok, no) => { const r = run(s); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
  const recall = (uri) => ask("readonly", (s) => s.get(uri)).catch(() => null);
  const keep = () => { if (song && versions.length) ask("readwrite", (s) => s.put({ versions: versions.filter((v) => v.from !== "Yours"), pick, shift }, song)).catch(() => {}); };

  // ---- the two sites ----
  const get = async (url) => {
    const res = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };
  const lrclib = async (want) => {
    const titles = [...new Set([want.title, core.clean(want.title)])];
    const got = await Promise.allSettled(titles.map((t) => get(`https://lrclib.net/api/search?track_name=${encodeURIComponent(t)}&artist_name=${encodeURIComponent(want.artist)}`)));
    if (got.every((g) => g.status === "rejected")) throw got[0].reason;
    return got.flatMap((g) => g.value ?? []).filter((c) => c.syncedLyrics && core.same(want, c.trackName, [c.artistName]))
      .map((c) => ({ from: "LRCLIB", words: false, length: c.duration * 1000, lines: core.lrc(c.syncedLyrics) })).filter((v) => v.lines);
  };
  let blocked = ""; // NetEase does not allow other sites to read its answers. If this Spotify enforces that, one try per start is enough
  const netease = async (want) => {
    if (blocked) throw new Error(blocked);
    const titles = [...new Set([want.title, core.clean(want.title)])];
    let got;
    try { got = await Promise.all(titles.map((t) => get(`https://music.163.com/api/search/get?type=1&limit=10&s=${encodeURIComponent(`${t} ${want.artist}`)}`))); }
    catch (e) { if (e instanceof TypeError && navigator.onLine) blocked = `blocked (${e.message})`; throw e; }
    const songs = new Map(got.flatMap((g) => g?.result?.songs ?? []).filter((s) => core.same(want, s.name, (s.artists ?? []).map((a) => a.name)) && Math.abs(s.duration - want.length) <= 10000).map((s) => [s.id, s]));
    const near = [...songs.values()].sort((a, b) => Math.abs(a.duration - want.length) - Math.abs(b.duration - want.length)).slice(0, 3);
    const texts = await Promise.allSettled(near.map((s) => get(`https://music.163.com/api/song/lyric/v1?id=${s.id}&cp=false&tv=0&lv=0&rv=0&kv=0&yv=0&ytv=0&yrv=0`)));
    return near.flatMap((s, i) => {
      const words = core.yrc(texts[i].value?.yrc?.lyric), lines = words ?? core.lrc(texts[i].value?.lrc?.lyric);
      return lines ? [{ from: "NetEase", words: !!words, length: s.duration, lines }] : [];
    });
  };

  // ---- the page: inside a shadow root, so none of Spotify's rules are tried on it ----
  const host = document.createElement("div"), root = host.attachShadow({ mode: "open" }), sheet = new CSSStyleSheet();
  host.id = "skye-lyrics";
  host.setAttribute("role", "region");
  host.setAttribute("aria-label", "Synced lyrics");
  host.style.cssText = "position:absolute;inset:0;z-index:3;display:block;border-radius:inherit;overflow:hidden"; // inline: Spotify's own rules beat a shadow root's on its host
  sheet.replaceSync(`
    .room { height: 100%; display: flex; flex-direction: column; font-family: var(--skye-name, sans-serif); color: var(--skye-strong, #fff); animation: in .35s var(--skye-ease, ease); }
    @keyframes in { from { opacity: 0; transform: translateY(10px); } }
    button { font: inherit; color: inherit; border: 0; background: none; cursor: pointer; }
    button:focus-visible { outline: 2px solid var(--skye-accent-ink, currentColor); outline-offset: 2px; }
    .words { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: none; outline: none; container-type: size; -webkit-mask: linear-gradient(transparent, #000 22%, #000 78%, transparent); mask: linear-gradient(transparent, #000 22%, #000 78%, transparent); }
    .list { padding: 45cqh clamp(20px, 7cqw, 110px); display: flex; flex-direction: column; align-items: center; gap: 6px; }
    .line { max-width: 100%; padding: 9px 18px; border-radius: 14px; text-align: center; text-wrap: balance; overflow-wrap: anywhere; font-weight: 700; font-size: clamp(24px, 4.3cqw, 48px); line-height: 1.24; letter-spacing: -.012em; opacity: .2; transform: scale(.9); transition: opacity .45s ease, transform .55s var(--skye-ease, ease); }
    /* the further from the sung line, the further back */
    .line.far { opacity: .32; transform: scale(.925); }
    .line.near { opacity: .5; transform: scale(.95); }
    .line:hover { opacity: .8; }
    .line.on { opacity: 1; transform: none; }
    .line.on:not(.timed) { text-shadow: 0 0 26px rgba(var(--skye-fg-rgb, 255, 255, 255), .32); }
    .g { white-space: nowrap; }
    .w { position: relative; display: inline-block; white-space: pre; }
    .w > b { font-weight: inherit; }
    .on .w > b { opacity: .4; transition: opacity .3s ease; }
    /* the lit copy slides in behind an edge that moves the other way: a fill made of two transforms */
    .w > u { position: absolute; inset: -.2em -.05em; overflow: hidden; text-decoration: none; visibility: hidden; transform: translateX(-100%); }
    .w > u > i { display: block; padding: .2em .05em; font-style: normal; transform: translateX(100%); }
    .on .w > u { visibility: visible; }
    .say { flex: 1; display: grid; place-content: center; text-align: center; padding: 24px; font: 600 20px/1.5 var(--skye-ui, sans-serif); color: var(--skye-t1, inherit); }
    /* one quiet strip that wakes up under the mouse */
    .bar { align-self: center; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; max-width: calc(100% - 24px); margin: 4px 0 12px; padding: 4px; border-radius: 16px; background: rgba(var(--skye-fg-rgb, 255, 255, 255), .06); font: 600 14px/1 var(--skye-ui, sans-serif); opacity: .7; transition: opacity .25s ease; }
    .bar:hover, .bar:focus-within { opacity: 1; }
    .bar button { min-height: 40px; padding: 0 14px; border-radius: 12px; }
    .bar button:hover { background: rgba(var(--skye-fg-rgb, 255, 255, 255), .12); }
    .bar button:disabled { opacity: .4; cursor: default; background: none; }
    .bar output { min-width: 52px; text-align: center; font-variant-numeric: tabular-nums; }
    .bar .from { margin: 0 12px; font-weight: 500; font-size: 13px; color: var(--skye-t1, inherit); }
    .bar .from:empty { display: none; }
    [hidden] { display: none !important; }
    :host-context(body.skye-still) * { animation: none !important; transition: none !important; }
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }`);
  // the page underneath only steps back; it is Spotify's and stays as it is
  const under = document.createElement("style");
  under.textContent = "body.skye-lyrics-open .Root__main-view > :not(#skye-lyrics) { opacity: 0 !important; pointer-events: none !important; }";
  document.head.append(under);
  root.adoptedStyleSheets = [sheet];
  root.innerHTML = `<div class="room"><div class="words" tabindex="0"><div class="list"></div></div><p class="say" role="status" hidden></p>
    <div class="bar"><button type="button" data-do="earlier" title="Show the lyrics 0.1 s earlier">Earlier</button><output aria-label="Shift" title="How far the lyrics are moved for this song"></output><button type="button" data-do="later" title="Show the lyrics 0.1 s later">Later</button><button type="button" data-do="other">Another version</button><span class="from"></span><button type="button" data-do="close" title="Close (Esc)" aria-label="Close the lyrics">✕</button></div></div>`;
  const $ = (q) => root.querySelector(q), scroller = $(".words"), list = $(".list"), say = $(".say"), from = $(".from"), out = $("output");

  // ---- state ----
  let open = false, song = "", versions = [], pick = "", shift = 0; // pick: the version you chose yourself; shift: + = earlier
  let lines = [], rows = [], now = -1, frame = 0, nap = 0, idle = 0, freeUntil = 0, freeTimer = 0, slide = null;
  const still = () => document.body.classList.contains("skye-still") || matchMedia("(prefers-reduced-motion: reduce)").matches;

  const tell = (text) => { say.textContent = text; say.hidden = !text; scroller.hidden = !!text; };
  const bar = () => {
    const at = versions.indexOf(current()), v = versions[at];
    out.textContent = `${shift > 0 ? "−" : shift < 0 ? "+" : ""}${(Math.abs(shift) / 1000).toFixed(1)} s`;
    from.textContent = v ? `${v.from}, ${v.words ? "word by word" : "line by line"}${versions.length > 1 ? ` (${at + 1} of ${versions.length})` : ""}` : "";
    for (const b of root.querySelectorAll("[data-do='earlier'], [data-do='later']")) b.disabled = !v;
    $("[data-do='other']").disabled = versions.length < 2;
  };
  const current = () => versions.find((v) => core.sign(v) === pick) ?? versions[0];

  // built once per version, never while it plays
  const build = () => {
    const v = current();
    now = -1; lines = v?.lines ?? [];
    rows = lines.map((l, i) => {
      const el = document.createElement("button");
      el.type = "button"; el.className = "line"; el.tabIndex = -1; el.dir = "auto"; el.dataset.i = i;
      if (!l.words) { el.textContent = l.text || "♪"; return { el }; }
      el.classList.add("timed");
      const rtl = /[\u0590-\u08ff]/.test(l.text), fills = [];
      let group = null;
      for (const w of l.words) { // syllables of one word stay together; a line may break at a space
        if (!group) { group = document.createElement("span"); group.className = "g"; el.append(group); }
        const box = document.createElement("span"), dim = document.createElement("b"), edge = document.createElement("u"), lit = document.createElement("i"), text = w.text.trimEnd();
        box.className = "w"; dim.textContent = lit.textContent = text; edge.setAttribute("aria-hidden", "true");
        edge.append(lit); box.append(dim, edge); group.append(box);
        fills.push({ at: w.at, end: Math.max(w.end, w.at + 1), edge, lit, p: 0, dir: rtl ? 1 : -1 });
        if (rtl) { edge.style.transform = "translateX(100%)"; lit.style.transform = "translateX(-100%)"; }
        if (text !== w.text || /[\u3040-\u9fff]$/.test(text)) { if (text !== w.text) el.append(" "); group = null; }
      }
      return { el, fills };
    });
    list.replaceChildren(...rows.map((r) => r.el));
    tell(v ? "" : say.textContent);
    bar();
    if (v) draw(true);
  };

  // ---- keeping the line in the middle: the scroll position jumps, and a transform carries the eye there ----
  const center = (jump) => {
    clearTimeout(freeTimer);
    const wait = freeUntil - performance.now();
    if (wait > 0) { freeTimer = setTimeout(center, wait + 10); return; }
    const el = rows[Math.max(0, now)]?.el;
    if (!el || !open) return;
    const before = scroller.scrollTop - (slide ? new DOMMatrixReadOnly(getComputedStyle(list).transform).m42 : 0);
    slide?.cancel(); slide = null;
    scroller.scrollTop = el.offsetTop + el.offsetHeight / 2 - scroller.clientHeight / 2;
    const gone = scroller.scrollTop - before;
    if (jump === true || still() || Math.abs(gone) < 1) return;
    const far = Math.sign(gone) * Math.min(Math.abs(gone), scroller.clientHeight); // after a long jump only the last screen is travelled
    slide = list.animate({ transform: [`translateY(${far}px)`, "none"] }, { duration: 620, easing: "cubic-bezier(.22,.8,.24,1)" });
    slide.onfinish = () => { slide = null; };
  };
  const mine = () => { // you scroll: hands off for three seconds
    freeUntil = performance.now() + FREE;
    if (slide) { const y = new DOMMatrixReadOnly(getComputedStyle(list).transform).m42; slide.cancel(); slide = null; scroller.scrollTop -= y; }
    center();
  };
  scroller.addEventListener("wheel", mine, { passive: true });
  scroller.addEventListener("touchmove", mine, { passive: true });
  scroller.addEventListener("keydown", (e) => {
    if (e.key === " " && !e.target.closest("button")) { e.preventDefault(); e.stopPropagation(); return P.togglePlay(); } // not a page down
    if (/^(Arrow(Up|Down)|Page(Up|Down)|Home|End)$/.test(e.key)) { e.stopPropagation(); mine(); }
  });
  new ResizeObserver(() => { if (open && rows.length) center(true); }).observe(scroller);

  // ---- the clock ----
  const draw = (jump) => {
    if (!lines.length) return;
    const t = P.getProgress() + shift, i = core.lineAt(lines, t + LEAD, now);
    if (i !== now || jump === true) {
      for (const [at, put] of [[now, false], [i, true]]) for (const [c, away] of [["on", 0], ["near", 1], ["far", 2]]) for (const k of new Set([at - away, at + away])) rows[k]?.el.classList.toggle(c, put);
      rows[now]?.el.removeAttribute("aria-current"); rows[i]?.el.setAttribute("aria-current", "true");
      now = i;
      center(jump);
    }
    for (const f of rows[i]?.fills ?? []) {
      const p = Math.min(1, Math.max(0, (t - f.at) / (f.end - f.at)));
      if (p === f.p) continue;
      f.p = p;
      f.edge.style.transform = `translateX(${f.dir * (1 - p) * 100}%)`;
      f.lit.style.transform = `translateX(${-f.dir * (1 - p) * 100}%)`;
    }
  };
  // words fill at 60 to 75 pictures a second; whole lines need none until just before the next one is due (a look every 0.1 s catches a seek)
  const until = () => rows[now]?.fills?.length ? 11 : Math.min(100, (lines[now + 1]?.at ?? Infinity) - LEAD - P.getProgress() - shift - 25);
  const next = () => { frame = requestAnimationFrame(loop); };
  const loop = () => {
    draw(); frame = 0;
    if (!open || !lines.length || !P.isPlaying()) return;
    const ms = until();
    if (ms > 0) nap = setTimeout(next, ms); else next();
  };
  const run = () => {
    cancelAnimationFrame(frame); clearTimeout(nap); clearInterval(idle); frame = nap = idle = 0;
    if (!open || !lines.length) return;
    if (P.isPlaying()) frame = requestAnimationFrame(loop);
    else { draw(); idle = setInterval(() => (P.isPlaying() ? run() : draw()), 250); } // paused: Spotify reports no seek then, so look now and again
  };

  // ---- finding ----
  const adopt = (found) => { versions = [...own(song), ...found]; build(); run(); };
  const load = async () => {
    const item = P.data?.item, uri = item?.uri ?? "", m = item?.metadata ?? {};
    song = uri; versions = []; pick = ""; shift = 0; lines = []; freeUntil = 0;
    say.textContent = !uri ? "Play a song first." : /^spotify:(track|local):/.test(uri) ? "Looking for the lyrics…" : "Lyrics are for songs only.";
    build(); tell(say.textContent); run();
    if (!/^spotify:(track|local):/.test(uri)) return;
    const late = () => song !== uri || !open; // another song came on, or the page was closed
    const saved = await recall(uri);
    if (late()) return;
    if (saved) { pick = saved.pick; shift = saved.shift; }
    if (saved?.versions.length) { note({ uri, from: "saved" }); return adopt(saved.versions); }
    const want = { title: m.title || item.name || "", artist: m.artist_name || item.artists?.[0]?.name || "", length: +m.duration || P.getDuration() };
    const report = { uri, title: want.title }, found = [];
    if (own(uri).length) adopt([]);
    for (const [name, site] of [["LRCLIB", lrclib], ["NetEase", netease]]) {
      try { const got = await site(want); report[name] = got.length; found.push(...got); }
      catch (e) { report[name] = String(e.message ?? e); }
      if (late()) return;
      if (found.length) adopt(core.rank(found, want.length)); // LRCLIB's shows at once; NetEase's takes over only when it ranks higher
    }
    note({ ...report, shown: versions.map((v) => `${v.from} ${v.words ? "words" : "lines"} ${Math.round((v.length - want.length) / 100) / 10}s`) });
    if (versions.length) return keep();
    tell(isNaN(report.LRCLIB) ? "The lyrics site did not answer. Close this and try again." : "No synced lyrics for this song.");
  };
  const note = (o) => localStorage.setItem("skye:lyrics-check", JSON.stringify({ at: new Date().toISOString(), ...o }));

  // ---- buttons ----
  const nudge = (by) => { shift += by; bar(); draw(); keep(); };
  const show = (on) => {
    const main = document.querySelector(".Root__main-view");
    if (on === open || (on && !main)) return;
    open = on;
    document.body.classList.toggle("skye-lyrics-open", on);
    button.active = on;
    if (!on) { run(); clearTimeout(freeTimer); return host.remove(); }
    main.append(host);
    load();
    scroller.focus({ preventScroll: true });
  };
  root.addEventListener("click", (e) => {
    const line = e.target.closest(".line"), b = e.target.closest("[data-do]");
    if (line) {
      freeUntil = 0;
      P.seek(Math.max(0, Math.round(lines[line.dataset.i].at - shift)));
      if (+line.dataset.i === now) center(); // else the clock sees the jump and follows
    }
    if (b) ({
      earlier: () => nudge(STEP), later: () => nudge(-STEP), close: () => show(false),
      other: () => { pick = core.sign(versions[(versions.indexOf(current()) + 1) % versions.length]); freeUntil = 0; build(); run(); keep(); },
    })[b.dataset.do]();
  });
  addEventListener("keydown", (e) => { if (open && e.key === "Escape" && !e.defaultPrevented && !document.querySelector("#skye-sync, [role='dialog'], [role='menu']")) show(false); });
  P.addEventListener("songchange", () => { if (open) load(); });
  P.addEventListener("onplaypause", () => { if (open) run(); });
  addEventListener("skye-lyrics-saved", () => { if (open) load(); }); // the sync maker finished
  Spicetify.Platform.History.listen?.(() => show(false));

  const button = new Spicetify.Playbar.Button("Synced lyrics", '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M4.500 3.500h7M2 8h12M5.500 12.500h5"/></svg>', () => {});
  button.element.classList.add("skye-lyrics-button");
  button.element.addEventListener("click", () => { // our own listener: through Spicetify's, a click was sometimes lost for a whole session
    try { show(!open); } catch (e) { note({ button: String(e.stack ?? e).slice(0, 400) }); Spicetify.showNotification("The lyrics could not open. Press the button again"); }
  });
})();
