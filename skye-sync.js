// Skye tap-to-sync: the words are looked up (or pasted), the song plays, Space on each line -> synced lyrics
// saved into Lyrics Plus's local store (and copyable as a standard .lrc file).
// Pure helpers first (no Spotify needed), so they can be tested outside the app.
const SkyeSyncCore = (() => {
  const REACTION_MS = 200; // average delay between hearing a line and pressing the key

  // pasted text -> list of lines: trimmed, blanks and "[Chorus]"-style section labels dropped
  function splitLines(text) {
    return String(text || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !/^\[[^\]]*\]$/.test(l));
  }

  // what Lyrics Plus holds for a song -> plain text
  function wordsOf(found) {
    const text = (found?.unsynced ?? found?.synced)?.map((l) => (typeof l.text === "string" ? l.text : "")).join("\n") ?? "";
    return splitLines(text).filter((l) => l !== "♪").join("\n");
  }

  // raw tap time (player position when the key was pressed) -> line start time
  const stampFor = (progressMs) => Math.max(0, Math.round(progressMs - REACTION_MS));

  function fmt(ms) {
    const total = Math.max(0, Math.round(ms / 10)); // centiseconds
    const m = Math.floor(total / 6000);
    const s = Math.floor((total % 6000) / 100);
    const cs = total % 100;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
  }

  // stamps must never go backwards (a late tap after an undo-rewind could do that)
  function monotonic(stamps) {
    const out = [];
    for (const t of stamps) out.push(out.length ? Math.max(t, out[out.length - 1]) : t);
    return out;
  }

  function toLRC(lines, stamps, meta = {}) {
    const st = monotonic(stamps);
    const head = [meta.title && `[ti:${meta.title}]`, meta.artist && `[ar:${meta.artist}]`, "[by:Skye tap-to-sync]"].filter(Boolean);
    return [...head, ...lines.map((l, i) => `[${fmt(st[i])}]${l}`)].join("\n");
  }

  // same shape Lyrics Plus stores under localStorage["lyrics-plus:local-lyrics"][uri]
  function toLyricsPlus(lines, stamps) {
    const st = monotonic(stamps);
    return {
      karaoke: null,
      synced: lines.map((text, i) => ({ text, startTime: st[i] })),
      unsynced: lines.map((text) => ({ text })),
    };
  }

  return { REACTION_MS, splitLines, wordsOf, stampFor, fmt, monotonic, toLRC, toLyricsPlus };
})();
if (typeof module !== "undefined") module.exports = SkyeSyncCore;

(function skyeSync() {
  if (typeof window === "undefined") return; // loaded by the test runner
  // origin: Spicetify swaps Player for a new object while starting, and only the new one (which has origin) learns what is playing
  if (!window.Spicetify?.Player?.origin?._state || !Spicetify.Topbar?.Button || !document.body) {
    setTimeout(skyeSync, 400);
    return;
  }
  const C = SkyeSyncCore;
  const P = Spicetify.Player;
  const STORE = "lyrics-plus:local-lyrics";
  const QUILL = `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2c-5 .5-8.5 4-10 9.5"/><path d="M14 2c-1 3.5-3.5 6.5-7.5 7.5"/><path d="M4 11.5 2.5 14"/></svg>`;

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text; // always textContent: pasted text is never parsed as HTML
    return n;
  };
  const toast = (msg, err) => Spicetify.showNotification?.(msg, !!err);

  let root = null;
  let state = null; // { uri, item, title, artist, text, lines, stamps, saved, phase: "ready" | "sync" | "done" }
  const drafts = {}; // uri -> words typed or pasted, kept until Spotify closes

  function close() {
    window.removeEventListener("keydown", onKey, true);
    P.removeEventListener?.("songchange", onSongChange);
    root?.remove();
    root = null;
    state = null;
  }

  function open() {
    if (root) return close();
    const item = P.data?.item ?? P.origin._state?.item;
    if (!item?.uri) return toast("Play a song first, then open the lyric sync maker.", true);
    state = {
      uri: item.uri,
      item,
      title: item.name || item.metadata?.title || "",
      artist: (item.artists || []).map((a) => a.name).join(", ") || item.metadata?.artist_name || "",
      text: drafts[item.uri] ?? C.wordsOf(window.skyeFoundLyrics?.(item.uri)),
      lines: [],
      stamps: [],
      phase: "ready",
    };
    root = el("div");
    root.id = "skye-sync";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", "Sync lyrics");
    document.body.append(root);
    window.addEventListener("keydown", onKey, true);
    P.addEventListener("songchange", onSongChange);
    if (!state.text) look(state);
    render();
  }

  // Lyrics Plus hasn't shown this song yet: ask Spotify, then LRCLIB
  async function look(mine) {
    mine.looking = true;
    let text = "";
    try {
      const { lyrics } = await Spicetify.CosmosAsync.get(`https://spclient.wg.spotify.com/color-lyrics/v2/track/${mine.uri.split(":")[2]}?format=json&vocalRemoval=false&market=from_token`);
      text = C.wordsOf({ unsynced: lyrics?.lines?.map((l) => ({ text: l.words })) });
    } catch { /* most songs without lyrics end up here */ }
    if (!text) try {
      const long = P.getDuration() / 1000;
      const res = await fetch(`https://lrclib.net/api/search?track_name=${encodeURIComponent(mine.title)}&artist_name=${encodeURIComponent(mine.item.artists?.[0]?.name || mine.artist)}`);
      const best = res.ok && (await res.json()).find((c) => c.plainLyrics && Math.abs(c.duration - long) <= 5);
      if (best) text = C.wordsOf({ unsynced: C.splitLines(best.plainLyrics).map((t) => ({ text: t })) });
    } catch { /* offline: the words can still be pasted */ }
    mine.looking = false;
    if (state !== mine || mine.phase !== "ready") return;
    mine.text ||= text; // never over words typed meanwhile
    render();
  }

  function onSongChange() {
    if (!state || state.phase === "done" || P.data?.item?.uri === state.uri) return;
    const syncing = state.phase === "sync";
    close();
    if (syncing) toast("The song changed before the last line, so nothing was saved. Your words are kept.", true);
    else open(); // follow along to the new song
  }

  function header() {
    const h = el("div", "skye-sync-head");
    h.append(el("div", "skye-sync-title", "Sync lyrics"), el("div", "skye-sync-track", `${state.title}${state.artist ? " · " + state.artist : ""}`));
    const x = el("button", "skye-sync-x", "✕");
    x.setAttribute("aria-label", "Close");
    x.onclick = close;
    h.append(x);
    return h;
  }
  const btn = (label, cls, fn) => {
    const b = el("button", `skye-sync-btn ${cls || ""}`, label);
    b.onclick = fn;
    return b;
  };

  function start() {
    state.lines = C.splitLines(state.text);
    if (!state.lines.length) return;
    state.stamps = [];
    state.phase = "sync";
    P.seek(0);
    if (!P.isPlaying()) P.play();
    render();
  }

  function render() {
    root.replaceChildren(header());
    const body = el("div", "skye-sync-body");
    const row = el("div", "skye-sync-row");
    root.append(body);

    if (state.phase === "ready") {
      const mine = state, had = !!state.text;
      body.append(el("p", "skye-sync-hint", state.looking ? "Looking for the words…"
        : had ? "Press Start and the song plays from the top. Press Space each time a new line starts."
          : "No words found for this song. Paste them here, then press Start."));
      const ta = el("textarea", "skye-sync-text");
      ta.setAttribute("aria-label", "Words of the song, one line each");
      ta.placeholder = "Paste the words here";
      ta.value = state.text;
      const count = el("span", "skye-sync-count", "");
      const go = btn("Start", "primary", start);
      const update = () => {
        const n = C.splitLines(ta.value).length;
        count.textContent = n ? `${n} ${n === 1 ? "line" : "lines"}` : "";
        go.disabled = !n;
      };
      ta.oninput = () => { mine.text = drafts[mine.uri] = ta.value; update(); };
      update();
      row.append(count, go);
      body.append(ta, row);
      (had ? go : ta).focus();
      return;
    }

    if (state.phase === "sync") {
      const i = state.stamps.length;
      body.append(el("p", "skye-sync-hint", "Press Space when you hear the big line start."));
      const stage = el("div", "skye-sync-stage");
      stage.append(
        el("div", "skye-sync-line prev", state.lines[i - 1] ?? ""),
        el("div", "skye-sync-line now", state.lines[i] ?? ""),
        el("div", "skye-sync-line next", state.lines[i + 1] ?? ""),
        el("div", "skye-sync-line next2", state.lines[i + 2] ?? ""),
      );
      stage.onclick = tap;
      const bar = el("div", "skye-sync-progress");
      const fill = el("div", "skye-sync-progress-fill");
      fill.style.transform = `scaleX(${i / state.lines.length})`;
      bar.append(fill);
      const back = btn("Go back a line", "", undo);
      back.title = "Backspace";
      back.disabled = !i;
      row.append(el("span", "skye-sync-count", `${i} of ${state.lines.length}`), back, btn("Space", "primary", tap));
      body.append(stage, bar, row);
      return;
    }

    body.append(el("p", "skye-sync-hint", state.saved ? "Done. Your synced lyrics are saved for this song." : "The lyrics couldn't be saved. Your timing is still here, so try again."));
    row.append(btn("Copy .lrc", "", copy), btn("Do it again", "", start),
      state.saved ? btn("Show lyrics", "primary", show) : btn("Try again", "primary", () => { save(); render(); }));
    body.append(row);
    row.lastChild.focus();
  }

  function tap() {
    if (state?.phase !== "sync") return;
    state.stamps.push(C.stampFor(P.getProgress()));
    if (state.stamps.length >= state.lines.length) { save(); state.phase = "done"; }
    render();
  }

  function undo() {
    if (state?.phase !== "sync" || !state.stamps.length) return;
    state.stamps.pop();
    P.seek(Math.max(0, (state.stamps.at(-1) ?? 0) - 2000)); // a little before the last kept line
    render();
  }

  function save() {
    try {
      const all = JSON.parse(localStorage.getItem(STORE)) || {};
      all[state.uri] = C.toLyricsPlus(state.lines, state.stamps);
      localStorage.setItem(STORE, JSON.stringify(all));
      state.saved = true;
      window.dispatchEvent(new Event("skye-lyrics-saved"));
    } catch (e) {
      console.error("[skye] lyrics not saved", e);
      state.saved = false;
    }
  }

  function show() {
    close();
    const h = Spicetify.Platform.History;
    if (h.location.pathname !== "/lyrics-plus") h.push("/lyrics-plus");
  }

  async function copy() {
    const text = C.toLRC(state.lines, state.stamps, { title: state.title, artist: state.artist });
    try {
      await (Spicetify.Platform?.ClipboardAPI?.copy?.(text) ?? navigator.clipboard.writeText(text));
      toast("Copied as .lrc");
    } catch {
      toast("Couldn't copy to the clipboard.", true);
    }
  }

  function onKey(e) {
    if (!state) return;
    if (e.key === "Escape") {
      e.preventDefault(); e.stopPropagation();
      // during syncing, Esc goes back to the words (taps dropped) instead of closing everything
      if (state.phase === "sync") { state.stamps = []; state.phase = "ready"; return render(); }
      return close();
    }
    if (state.phase !== "sync") return; // ready/done: let typing and buttons work normally
    if (e.key === " " || e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault(); e.stopPropagation(); // keep Space from toggling play/pause
      if (!e.repeat) tap();
    } else if (e.key === "Backspace" || e.key === "ArrowUp") {
      e.preventDefault(); e.stopPropagation();
      undo();
    }
  }

  const safeOpen = () => { try { open(); } catch (e) { toast(`Lyric sync maker error: ${e?.message || e}`, true); close(); } };
  const b = new Spicetify.Topbar.Button("Sync lyrics yourself", QUILL, safeOpen, false, true);
  b.element?.classList.add("skye-sync-toggle");
})();
