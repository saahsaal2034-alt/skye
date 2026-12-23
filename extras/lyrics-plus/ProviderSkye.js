// Skye: two extra synced-lyrics sources, QQ Music and Kugou (strong for Asian and less common songs).
// Same rule as the Skye Netease fix: a candidate must match title, main artist and length (within 8 s),
// because showing another song's lyrics is worse than showing none.
const SkyeMatch = (() => {
  const key = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "");
  const clean = (t) => Utils.removeExtraInfo(Utils.removeSongFeat(Utils.normalize(t)));
  const mainArtist = (a) => String(a || "").split(/\s*(?:,|&| x | feat\.? | ft\.? |;|、)\s*/i)[0].trim();

  // lower is better; Infinity = reject
  function score({ title, artists, durationSec }, want) {
    const dur = Math.abs(durationSec - want.durationSec);
    if (!(dur <= 8)) return Infinity;
    const it = key(clean(title)), wt = key(want.title);
    const t = it === wt ? 0 : it && wt && (it.includes(wt) || wt.includes(it)) ? 8 : Infinity;
    const a = artists.map(key).some((x) => x && (x.includes(want.artist) || want.artist.includes(x))) ? 0 : 25;
    return t + a + dur;
  }
  const want = (info) => ({ title: clean(info.title), artist: key(mainArtist(info.artist)), artistName: mainArtist(info.artist), durationSec: info.duration / 1000 });
  const best = (cands, w) => cands.map((c) => ({ c, s: score(c, w) })).filter((x) => x.s < Infinity).sort((a, b) => a.s - b.s).map((x) => x.c);

  // drop composer/lyricist credit lines these services prepend as timed lines
  const CREDIT = /^\s*(?:\[[\d:.]+\])\s*(?:作词|作曲|编曲|词|曲|制作人|監製|监制|lyrics?\s*by|composed\s*by|written\s*by|producer)\s*[:：]/i;
  function toResult(lrc, info, provider) {
    // also drop [ti:]/[by:]/[offset:] tag lines: Lyrics Plus's parser misses empty ones like "[by:]" and then
    // reads the whole song as unsynced, because it only checks the first line for a timestamp
    const text = String(lrc || "").replace(/^\uFEFF/, "").split(/\r?\n/)
      .filter((l) => !CREDIT.test(l) && !/^\s*\[[a-zA-Z#]+:[^\]]*\]\s*$/.test(l)).join("\n").trim();
    if (!/^\[\d+:\d+/m.test(text)) throw "No synced lyrics";
    const parsed = Utils.parseLocalLyrics(text);
    if (!parsed.synced?.length) throw "No synced lyrics";
    return { uri: info.uri, provider, copyright: null, karaoke: null, synced: parsed.synced, unsynced: parsed.unsynced };
  }
  return { want, best, toResult, key };
})();

const ProviderQQ = (() => {
  const headers = { Referer: "https://y.qq.com/", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" };
  const SEARCH = "https://c.y.qq.com/soso/fcgi-bin/client_search_cp?format=json&n=10&p=1&w=";
  const LYRIC = "https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?format=json&nobase64=1&g_tk=5381&songmid=";
  const unescape = (s) => new DOMParser().parseFromString(s, "text/html").documentElement.textContent;

  async function findLyrics(info) {
    const w = SkyeMatch.want(info);
    const res = await Spicetify.CosmosAsync.get(SEARCH + encodeURIComponent(`${w.title} ${w.artistName}`), null, headers);
    const cands = (res?.data?.song?.list || []).map((s) => ({
      id: s.songmid, title: s.songname, artists: (s.singer || []).map((x) => x.name), durationSec: s.interval,
    }));
    for (const c of SkyeMatch.best(cands, w).slice(0, 3)) {
      const body = await Spicetify.CosmosAsync.get(LYRIC + c.id, null, headers);
      try { return SkyeMatch.toResult(unescape(body?.lyric || ""), info, "QQ Music"); } catch { /* next candidate */ }
    }
    throw "No lyrics";
  }
  return { findLyrics };
})();

const ProviderKugou = (() => {
  const SEARCH = "https://lyrics.kugou.com/search?ver=1&man=yes&client=pc&hash=";
  const DOWNLOAD = "https://lyrics.kugou.com/download?ver=1&client=pc&fmt=lrc&charset=utf8";
  const fromBase64 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)));

  async function findLyrics(info) {
    const w = SkyeMatch.want(info);
    // Kugou only answers "Artist - Title" and uses the length to rank its own results
    const res = await Spicetify.CosmosAsync.get(
      `${SEARCH}&keyword=${encodeURIComponent(`${w.artistName} - ${w.title}`)}&duration=${Math.round(info.duration)}`);
    const cands = (res?.candidates || []).map((c) => ({
      id: c.id, accesskey: c.accesskey, title: c.song, artists: String(c.singer || "").split(/\s*[、,&]\s*/), durationSec: c.duration / 1000,
    }));
    for (const c of SkyeMatch.best(cands, w).slice(0, 3)) {
      const body = await Spicetify.CosmosAsync.get(`${DOWNLOAD}&id=${c.id}&accesskey=${c.accesskey}`);
      try { return SkyeMatch.toResult(fromBase64(body?.content || ""), info, "Kugou"); } catch { /* next candidate */ }
    }
    throw "No lyrics";
  }
  return { findLyrics };
})();
