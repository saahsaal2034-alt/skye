// LRCLIB provider, Skye edition: same output as the bundled one, but it no longer gives up when the
// album name or a "(feat. …)" / "- Remastered" tag differs. Order of attempts:
//   1. exact /api/get (title + artist + album + duration)       -- what the original did
//   2. /api/get without album (album names differ a lot between Spotify and LRCLIB)
//   3. /api/search by cleaned title + main artist, best candidate by title/artist/duration
//   4. /api/search free text "main artist cleaned title"
// Synced results beat plain ones; candidates more than 10 s off the track length are rejected.
const ProviderLRCLIB = (() => {
  const BASE = "https://lrclib.net/api";
  const headers = () => ({
    "x-user-agent": `spicetify v${Spicetify.Config.version} (https://github.com/spicetify/cli)`,
  });

  // "Song (feat. X) - Remastered 2011 [Live]" -> "song"
  function cleanTitle(t) {
    return String(t || "")
      .replace(/\s*[([](feat\.?|ft\.?|with|prod\.?)[^)\]]*[)\]]/gi, "")
      .replace(/\s+-\s+.*(remaster|version|edit|mix|live|mono|stereo|deluxe|bonus|single|from|acoustic|sped|slowed).*$/i, "")
      .replace(/\s*[([][^)\]]*(remaster|version|edit|live|mono|stereo|deluxe|bonus|sped|slowed)[^)\]]*[)\]]/gi, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }
  // "A, B & C" -> "a"
  function mainArtist(a) {
    return String(a || "").split(/\s*(?:,|&| x | feat\.? | ft\.? |;)\s*/i)[0].trim().toLowerCase();
  }
  const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "");

  // lower is better; Infinity = reject
  function score(c, want) {
    if (c.instrumental) return 50;
    const dur = Math.abs((c.duration || 0) - want.duration);
    if (c.duration && dur > 10) return Infinity;
    const ct = norm(cleanTitle(c.trackName)), wt = norm(want.title);
    const title = ct === wt ? 0 : ct && wt && (ct.includes(wt) || wt.includes(ct)) ? 8 : Infinity;
    const ca = norm(mainArtist(c.artistName)), wa = norm(want.artist);
    const artist = ca && wa && (ca.includes(wa) || wa.includes(ca) || norm(c.artistName).includes(wa)) ? 0 : 20;
    return title + artist + dur + (c.syncedLyrics ? 0 : 30) + (c.duration ? 0 : 5);
  }
  function pickBest(list, want) {
    let best = null, bestScore = Infinity;
    for (const c of list || []) {
      const s = score(c, want);
      if (s < bestScore) { best = c; bestScore = s; }
    }
    return best;
  }

  async function getJSON(path, params) {
    const qs = Object.entries(params).filter(([, v]) => v !== undefined && v !== "")
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
    try {
      const res = await fetch(`${BASE}/${path}?${qs}`, { headers: headers() });
      return res.status === 200 ? await res.json() : null;
    } catch {
      return null;   // network hiccup on one attempt: fall through to the next
    }
  }

  async function findLyrics(info) {
    const durr = info.duration / 1000;
    const want = { title: cleanTitle(info.title), artist: mainArtist(info.artist), duration: durr };
    const good = (d) => d && (d.syncedLyrics || d.lyricsfile);

    let data = await getJSON("get", { track_name: info.title, artist_name: info.artist, album_name: info.album, duration: durr });
    if (!good(data)) {
      const noAlbum = await getJSON("get", { track_name: info.title, artist_name: info.artist, duration: durr });
      if (good(noAlbum) || (noAlbum && !data)) data = noAlbum;
    }
    if (!good(data)) {
      const found = pickBest(await getJSON("search", { track_name: want.title, artist_name: want.artist }), want)
        || pickBest(await getJSON("search", { q: `${want.artist} ${want.title}` }), want);
      if (good(found) || (found && !data)) data = found;
    }

    if (!data) return { error: "Request error: Track wasn't found", uri: info.uri };

    const lyrics = data.lyricsfile
      ? await Lyricsfile.parseYaml(data.lyricsfile, info.duration)
      : { karaoke: null, synced: getSynced(data), unsynced: getUnsynced(data) || getSynced(data) };
    return { ...lyrics, uri: info.uri, provider: "LRCLIB", copyright: null };
  }

  function getUnsynced(body) {
    const unsyncedLyrics = body?.plainLyrics;
    const isInstrumental = body.instrumental;
    if (isInstrumental) return [{ text: "♪ Instrumental ♪" }];

    if (!unsyncedLyrics) return null;

    return Utils.parseLocalLyrics(unsyncedLyrics).unsynced;
  }

  function getSynced(body) {
    const syncedLyrics = body?.syncedLyrics;
    const isInstrumental = body.instrumental;
    if (isInstrumental) return [{ text: "♪ Instrumental ♪" }];

    if (!syncedLyrics) return null;

    return Utils.parseLocalLyrics(syncedLyrics).synced;
  }

  return { findLyrics, _test: { cleanTitle, mainArtist, pickBest } };
})();
