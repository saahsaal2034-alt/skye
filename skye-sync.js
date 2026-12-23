// Skye tap-to-sync: paste plain lyrics, play the song, tap a key on each line -> synced lyrics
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

  return { REACTION_MS, splitLines, stampFor, fmt, monotonic, toLRC, toLyricsPlus };
})();
if (typeof module !== "undefined") module.exports = SkyeSyncCore;

(function skyeSync() {
  if (typeof window === "undefined") return; // loaded by the test runner
  if (!window.Spicetify?.Player?.getProgress || !Spicetify.Topbar?.Button || !document.body) {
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
  let state = null; // { uri, title, artist, lines, stamps, phase }

  function close() {
    window.removeEventListener("keydown", onKey, true);
    P.removeEventListener?.("songchange", onSongChange);
    root?.remove();
    root = null;
    state = null;
  }

  function open() {
    if (root) return close();
    const item = P.data?.item;
    if (!item?.uri) return toast("Play a song first, then open the lyric sync maker.", true);
    state = {
      uri: item.uri,
      title: item.name || item.metadata?.title || "",
      artist: (item.artists || []).map((a) => a.name).join(", ") || item.metadata?.artist_name || "",
      lines: [],
      stamps: [],
      phase: "paste",
    };
    root = el("div");
    root.id = "skye-sync";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", "Sync lyrics");
    document.body.append(root);
    window.addEventListener("keydown", onKey, true);
    P.addEventListener("songchange", onSongChange);
    render();
  }

  function onSongChange() {
    if (state && state.phase === "sync" && P.data?.item?.uri !== state.uri) {
      toast("Song changed, so syncing stopped. Your taps were not saved.", true);
      close();
    }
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

  function render() {
    root.replaceChildren(header());
    const body = el("div", "skye-sync-body");
    root.append(body);

    if (state.phase === "paste") {
      body.append(el("p", "skye-sync-hint",
        "Paste the lyrics you have, one line per lyric line. Blank lines and [Chorus]-style labels are skipped. " +
        "Then the song restarts and you tap Space or Enter as each line begins."));
      const ta = el("textarea", "skye-sync-text");
      ta.placeholder = "Paste lyrics here…";
      ta.value = state.lines.join("\n");
      body.append(ta);
      const row = el("div", "skye-sync-row");
      const count = el("span", "skye-sync-count", "");
      const start = btn("Start syncing", "primary", () => {
        state.lines = C.splitLines(ta.value);
        if (!state.lines.length) return;
        state.stamps = [];
        state.phase = "sync";
        P.seek(0);
        if (!P.isPlaying()) P.play();
        render();
      });
      const update = () => {
        const n = C.splitLines(ta.value).length;
        count.textContent = n ? `${n} lines` : "";
        start.disabled = !n;
      };
      ta.oninput = update;
      update();
      row.append(count, btn("Cancel", "", close), start);
      body.append(row);
      setTimeout(() => ta.focus(), 0);
      return;
    }

    if (state.phase === "sync") {
      const i = state.stamps.length;
      body.append(el("p", "skye-sync-hint", "Space / Enter: line starts now · Backspace: undo and rewind · Esc: cancel"));
      const stage = el("div", "skye-sync-stage");
      stage.append(
        el("div", "skye-sync-line prev", state.lines[i - 1] ?? ""),
        el("div", "skye-sync-line now", state.lines[i] ?? ""),
        el("div", "skye-sync-line next", state.lines[i + 1] ?? ""),
        el("div", "skye-sync-line next2", state.lines[i + 2] ?? ""),
      );
      body.append(stage);
      const bar = el("div", "skye-sync-progress");
      const fill = el("div", "skye-sync-progress-fill");
      fill.style.transform = `scaleX(${i / state.lines.length})`;
      bar.append(fill);
      const row = el("div", "skye-sync-row");
      row.append(el("span", "skye-sync-count", `${i} / ${state.lines.length}`),
        btn("Undo", "", undo), btn("Tap", "primary", tap));
      body.append(bar, row);
      return;
    }

    // review
    body.append(el("p", "skye-sync-hint", "All lines stamped. Check the times, then save."));
    const list = el("div", "skye-sync-review");
    const st = C.monotonic(state.stamps);
    state.lines.forEach((l, i) => {
      const r = el("div", "skye-sync-review-row");
      r.append(el("span", "skye-sync-time", C.fmt(st[i])), el("span", "", l));
      list.append(r);
    });
    body.append(list);
    const row = el("div", "skye-sync-row");
    row.append(
      btn("Redo", "", () => { state.stamps = []; state.phase = "sync"; P.seek(0); if (!P.isPlaying()) P.play(); render(); }),
      btn("Copy .lrc", "", copy),
      btn("Save", "primary", save),
    );
    body.append(row);
  }

  function tap() {
    if (state?.phase !== "sync") return;
    state.stamps.push(C.stampFor(P.getProgress()));
    if (state.stamps.length >= state.lines.length) state.phase = "review";
    render();
  }

  function undo() {
    if (state?.phase !== "sync" || !state.stamps.length) return;
    state.stamps.pop();
    const back = state.stamps.length ? state.stamps[state.stamps.length - 1] : 0;
    // a little before the last kept line; Spicetify reads an exact 1 as "100%", so never pass 1
    const to = Math.max(0, back - 2000);
    P.seek(to === 1 ? 2 : to);
    render();
  }

  function save() {
    let all = {};
    try { all = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { all = {}; }
    all[state.uri] = C.toLyricsPlus(state.lines, state.stamps);
    try {
      localStorage.setItem(STORE, JSON.stringify(all));
    } catch (e) {
      return toast(`Couldn't save: ${e?.message || e}`, true);
    }
    window.dispatchEvent(new Event("skye-lyrics-saved"));
    toast("Synced lyrics saved. Open Lyrics Plus to see them.");
    close();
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
      // during syncing, Esc goes back to the pasted text (taps dropped) instead of closing everything
      if (state.phase === "sync") { state.stamps = []; state.phase = "paste"; return render(); }
      return close();
    }
    if (state.phase !== "sync") return; // paste/review: let typing and buttons work normally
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
