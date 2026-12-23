// Skye: lyrics A-B loop. Press the loop button, click a first and a last line, and that stretch repeats:
// from the first line's start to the moment the line after the last one starts (or the song's end).
const SkyeLoop = (() => {
  // pure: two clicked line starts (any order) + every line start -> { start, end } in ms
  function range(a, b, starts, durationMs) {
    const start = Math.min(a, b), lastLine = Math.max(a, b);
    const next = [...new Set(starts)].filter((t) => t != null && t > lastLine).sort((x, y) => x - y)[0];
    return { start, end: next ?? durationMs };
  }
  // pure: should playback at `pos` jump back? (a 100 ms tick can land just past the end)
  const shouldJump = (r, pos) => !!r && pos >= r.end - 60;

  let picking = false, first = null, loop = null, uri = null;
  const subs = new Set();
  const emit = () => subs.forEach((fn) => fn());
  const toast = (m) => Spicetify.showNotification?.(m);
  const seek = (ms) => Spicetify.Player.seek(ms === 1 ? 2 : ms); // Spicetify reads exactly 1 as "100%"

  function clear(msg) {
    const was = picking || loop;
    picking = false; first = null; loop = null; uri = null;
    if (was && msg) toast(msg);
    emit();
  }
  function toggle() {
    if (picking || loop) return clear("Loop off");
    picking = true; first = null;
    toast("Loop: click the first line");
    emit();
  }
  // called from a lyric line's click; returns true when it consumed the click
  function pick(startTime, starts) {
    if (!picking || startTime == null) return false;
    if (first == null) {
      first = startTime;
      toast("Now click the last line");
    } else {
      loop = range(first, startTime, starts, Spicetify.Player.getDuration());
      uri = Spicetify.Player.data?.item?.uri;
      picking = false; first = null;
      seek(loop.start);
      if (!Spicetify.Player.isPlaying()) Spicetify.Player.play();
      toast("Looping. Press the loop button again to stop");
    }
    emit();
    return true;
  }
  function lineClass(startTime) {
    if (startTime == null) return "";
    if (picking && first === startTime) return " skye-loop-picked";
    if (loop && startTime >= loop.start && startTime < loop.end) return " skye-loop-in";
    return "";
  }
  const state = () => ({ picking, loop, first });
  const subscribe = (fn) => (subs.add(fn), () => subs.delete(fn));

  if (typeof window !== "undefined" && window.Spicetify?.Player?.addEventListener) {
    Spicetify.Player.addEventListener("onprogress", (e) => {
      if (loop && Spicetify.Player.data?.item?.uri === uri && shouldJump(loop, e.data)) seek(loop.start);
    });
    Spicetify.Player.addEventListener("songchange", () => clear());
  }
  return { range, shouldJump, toggle, pick, lineClass, state, subscribe, clear };
})();

// bottom-right button; re-renders itself on loop state changes
const SkyeLoopButton = () => {
  const [, tick] = Spicetify.React.useState(0);
  Spicetify.React.useEffect(() => SkyeLoop.subscribe(() => tick((n) => n + 1)), []);
  const { picking, loop, first } = SkyeLoop.state();
  const label = loop ? "Stop loop" : picking ? (first == null ? "Click the first line" : "Click the last line") : "Loop part of the lyrics";
  return Spicetify.React.createElement(Spicetify.ReactComponent.TooltipWrapper, { label },
    Spicetify.React.createElement("button", {
      className: `lyrics-config-button skye-loop-button${loop ? " skye-loop-on" : picking ? " skye-loop-picking" : ""}`,
      "aria-label": label, "aria-pressed": !!(loop || picking), onClick: SkyeLoop.toggle,
      dangerouslySetInnerHTML: { __html: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6.5A3.5 3.5 0 0 1 6.5 3h5.5"/><path d="M10 1l2 2-2 2"/><path d="M13 9.5A3.5 3.5 0 0 1 9.5 13H4"/><path d="M6 15l-2-2 2-2"/></svg>' },
    }));
};
if (typeof module !== "undefined") module.exports = SkyeLoop;
