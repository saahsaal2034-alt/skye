// @ts-check
// Skye ratings: 1-5 stars per song (player bar, right-click > Rate, small badge in song lists, stars on the hovered song) and a player button
// that keeps your queue filled with your 4 and 5 star songs only. Ratings live in this Spotify's own storage.
function skyeRate() {
  const note = (o) => localStorage.setItem("skye:rate-check", JSON.stringify({ at: new Date().toISOString(), ...o }));
  const missing = [["player", Spicetify.Player?.origin?._state], ["queue", Spicetify.Platform?.PlayerAPI], ["menu", Spicetify.ContextMenu], ["bar", Spicetify.Playbar]].filter(([, ok]) => !ok).map(([k]) => k);
  if (missing.length) { if (++skyeRate.tries === 30) note({ waiting: missing }); return setTimeout(skyeRate, 300); }
  try { start(); } catch (e) { note({ error: String(e?.stack || e).slice(0, 400) }); console.error("[skye] ratings", e); }

  function start() {
  const KEY = "skye:ratings", GOOD = 4, FILL = 30;
  let ratings = {};
  try { ratings = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { console.warn("[skye] ratings unreadable, starting empty", e); }
  const isSong = (uri) => /^spotify:(track|local):/.test(uri || "");
  const playing = () => Spicetify.Player.data?.item?.uri;
  const rate = (uris, stars) => {
    for (const uri of uris) if (stars) ratings[uri] = stars; else delete ratings[uri];
    localStorage.setItem(KEY, JSON.stringify(ratings));
    paint(); badges();
  };

  // ---- a row of five stars; `song` says which song it rates at that moment ----
  const STAR = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 1.2l2.06 4.3 4.7.62-3.45 3.26.87 4.67L8 11.76l-4.18 2.29.87-4.67L1.24 6.12l4.7-.62z"/></svg>';
  const starRow = (song) => {
    const el = document.createElement("div");
    el.className = "skye-stars";
    el.setAttribute("role", "group");
    el.setAttribute("aria-label", "Rate this song");
    const near = (n) => { el.classList.toggle("pointing", n > 0); [...el.children].forEach((b, i) => b.classList.toggle("near", i < n)); };
    for (let n = 1; n <= 5; n++) {
      const b = document.createElement("button");
      b.type = "button";
      b.innerHTML = STAR;
      b.title = b.ariaLabel = `${n} star${n > 1 ? "s" : ""}`;
      b.onclick = () => { const uri = song(); if (isSong(uri)) rate([uri], ratings[uri] === n ? 0 : n); }; // same star again clears it
      b.onpointerenter = () => near(n);
      el.append(b);
    }
    el.onpointerleave = () => near(0);
    const show = () => {
      const uri = song(), stars = ratings[uri] || 0;
      el.hidden = !isSong(uri);
      [...el.children].forEach((b, i) => { b.classList.toggle("on", i < stars); b.setAttribute("aria-pressed", String(i + 1 === stars)); });
    };
    return { el, show };
  };
  const { el: bar, show: showBar } = starRow(playing);
  bar.id = "skye-stars";

  // ---- the same stars on the song under the pointer, at the end of its title column ----
  const ROW = ".main-trackList-trackListRow";
  const { el: pick5, show: showPick } = starRow(() => { const row = pick5.closest(ROW); return row && songOf(row); });
  for (const b of pick5.children) b.tabIndex = -1; // keyboard users have right-click > Rate; five stops per song would be in the way
  // the row must not select, play or drag the song when a star is pressed
  for (const type of ["click", "dblclick", "mousedown", "pointerdown"]) pick5.addEventListener(type, (e) => e.stopPropagation());
  let over = null, wait = 0;
  const follow = (e) => {
    over = e.target.closest?.(ROW) ?? null;
    clearTimeout(wait); // rows flying past while scrolling keep restarting this, so nothing is done until they stop
    wait = setTimeout(() => {
      const row = over ?? document.querySelector(`${ROW}[data-skye-hot]`), cell = row?.querySelector(".main-trackList-rowSectionStart");
      if (!cell) return pick5.remove();
      if (pick5.parentElement !== cell) { pick5.onpointerleave(); cell.append(pick5); }
      showPick();
    }, over ? 70 : 250);
  };
  document.addEventListener("pointerover", follow, { passive: true });
  document.documentElement.addEventListener("pointerleave", follow);
  const paint = () => { showBar(); if (pick5.isConnected) showPick(); };

  // ---- right-click > Rate ----
  const item = (stars) => new Spicetify.ContextMenu.Item(stars ? "★".repeat(stars) + "☆".repeat(5 - stars) : "Remove rating", (uris) => rate(uris, stars));
  new Spicetify.ContextMenu.SubMenu("Rate", [5, 4, 3, 2, 1, 0].map(item), (uris) => uris.length > 0 && uris.every(isSong)).register();

  // ---- badge beside rated songs in lists: the row's song comes from React, its markup doesn't carry it ----
  const songOf = (row) => {
    let f = row[Object.keys(row).find((k) => k.startsWith("__reactFiber$"))];
    for (let i = 0; f && i < 14; i++, f = f.return) {
      const p = f.memoizedProps, uri = p?.uri ?? p?.track?.uri ?? p?.item?.uri;
      if (isSong(uri)) return uri;
    }
  };
  const badges = () => {
    for (const row of document.querySelectorAll(".main-trackList-trackListRow")) {
      const title = row.querySelector(".main-trackList-rowMainContentTitle"), stars = title && ratings[songOf(row)];
      const badge = stars ? `★${stars}` : null;
      if (title && title.getAttribute("data-skye-stars") !== badge) badge ? title.setAttribute("data-skye-stars", badge) : title.removeAttribute("data-skye-stars"); // writing the same value again would still wake the page
    }
  };

  // ---- the "best songs only" queue ----
  const api = Spicetify.Platform.PlayerAPI;
  const STATE = "skye:best"; // { before, mine } while the mode is on, so a restart can still give the old queue back
  let state = null, busy = false;
  try { state = JSON.parse(localStorage.getItem(STATE) || "null"); } catch {}
  const keep = (next) => { state = next; if (next) localStorage.setItem(STATE, JSON.stringify(next)); else localStorage.removeItem(STATE); };
  const queued = () => api.getQueue()?.queued ?? [];
  // Spotify refuses a queue change made before the last one has come back, so wait until it shows
  const until = async (done) => {
    for (let i = 0; i < 60; i++) { if (done()) return; await new Promise((r) => setTimeout(r, 50)); }
    throw new Error("queue did not update");
  };
  const add = async (uris) => {
    if (!uris.length) return;
    const want = queued().length + uris.length;
    await api.addToQueue(uris.map((uri) => ({ uri })));
    await until(() => queued().length >= want);
  };
  const remove = async (tracks) => {
    if (!tracks.length) return;
    const want = queued().length - tracks.length;
    await api.removeFromQueue(tracks);
    await until(() => queued().length <= want);
  };
  const pick = () => { // 5 stars come up three times as readily as 4
    const skip = new Set([playing(), ...queued().map((t) => t.uri)]);
    return Object.keys(ratings).filter((uri) => ratings[uri] >= GOOD && !skip.has(uri))
      .map((uri) => [Math.random() ** (ratings[uri] > GOOD ? 1 / 3 : 1), uri]).sort((a, b) => b[0] - a[0]).slice(0, FILL).map(([, uri]) => uri);
  };
  const fill = async () => {
    const uris = pick();
    keep({ ...state, mine: [...new Set([...state.mine, ...uris])] });
    await add(uris);
  };
  const putBack = async () => {
    const { before, mine } = state;
    await remove(queued().filter((t) => mine.includes(t.uri))); // songs you queued meanwhile stay
    await add(before);
    keep(null);
  };
  const toggle = async () => {
    if (busy) return;
    if (!state && !Object.entries(ratings).some(([uri, n]) => n >= GOOD && uri !== playing())) return Spicetify.showNotification("Rate a few songs 4 or 5 stars first");
    busy = true;
    try {
      if (state) {
        await putBack();
        Spicetify.showNotification("Your normal queue is back");
      } else {
        const old = queued();
        keep({ before: old.map((t) => t.uri), mine: [] });
        await remove(old);
        await fill();
        Spicetify.showNotification("Best songs only: your 4 and 5 star songs are up next");
      }
    } catch (e) {
      console.error("[skye] queue", e);
      Spicetify.showNotification("Spotify didn't accept the queue change. Press the button again to go back.", true);
    }
    busy = false;
    show();
  };
  const show = () => { button.active = !!state; button.label = label(); };
  const label = () => state ? "Best songs only: on" : "Play only my best songs";
  const button = new Spicetify.Playbar.Button(label(), `<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M10.7 1l1.35 2.85 3.1.4-2.27 2.15.57 3.08-2.75-1.5-2.75 1.5.57-3.08L6.25 4.25l3.1-.4zM1 4h4v1.5H1zm0 4h5v1.5H1zm0 4h13v1.5H1z"/></svg>`, toggle);
  button.element.classList.add("skye-best");
  show();

  Spicetify.Player.addEventListener("songchange", () => {
    paint();
    if (!state || busy || queued().length > 2) return;
    busy = true;
    fill().catch((e) => console.error("[skye] refill", e)).then(() => { busy = false; });
  });
  const place = () => { // Spotify rebuilds the player bar now and then
    const left = document.querySelector(".main-nowPlayingBar-left");
    if (left && bar.parentElement !== left) left.append(bar);
    showBar(); // a song already loaded at start sends no songchange
    badges();
    if (pick5.isConnected) showPick(); // Spotify may reuse the row for another song
  };
  place();
  setInterval(() => { if (!document.hidden) place(); }, 800);
  setTimeout(() => { // a note for troubleshooting: did everything find its place?
    const rows = [...document.querySelectorAll(".main-trackList-trackListRow")];
    note({ stars: bar.isConnected, size: [bar.offsetWidth, bar.offsetHeight], level: Math.round(bar.getBoundingClientRect().top - bar.parentElement.getBoundingClientRect().top), button: button.element.isConnected, queue: Array.isArray(api.getQueue()?.queued), rows: [rows.filter(songOf).length, rows.length], cells: document.querySelectorAll(`${ROW} .main-trackList-rowSectionStart`).length });
  }, 5000);
  }
}
skyeRate.tries = 0;
skyeRate();
