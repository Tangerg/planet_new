import { catalog } from "./data.js";
import { applyTheme, coverURL, fixedTheme, themeFor } from "./theme.js";

const { LYRICS, ARTISTS, ALBUMS, SONGS, PLAYLISTS } = catalog;
const byId = (list) => new Map(list.map((x) => [x.id, x]));
const songs = byId(SONGS);
const albums = byId(ALBUMS);
const artists = byId(ARTISTS);
const playlists = byId(PLAYLISTS);

const LINE_GAP = 4.2;
const INTRO = 5;
const OUTRO = 6;
const SPINE = 46;
const SCENES = ["封面", "歌词", "声场"];
const TIMES = ["过去", "此刻", "将来"];
const ROOT_KINDS = new Set(["discover", "library", "me"]);
const LIKED_COVER = { type: { hue: 352, text: "喜欢", latin: "Liked Songs" } };

const albumOf = (s) => albums.get(s.album);
const artistOf = (s) => artists.get(albumOf(s).artist);
const coverOf = (s) => albumOf(s).cover;
const lyricsOf = (s) => LYRICS[s.lyrics].map((text, i) => ({ text, t: INTRO + i * LINE_GAP }));
const durationOf = (s) => INTRO + LYRICS[s.lyrics].length * LINE_GAP + OUTRO;
const FRESH = SONGS.filter((s) => albumOf(s).year === 2026).map((s) => s.id);

const $ = (id) => document.getElementById(id);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pad2 = (n) => String(n).padStart(2, "0");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const fmt = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
};
const ago = (at) => {
  const m = Math.floor((Date.now() - at) / 60000);
  if (m < 1) return "刚刚";
  if (m < 60) return `${m} 分钟前`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} 小时前` : "昨天";
};

const svg = (body, size, fill) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill ? "currentColor" : "none"}" stroke="${fill ? "none" : "currentColor"}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const HEART = '<path d="M12 20s-7.5-4.6-7.5-10.1A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/>';
const ICON = {
  play: (s = 18) => svg('<path d="M7 4.5v15l13-7.5z"/>', s, true),
  pause: (s = 18) => svg('<rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/>', s, true),
  next: (s = 18) => svg('<path d="M5 5v14l10-7z"/><rect x="16.6" y="5" width="2.4" height="14" rx="1"/>', s, true),
  prev: (s = 18) => svg('<path d="M19 5v14L9 12z"/><rect x="5" y="5" width="2.4" height="14" rx="1"/>', s, true),
  heart: (s = 16) => svg(HEART, s, false),
  heartOn: (s = 16) => svg(HEART, s, true),
  nextUp: (s = 16) => svg('<path d="M4 6h12M4 11h8M4 16h6M17 11v8m0 0 3-3m-3 3-3-3"/>', s, false),
  x: (s = 16) => svg('<path d="M6 6l12 12M18 6 6 18"/>', s, false),
  back: (s = 18) => svg('<path d="M15 5l-7 7 7 7"/>', s, false),
  search: (s = 18) => svg('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>', s, false),
  shuffle: (s = 15) => svg('<path d="M3 7h3c4 0 6 10 10 10h5M3 17h3c1.5 0 2.7-1.4 3.6-3.2M14.4 9.4C15.3 8 16.4 7 18 7h3m-3-3 3 3-3 3m0 4 3 3-3 3"/>', s, false),
  spark: (s = 18) => svg('<path d="M12 4v4M12 16v4M4 12h4M16 12h4M6.5 6.5l2.5 2.5M15 15l2.5 2.5M17.5 6.5 15 9M9 15l-2.5 2.5"/>', s, false),
};

const startedAt = Date.now();
const state = {
  queue: [...playlists.get("p1").tracks],
  source: "p1",
  idx: 0,
  pos: 14,
  playing: false,
  history: [
    { id: "s8", at: startedAt - 26 * 3600e3 },
    { id: "s6", at: startedAt - 40 * 60e3 },
    { id: "s10", at: startedAt - 21 * 60e3 },
    { id: "s4", at: startedAt - 8 * 60e3 },
  ],
  liked: new Set(["s3", "s7", "s9", "s13"]),
  colorMode: "song",
  hints: true,
  scene: 0,
  time: 1,
  sheets: [],
  stats: { played: 0, seconds: 0 },
};
const current = () => songs.get(state.queue[state.idx]);

const root = document.documentElement;
const stage = $("stage");
const track = $("track");
const scenesEl = $("scenes");
let lyr = null;
let paletteOpen = false;
const pal = { items: [], sel: 0 };
let stageAccent = [185, 167, 255];

/* ---------- lists & playback ---------- */

function listTracks(key) {
  if (key === "liked") return [...state.liked];
  if (key === "fresh") return FRESH;
  if (playlists.has(key)) return playlists.get(key).tracks;
  if (albums.has(key)) return SONGS.filter((s) => s.album === key).map((s) => s.id);
  if (artists.has(key)) return SONGS.filter((s) => albumOf(s).artist === key).map((s) => s.id);
  return [];
}

function sourceText() {
  const key = state.source;
  if (key === "liked") return "来自 我喜欢的音乐";
  if (key === "fresh") return "来自 新歌";
  if (playlists.has(key)) return `来自 歌单 · ${playlists.get(key).title}`;
  if (albums.has(key)) return `来自 专辑 · ${albums.get(key).title}`;
  if (artists.has(key)) return `来自 艺人 · ${artists.get(key).name}`;
  return "来自 你的选择";
}

function leaveCurrent() {
  const s = current();
  if (!s || state.pos < 2) return;
  state.history.push({ id: s.id, at: Date.now() });
  if (state.history.length > 40) state.history.shift();
  if (state.pos >= durationOf(s) - 1) state.stats.played++;
}

function setTrack(idx) {
  leaveCurrent();
  state.idx = clamp(idx, 0, state.queue.length - 1);
  state.pos = 0;
  state.playing = true;
  onTrackChanged();
}

function playList(key, i = 0, shuffle = false) {
  let ids = [...listTracks(key)];
  if (!ids.length) return;
  if (shuffle) {
    for (let k = ids.length - 1; k > 0; k--) {
      const j = Math.floor(Math.random() * (k + 1));
      [ids[k], ids[j]] = [ids[j], ids[k]];
    }
    i = 0;
  }
  leaveCurrent();
  state.queue = ids;
  state.source = key;
  state.idx = i;
  state.pos = 0;
  state.playing = true;
  onTrackChanged();
}

function next() {
  if (state.idx < state.queue.length - 1) return setTrack(state.idx + 1);
  state.playing = false;
  state.pos = durationOf(current());
  renderPlayState();
}

function prev() {
  if (state.pos > 3 || state.idx === 0) {
    state.pos = 0;
    return;
  }
  setTrack(state.idx - 1);
}

function togglePlay() {
  if (!state.playing && state.pos >= durationOf(current()) - 0.1) state.pos = 0;
  state.playing = !state.playing;
  renderPlayState();
}

function playNext(id) {
  state.queue.splice(state.idx + 1, 0, id);
  renderFuture();
  toast(`下一首播放：${songs.get(id).title}`);
}

function playNow(id) {
  if (current().id === id) {
    if (!state.playing) togglePlay();
    return;
  }
  state.queue.splice(state.idx + 1, 0, id);
  setTrack(state.idx + 1);
}

function removeAt(i) {
  if (i <= state.idx) return;
  const [id] = state.queue.splice(i, 1);
  renderFuture();
  toast(`已移出队列：${songs.get(id).title}`);
}

function toggleLike(id) {
  const on = !state.liked.has(id);
  if (on) state.liked.add(id);
  else state.liked.delete(id);
  renderLikes();
  toast(on ? `已喜欢：${songs.get(id).title}` : `取消喜欢：${songs.get(id).title}`);
}

function onTrackChanged() {
  renderNow();
  renderPast();
  renderFuture();
  renderCapsule();
  renderPlayState();
  markCurrentRows();
  refreshStageTheme();
}

/* ---------- theme ---------- */

const ambs = document.querySelectorAll(".amb");
let ambOn = 0;
let themeToken = 0;

function setAmbient(url) {
  if (ambs[ambOn].dataset.url === url) return;
  const nextLayer = ambs[1 - ambOn];
  nextLayer.style.backgroundImage = `url("${url}")`;
  nextLayer.dataset.url = url;
  nextLayer.classList.add("is-on");
  ambs[ambOn].classList.remove("is-on");
  ambOn = 1 - ambOn;
}

async function refreshStageTheme() {
  const cover = coverOf(current());
  const token = ++themeToken;
  setAmbient(coverURL(cover));
  if (state.colorMode === "fixed") {
    applyTheme(root, fixedTheme);
    stageAccent = fixedTheme.accentRgb;
    return;
  }
  const theme = await themeFor(cover);
  if (token !== themeToken || state.colorMode !== "song") return;
  applyTheme(root, theme);
  stageAccent = theme.accentRgb;
}

async function applySheetTheme(entry) {
  if (ROOT_KINDS.has(entry.kind)) return;
  if (state.colorMode === "fixed") return applyTheme(entry.el, fixedTheme);
  const theme = await themeFor(entry.cover);
  if (state.colorMode === "song") applyTheme(entry.el, theme);
}

function setColorMode(mode) {
  state.colorMode = mode;
  refreshStageTheme();
  state.sheets.forEach(applySheetTheme);
  document.querySelectorAll('[data-act="color"]').forEach((b) => b.classList.toggle("is-on", b.dataset.mode === mode));
  toast(mode === "song" ? "颜色：跟随歌曲" : "颜色：固定霓虹绿");
}

/* ---------- stage rendering ---------- */

function renderNow() {
  const s = current();
  const al = albumOf(s);
  const ar = artistOf(s);
  $("sceneCover").innerHTML = `
    <div class="cover-grid">
      <div class="np-text swap-in">
        <div class="np-label"><span>正在播放</span><i></i><span class="mono">${pad2(state.idx + 1)} / ${pad2(state.queue.length)}</span></div>
        <h1 class="np-title display">${esc(s.title)}</h1>
        <div class="np-artist"><a data-act="open" data-kind="artist" data-id="${ar.id}">${esc(ar.name)}</a></div>
        <div class="np-album"><a data-act="open" data-kind="album" data-id="${al.id}">${esc(al.title)}</a> · <span class="mono">${al.year}</span></div>
        <div class="np-data mono"><span><b id="npPos">0:00</b> / ${fmt(durationOf(s))}</span><span>${esc(s.quality)}</span></div>
      </div>
      <div class="np-cover-wrap swap-in" style="animation-delay: 0.08s">
        <img class="np-cover" id="npCover" src="${coverURL(coverOf(s))}" alt="" />
      </div>
    </div>`;

  const lines = lyricsOf(s);
  $("sceneLyrics").innerHTML = `
    <div class="lyr-head"><b>${esc(s.title)}</b> · ${esc(ar.name)}</div>
    <div class="lyr-viewport"><div class="lyr-wrap" id="lyrWrap">${lines
      .map(
        (l, i) =>
          `<div class="line" data-act="seek-line" data-i="${i}">${[...l.text].map((ch) => `<span class="ch">${esc(ch)}</span>`).join("")}</div>`,
      )
      .join("")}</div></div>`;
  lyr = { lines, active: -2, els: [...document.querySelectorAll("#lyrWrap .line")] };
  const wrap = $("lyrWrap");
  wrap.style.transition = "none";
  updateLyrics();
  positionLyrics();
  wrap.getBoundingClientRect();
  wrap.style.transition = "";

  $("fieldMeta").innerHTML = `<div class="display">${esc(s.title)}</div><small>${esc(ar.name)} · ${esc(al.title)}</small>`;
}

function trow({ song, num, right, act, remove }) {
  return `<div class="trow" ${act}>
    <span class="tnum mono">${num}</span>
    <img src="${coverURL(coverOf(song))}" alt="" />
    <div><b>${esc(song.title)}</b><small>${esc(artistOf(song).name)}</small></div>
    <span class="ttime mono">${right}</span>
    ${remove != null ? `<button class="tx" data-act="remove" data-i="${remove}" aria-label="移出队列">${ICON.x(14)}</button>` : "<span></span>"}
  </div>`;
}

function renderPast() {
  const items = state.history.slice(-6);
  $("past").innerHTML = `
    <div class="lane-head"><h2 class="display">听过的</h2><span>今天 · <span class="mono">${state.history.length}</span> 首 · 越往下越近</span></div>
    <div class="lane-list">${items
      .map((h) => trow({ song: songs.get(h.id), num: "", right: ago(h.at), act: `data-act="replay" data-id="${h.id}"` }))
      .join("")}</div>`;
}

function renderFuture() {
  const upcoming = state.queue.slice(state.idx + 1);
  const shown = upcoming.slice(0, 6);
  $("future").innerHTML = `
    <div class="lane-head"><h2 class="display">接下来</h2><span>${esc(sourceText())} · <span class="mono">${upcoming.length}</span> 首</span></div>
    <div class="lane-list">${shown
      .map((id, k) =>
        trow({
          song: songs.get(id),
          num: pad2(k + 1),
          right: fmt(durationOf(songs.get(id))),
          act: `data-act="jump" data-i="${state.idx + 1 + k}"`,
          remove: state.idx + 1 + k,
        }),
      )
      .join("")}</div>
    ${upcoming.length > shown.length ? `<div class="lane-more">还有 ${upcoming.length - shown.length} 首</div>` : ""}
    ${upcoming.length === 0 ? `<div class="lane-more">队列放到底了。按 ⌘K 找点别的。</div>` : ""}`;
}

function updateLyrics() {
  if (!lyr) return;
  const { lines, els } = lyr;
  let active = -1;
  for (let i = 0; i < lines.length; i++) if (lines[i].t <= state.pos) active = i;
  if (active !== lyr.active) {
    lyr.active = active;
    els.forEach((el, i) => {
      el.classList.toggle("is-current", i === active);
      el.classList.toggle("is-near", Math.abs(i - active) === 1);
    });
    positionLyrics();
  }
  if (active < 0) return;
  const chars = els[active].children;
  const span = (lines[active + 1]?.t ?? lines[active].t + LINE_GAP) - lines[active].t;
  const progress = clamp((state.pos - lines[active].t) / (span * 0.82), 0, 1) * chars.length;
  for (let i = 0; i < chars.length; i++) {
    const fill = clamp(progress - i, 0, 1);
    chars[i].style.setProperty("--f", fill.toFixed(3));
    chars[i].classList.toggle("is-singing", fill > 0 && fill < 1);
  }
}

function positionLyrics() {
  const wrap = $("lyrWrap");
  if (!wrap || !lyr) return;
  const el = lyr.els[Math.max(0, lyr.active)];
  const y = window.innerHeight * 0.44 - (el.offsetTop + el.offsetHeight / 2);
  wrap.style.transform = `translateY(${y}px)`;
}

function renderDots() {
  $("sceneDots").innerHTML = SCENES.map(
    (label, i) => `<button class="${i === state.scene ? "is-on" : ""}" data-act="scene" data-i="${i}">${label}</button>`,
  ).join("");
  $("timeDots").innerHTML = TIMES.map(
    (label, i) => `<button class="${i === state.time ? "is-on" : ""}" data-act="time" data-i="${i}"><span>${label}</span><i></i></button>`,
  ).join("");
}

const hintUsed = new Set();
function renderHint() {
  $("hint").innerHTML = `<span><kbd>← →</kbd> 看法</span><span><kbd>↑ ↓</kbd> 时间</span><span><kbd>⌘K</kbd> 一切</span><span><kbd>空格</kbd> 播放</span>`;
  $("hint").classList.toggle("is-off", !state.hints);
}
function noteUsed(kind) {
  hintUsed.add(kind);
  if (hintUsed.size === 3 && state.hints) setHints(false, true);
}
function setHints(on, auto = false) {
  state.hints = on;
  renderHint();
  document.querySelectorAll('[data-act="hints"]').forEach((b) => b.classList.toggle("is-on", (b.dataset.on === "1") === on));
  if (auto) toast("三根轴都用过了，提示先收起。在「我」里可以再打开");
}

/* ---------- capsule ---------- */

const capEls = {};
function renderCapsule() {
  const s = current();
  const liked = state.liked.has(s.id);
  $("capsule").innerHTML = `
    <button class="cap-art" data-act="home" aria-label="回到舞台"><img id="capArt" src="${coverURL(coverOf(s))}" alt="" /></button>
    <div class="cap-meta" data-act="home"><div class="cap-title">${esc(s.title)}</div><div class="cap-artist">${esc(artistOf(s).name)}</div></div>
    <div class="cap-more">
      <span class="cap-time mono" id="capTime">0:00 / ${fmt(durationOf(s))}</span>
      <button class="icon-btn cap-like ${liked ? "is-liked" : ""}" data-act="like" data-id="${s.id}" aria-label="喜欢">${liked ? ICON.heartOn() : ICON.heart()}</button>
      <button class="icon-btn" data-act="prev" aria-label="上一首">${ICON.prev(16)}</button>
      <button class="icon-btn" data-act="next" aria-label="下一首">${ICON.next(16)}</button>
    </div>
    <button class="cap-play" id="capPlay" data-act="toggle" aria-label="播放或暂停"></button>
    <div class="cap-bar" data-act="seek-bar"><i id="capBar"></i></div>`;
  capEls.bar = $("capBar");
  capEls.time = $("capTime");
  capEls.play = $("capPlay");
  capEls.shown = -1;
}

function renderPlayState() {
  capEls.play.innerHTML = state.playing ? ICON.pause() : ICON.play();
  document.body.classList.toggle("is-paused", !state.playing);
}

function renderLikes() {
  document.querySelectorAll('[data-act="like"]').forEach((b) => {
    const on = state.liked.has(b.dataset.id);
    b.classList.toggle("is-liked", on);
    b.innerHTML = on ? ICON.heartOn() : ICON.heart();
  });
}

function markCurrentRows() {
  const id = current().id;
  document.querySelectorAll(".row[data-song]").forEach((r) => r.classList.toggle("is-current", r.dataset.song === id));
}

/* ---------- top nav ---------- */

function renderNav() {
  const rootKind = state.sheets[0]?.kind;
  $("topnav").innerHTML = `
    <span class="wordmark">PLANET</span>
    ${[
      ["discover", "发现"],
      ["library", "曲库"],
      ["me", "我"],
    ]
      .map(([k, l]) => `<button class="nav-item ${rootKind === k ? "is-on" : ""}" data-act="nav" data-kind="${k}">${l}</button>`)
      .join("")}
    <button class="search-pill" data-act="palette">${ICON.search(15)}<span>搜索或执行</span><kbd>⌘K</kbd></button>`;
}

/* ---------- sheets ---------- */

function rowHTML(s, list, i) {
  const ar = artistOf(s);
  const al = albumOf(s);
  const liked = state.liked.has(s.id);
  return `<div class="row ${current().id === s.id ? "is-current" : ""}" data-act="play-list" data-list="${list}" data-i="${i}" data-song="${s.id}">
    <span class="rlead"><span class="rnum mono">${pad2(i + 1)}</span><span class="bars"><i></i><i></i><i></i></span></span>
    <img src="${coverURL(coverOf(s))}" alt="" />
    <div class="rmeta">
      <div class="rtitle">${esc(s.title)}</div>
      <div class="rsub"><a data-act="open" data-kind="artist" data-id="${ar.id}">${esc(ar.name)}</a> · <a data-act="open" data-kind="album" data-id="${al.id}">${esc(al.title)}</a></div>
    </div>
    <button class="rbtn" data-act="next-up" data-id="${s.id}" aria-label="下一首播放" title="下一首播放">${ICON.nextUp()}</button>
    <button class="rbtn ${liked ? "is-liked" : ""}" data-act="like" data-id="${s.id}" aria-label="喜欢">${liked ? ICON.heartOn() : ICON.heart()}</button>
    <span class="rdur mono">${fmt(durationOf(s))}</span>
  </div>`;
}

const cardPlaylist = (p) =>
  `<div class="card" data-act="open" data-kind="playlist" data-id="${p.id}"><img src="${coverURL(p.cover)}" alt="" /><b>${esc(p.title)}</b><small>${esc(p.curator)}</small></div>`;
const cardAlbum = (al) =>
  `<div class="card" data-act="open" data-kind="album" data-id="${al.id}"><img src="${coverURL(al.cover)}" alt="" /><b>${esc(al.title)}</b><small>${esc(artists.get(al.artist).name)} · <span class="mono">${al.year}</span></small></div>`;
const personHTML = (a) =>
  `<div class="person" data-act="open" data-kind="artist" data-id="${a.id}"><img src="${coverURL(a.image)}" alt="" /><b>${esc(a.name)}</b></div>`;
const playButtons = (list, label = "播放") =>
  `<div class="dbtns"><button class="btn-primary" data-act="play-list" data-list="${list}" data-i="0">${ICON.play(14)} ${label}</button><button class="btn" data-act="shuffle" data-list="${list}">${ICON.shuffle()} 随机</button></div>`;

function discoverSheet() {
  const d = new Date();
  const p1 = playlists.get("p1");
  return {
    title: "发现",
    html: `
      <div class="s-date mono">${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} · 星期${"日一二三四五六"[d.getDay()]}</div>
      <h1 class="s-title display">发现</h1>
      <div class="feature" data-act="open" data-kind="playlist" data-id="p1">
        <img src="${coverURL(p1.cover)}" alt="" />
        <div>
          <div class="kicker">每天 6 点更新 · <span class="mono">${p1.tracks.length}</span> 首</div>
          <div class="display">今日推荐</div>
          <p>${esc(p1.curator)}，混进了几首你还没听过的。</p>
          ${playButtons("p1")}
        </div>
      </div>
      <div class="section"><div class="section-head"><h3>编辑部歌单</h3></div><div class="grid">${PLAYLISTS.slice(1).map(cardPlaylist).join("")}</div></div>
      <div class="section"><div class="section-head"><h3>新歌</h3><span>本周</span></div>${FRESH.slice(0, 6)
        .map((id, i) => rowHTML(songs.get(id), "fresh", i))
        .join("")}</div>
      <div class="section"><div class="section-head"><h3>艺人</h3></div><div class="people">${ARTISTS.map(personHTML).join("")}</div></div>`,
  };
}

function librarySheet() {
  const liked = [...state.liked];
  return {
    title: "曲库",
    html: `
      <h1 class="s-title display">曲库</h1>
      <div class="liked-card" data-act="open" data-kind="liked" data-id="liked">
        <div class="mosaic">${liked
          .slice(0, 4)
          .map((id) => `<img src="${coverURL(coverOf(songs.get(id)))}" alt="" />`)
          .join("")}</div>
        <div>
          <div class="display">我喜欢的音乐</div>
          <small><span class="mono">${liked.length}</span> 首 · 在任何地方按 L 喜欢正在放的歌</small>
          <div class="dbtns"><button class="btn-primary" data-act="play-list" data-list="liked" data-i="0">${ICON.play(14)} 播放</button></div>
        </div>
      </div>
      <div class="section"><div class="section-head"><h3>专辑</h3><span class="mono">${ALBUMS.length}</span></div><div class="grid">${ALBUMS.map(cardAlbum).join("")}</div></div>
      <div class="section"><div class="section-head"><h3>艺人</h3><span class="mono">${ARTISTS.length}</span></div><div class="people">${ARTISTS.map(personHTML).join("")}</div></div>
      <div class="section"><div class="section-head"><h3>歌单</h3><span class="mono">${PLAYLISTS.length}</span></div><div class="grid">${PLAYLISTS.map(cardPlaylist).join("")}</div></div>`,
  };
}

function meSheet() {
  const seg = (act, options) =>
    `<div class="seg">${options.map(([value, label, on]) => `<button class="${on ? "is-on" : ""}" data-act="${act}" ${value}>${label}</button>`).join("")}</div>`;
  return {
    title: "我",
    html: `
      <h1 class="s-title display">我</h1>
      <div class="stats">
        <div class="stat"><b>${state.stats.played}</b><span>本次听完的歌</span></div>
        <div class="stat"><b>${Math.floor(state.stats.seconds / 60)}</b><span>本次收听分钟</span></div>
        <div class="stat"><b>${state.liked.size}</b><span>喜欢的歌</span></div>
      </div>
      <div class="section">
        <div class="section-head"><h3>设置</h3></div>
        <div class="setting"><span>界面颜色<small>跟随歌曲：每首歌从封面取一套颜色。固定：现在应用里的霓虹绿，留着对比。</small></span>${seg("color", [
          ['data-mode="song"', "跟随歌曲", state.colorMode === "song"],
          ['data-mode="fixed"', "固定霓虹绿", state.colorMode === "fixed"],
        ])}</div>
        <div class="setting"><span>操作提示<small>舞台左下角的快捷键提示。</small></span>${seg("hints", [
          ['data-on="1"', "显示", state.hints],
          ['data-on="0"', "隐藏", !state.hints],
        ])}</div>
      </div>
      <div class="section">
        <div class="section-head"><h3>快捷键</h3></div>
        <div class="keys">
          <kbd>← →</kbd><span>切换看法：封面 / 歌词 / 声场</span>
          <kbd>↑ ↓</kbd><span>沿时间走：听过的 / 此刻 / 接下来</span>
          <kbd>⌘K</kbd><span>搜索一切、执行一切</span>
          <kbd>空格</kbd><span>播放 / 暂停</span>
          <kbd>⌘← ⌘→</kbd><span>上一首 / 下一首</span>
          <kbd>L</kbd><span>喜欢正在放的歌</span>
          <kbd>Esc</kbd><span>退一层抽屉；没有抽屉时回到此刻</span>
        </div>
      </div>`,
  };
}

function collectionSheet(kind, id) {
  let title;
  let cover;
  let kindLabel;
  let sub;
  let list = id;
  if (kind === "playlist") {
    const p = playlists.get(id);
    [title, cover, kindLabel, sub] = [p.title, p.cover, "歌单", esc(p.curator)];
  } else if (kind === "album") {
    const al = albums.get(id);
    const ar = artists.get(al.artist);
    [title, cover, kindLabel] = [al.title, al.cover, "专辑"];
    sub = `<a data-act="open" data-kind="artist" data-id="${ar.id}">${esc(ar.name)}</a> · <span class="mono">${al.year}</span>`;
  } else {
    [title, cover, kindLabel, sub, list] = ["我喜欢的音乐", LIKED_COVER, "歌单", "你点过的红心", "liked"];
  }
  const ids = listTracks(list);
  const total = ids.reduce((t, sid) => t + durationOf(songs.get(sid)), 0);
  return {
    title,
    cover,
    html: `
      <div class="dhead">
        <img src="${coverURL(cover)}" alt="" />
        <div>
          <div class="dkind">${kindLabel}</div>
          <h1 class="display">${esc(title)}</h1>
          <div class="dsub">${sub}<span class="mono">· ${ids.length} 首 · ${fmt(total)}</span></div>
          ${playButtons(list)}
        </div>
      </div>
      ${ids.map((sid, i) => rowHTML(songs.get(sid), list, i)).join("")}`,
  };
}

function artistSheet(id) {
  const a = artists.get(id);
  const ids = listTracks(id);
  return {
    title: a.name,
    cover: a.image,
    html: `
      <div class="ahead">
        <img src="${coverURL(a.image)}" alt="" />
        <div>
          <div class="dkind">艺人</div>
          <h1 class="display">${esc(a.name)}</h1>
          <p>${esc(a.bio)}</p>
          ${playButtons(id, "播放热门")}
        </div>
      </div>
      <div class="section"><div class="section-head"><h3>热门</h3></div>${ids.map((sid, i) => rowHTML(songs.get(sid), id, i)).join("")}</div>
      <div class="section"><div class="section-head"><h3>专辑</h3></div><div class="grid">${ALBUMS.filter((al) => al.artist === id)
        .map(cardAlbum)
        .join("")}</div></div>`,
  };
}

function sheetContent({ kind, id }) {
  if (kind === "discover") return discoverSheet();
  if (kind === "library") return librarySheet();
  if (kind === "me") return meSheet();
  if (kind === "artist") return artistSheet(id);
  return collectionSheet(kind, id);
}

function buildSheet(entry, depth) {
  const { title, cover, html } = sheetContent(entry);
  entry.title = title;
  entry.cover = cover;
  const el = document.createElement("section");
  el.className = "sheet";
  el.setAttribute("aria-label", title);
  el.innerHTML = `
    <button class="spine" data-act="spine" aria-label="回到 ${esc(title)}">${cover ? `<img src="${coverURL(cover)}" alt="" />` : ""}<span>${esc(title)}</span></button>
    <div class="sheet-body">
      <div class="sheet-bar">
        <div class="crumb">${depth > 0 ? `<button class="icon-btn" data-act="back" aria-label="返回上一层">${ICON.back()}</button><span>${esc(state.sheets[depth - 1].title)}</span>` : ""}</div>
        <button class="icon-btn" data-act="close" aria-label="回到舞台">${ICON.x(18)}</button>
      </div>
      ${html}
    </div>`;
  return el;
}

function layoutSheets() {
  const n = state.sheets.length;
  state.sheets.forEach((s, i) => {
    const top = i === n - 1;
    s.el.classList.toggle("is-collapsed", !top);
    s.el.style.right = top ? "0px" : `calc(var(--sheet-w) + ${(n - 2 - i) * SPINE}px)`;
  });
}

function pushSheet(entry) {
  const open = state.sheets.findIndex((s) => s.kind === entry.kind && s.id === entry.id);
  if (open >= 0) return popTo(open);
  entry.el = buildSheet(entry, state.sheets.length);
  state.sheets.push(entry);
  entry.el.classList.add("is-entering");
  $("sheets").append(entry.el);
  layoutSheets();
  entry.el.getBoundingClientRect();
  entry.el.classList.remove("is-entering");
  applySheetTheme(entry);
  syncUnder();
}

function popTo(depth) {
  while (state.sheets.length - 1 > depth) {
    const { el } = state.sheets.pop();
    el.classList.add("is-leaving");
    el.style.pointerEvents = "none";
    setTimeout(() => el.remove(), 650);
  }
  layoutSheets();
  syncUnder();
}

const popSheet = () => popTo(state.sheets.length - 2);
const closeAll = () => popTo(-1);

function openRoot(kind, toggle = true) {
  if (state.sheets[0]?.kind === kind) {
    if (toggle && state.sheets.length === 1) return closeAll();
    return popTo(0);
  }
  closeAll();
  pushSheet({ kind });
}

function syncUnder() {
  stage.classList.toggle("is-under", state.sheets.length > 0);
  renderNav();
}

/* ---------- fly ---------- */

function flyTarget() {
  const onStage = !state.sheets.length && state.time === 1 && state.scene === 0;
  return (onStage ? $("npCover") : $("capArt"))?.getBoundingClientRect();
}

function fly(img, to) {
  if (!img || !to) return;
  const from = img.getBoundingClientRect();
  if (!from.width || !to.width) return;
  const f = document.createElement("img");
  f.src = img.src;
  f.className = "flyer";
  Object.assign(f.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`, transformOrigin: "0 0" });
  document.body.append(f);
  const round = to.width < 60;
  f.animate(
    [
      { transform: "translate(0, 0) scale(1)", borderRadius: "4px" },
      { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width})`, borderRadius: round ? "50%" : "4px" },
    ],
    { duration: 680, easing: "cubic-bezier(.22,1,.36,1)" },
  ).finished.then(() => {
    f.remove();
    $("capsule").classList.remove("cap-pulse");
    void $("capsule").offsetWidth;
    $("capsule").classList.add("cap-pulse");
  });
}

/* ---------- 2D stage navigation ---------- */

let offX = 0;
let offY = 0;
const laneH = () => window.innerHeight * 0.72;
const anchorX = (i) => -i * window.innerWidth;
const anchorY = (i) => -i * laneH();

function applyOffsets(settle) {
  track.classList.toggle("is-settling", settle);
  scenesEl.classList.toggle("is-settling", settle);
  track.style.transform = `translate3d(0, ${offY}px, 0)`;
  scenesEl.style.transform = `translate3d(${offX}px, 0, 0)`;
}

function goScene(i, user = true) {
  state.scene = clamp(i, 0, SCENES.length - 1);
  offX = anchorX(state.scene);
  applyOffsets(true);
  if (user) noteUsed("x");
  afterAnchor();
}

function goTime(i, user = true) {
  state.time = clamp(i, 0, TIMES.length - 1);
  offY = anchorY(state.time);
  applyOffsets(true);
  if (user) noteUsed("y");
  afterAnchor();
}

function afterAnchor() {
  renderDots();
  stage.classList.toggle("is-away", state.time !== 1);
}

function rubber(v, lo, hi) {
  if (v > hi) return hi + (v - hi) * 0.28;
  if (v < lo) return lo + (v - lo) * 0.28;
  return v;
}

function drag(axis, start, raw) {
  const span = axis === "x" ? window.innerWidth : laneH();
  const base = axis === "x" ? anchorX(start) : anchorY(start);
  const lo = axis === "x" ? anchorX(SCENES.length - 1) : anchorY(TIMES.length - 1);
  const v = rubber(clamp(base + raw, base - span, base + span), lo, 0);
  if (axis === "x") offX = v;
  else offY = v;
  applyOffsets(false);
}

function settleGesture(axis, start, raw, threshold = 0.16) {
  const moved = raw / (axis === "x" ? window.innerWidth : laneH());
  let target = start;
  if (moved < -threshold) target = start + 1;
  else if (moved > threshold) target = start - 1;
  if (axis === "x") goScene(target);
  else goTime(target);
}

const blocked = () => state.sheets.length > 0 || paletteOpen;

let wheel = null;
let wheelTimer = 0;
stage.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    if (blocked()) return;
    const now = performance.now();
    let dx = e.deltaX;
    let dy = e.deltaY;
    if (e.shiftKey && dx === 0) [dx, dy] = [dy, 0];
    if (e.deltaMode === 1) [dx, dy] = [dx * 18, dy * 18];
    if (!wheel || now - wheel.last > 220) wheel = { axis: null, raw: 0, start: 0, last: now, stepAt: 0, notched: false };
    wheel.last = now;
    if (!wheel.axis) {
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      wheel.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      wheel.start = wheel.axis === "x" ? state.scene : state.time;
      const legacy = wheel.axis === "x" ? e.wheelDeltaX : e.wheelDeltaY;
      wheel.notched = e.deltaMode === 1 || (legacy !== 0 && Math.abs(legacy) % 120 === 0);
    }
    const d = wheel.axis === "x" ? dx : dy;
    if (wheel.notched) {
      if (now - wheel.stepAt > 300) {
        wheel.stepAt = now;
        const step = Math.sign(d);
        if (wheel.axis === "x") goScene(state.scene + step);
        else goTime(state.time + step);
      }
      return;
    }
    wheel.raw -= d;
    drag(wheel.axis, wheel.start, wheel.raw);
    clearTimeout(wheelTimer);
    const g = wheel;
    wheelTimer = setTimeout(() => {
      settleGesture(g.axis, g.start, g.raw);
      wheel = null;
    }, 120);
  },
  { passive: false },
);

let pointer = null;
let dragEndedAt = -Infinity;
stage.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || blocked() || e.target.closest("button, a, .trow, .scene-dots, .time-dots")) return;
  pointer = { x: e.clientX, y: e.clientY, id: e.pointerId, axis: null, start: 0, raw: 0 };
});
stage.addEventListener("pointermove", (e) => {
  if (!pointer || e.pointerId !== pointer.id) return;
  const dx = e.clientX - pointer.x;
  const dy = e.clientY - pointer.y;
  if (!pointer.axis) {
    if (Math.hypot(dx, dy) < 8) return;
    pointer.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    pointer.start = pointer.axis === "x" ? state.scene : state.time;
    stage.setPointerCapture(e.pointerId);
  }
  pointer.raw = pointer.axis === "x" ? dx : dy;
  drag(pointer.axis, pointer.start, pointer.raw);
});
const endPointer = () => {
  if (!pointer) return;
  if (pointer.axis) {
    dragEndedAt = performance.now();
    settleGesture(pointer.axis, pointer.start, pointer.raw, 0.12);
  }
  pointer = null;
};
stage.addEventListener("pointerup", endPointer);
stage.addEventListener("pointercancel", endPointer);

/* ---------- palette ---------- */

function commands() {
  const s = current();
  const upcoming = songs.get(state.queue[state.idx + 1]);
  const toStage = (scene, time) => () => {
    closeAll();
    goTime(time);
    if (scene != null) goScene(scene);
  };
  return [
    { label: state.playing ? "暂停" : "播放", sub: s.title, keys: "play pause 播放 暂停 bofang zanting", hint: "空格", run: togglePlay },
    { label: "下一首", sub: upcoming ? upcoming.title : "队列放到底了", keys: "next skip 下一首 切歌 xiayishou", hint: "⌘→", run: next },
    { label: "上一首", keys: "prev previous back 上一首 shangyishou", hint: "⌘←", run: prev },
    { label: state.liked.has(s.id) ? "取消喜欢这首歌" : "喜欢这首歌", sub: s.title, keys: "like love heart 喜欢 红心 xihuan", hint: "L", run: () => toggleLike(s.id) },
    { label: "看歌词", keys: "lyrics 歌词 geci", run: toStage(1, 1) },
    { label: "看封面", keys: "cover 封面 fengmian", run: toStage(0, 1) },
    { label: "看声场", keys: "visualizer field wave 声场 可视化 波浪", run: toStage(2, 1) },
    { label: "接下来放什么", keys: "queue next up 队列 接下来 将来 duilie", run: toStage(null, 2) },
    { label: "刚才听过什么", keys: "history recent 历史 听过 过去 lishi", run: toStage(null, 0) },
    { label: "打开发现", keys: "discover 发现 faxian", run: () => openRoot("discover", false) },
    { label: "打开曲库", keys: "library 曲库 收藏 quku", run: () => openRoot("library", false) },
    { label: "颜色跟随歌曲", keys: "color theme 颜色 主题 跟随 yanse", run: () => setColorMode("song") },
    { label: "颜色固定为霓虹绿", keys: "color theme 颜色 主题 固定 霓虹 yanse", run: () => setColorMode("fixed") },
  ].map((c) => ({ ...c, kind: "command" }));
}

const songItem = (s) => ({
  kind: "song",
  label: s.title,
  sub: `${artistOf(s).name} · ${albumOf(s).title}`,
  img: coverURL(coverOf(s)),
  hint: "播放",
  run: (mod) => (mod ? playNext(s.id) : playNow(s.id)),
});
const collectionItem = (kind) => (x) => ({
  kind,
  label: x.title,
  sub: kind === "playlist" ? `歌单 · ${x.curator}` : `专辑 · ${artists.get(x.artist).name}`,
  img: coverURL(x.cover),
  hint: "打开",
  run: (mod) => (mod ? playList(x.id) : pushSheet({ kind, id: x.id })),
});
const artistItem = (a) => ({
  kind: "artist",
  label: a.name,
  sub: "艺人",
  img: coverURL(a.image),
  round: true,
  hint: "打开",
  run: (mod) => (mod ? playList(a.id) : pushSheet({ kind: "artist", id: a.id })),
});

function openPalette() {
  paletteOpen = true;
  noteUsed("k");
  const el = $("palette");
  el.hidden = false;
  el.innerHTML = `
    <div class="pal-scrim" data-pal="close"></div>
    <div class="pal-panel" role="dialog" aria-label="搜索或执行">
      <div class="pal-input">${ICON.search(20)}<input id="palInput" placeholder="搜歌、艺人、专辑、歌单，或输入命令，比如“下一首”" autocomplete="off" spellcheck="false" /><kbd>esc</kbd></div>
      <div class="pal-list" id="palList"></div>
      <div class="pal-foot mono"><span><kbd>↑↓</kbd> 选择</span><span><kbd>↵</kbd> 播放 / 打开</span><span><kbd>⌘↵</kbd> 下一首播放 / 直接播放</span><span><kbd>esc</kbd> 关闭</span></div>
    </div>`;
  const input = $("palInput");
  input.addEventListener("input", () => refreshPalette(input.value));
  input.focus();
  refreshPalette("");
}

function closePalette() {
  paletteOpen = false;
  const el = $("palette");
  el.hidden = true;
  el.innerHTML = "";
}

function refreshPalette(q) {
  const query = q.trim().toLowerCase();
  const hit = (...fields) => fields.some((f) => f && f.toLowerCase().includes(query));
  let groups;
  if (!query) {
    const recent = [...new Set(state.history.map((h) => h.id).reverse())].slice(0, 3).map((id) => songItem(songs.get(id)));
    groups = [
      ["最近听过", recent],
      ["操作", commands().slice(0, 6)],
    ];
  } else {
    const cmds = commands().filter((c) => hit(c.label, c.keys));
    groups = [
      ["歌曲", SONGS.filter((s) => hit(s.title, artistOf(s).name, albumOf(s).title)).slice(0, 6).map(songItem)],
      ["艺人", ARTISTS.filter((a) => hit(a.name)).slice(0, 3).map(artistItem)],
      [
        "歌单与专辑",
        [
          ...PLAYLISTS.filter((p) => hit(p.title, p.curator)).map(collectionItem("playlist")),
          ...ALBUMS.filter((al) => hit(al.title, artists.get(al.artist).name)).map(collectionItem("album")),
        ].slice(0, 5),
      ],
      ["操作", cmds.slice(0, 5)],
    ];
    if (cmds.some((c) => c.label.toLowerCase().startsWith(query) || c.keys.split(" ").includes(query))) groups.unshift(groups.pop());
  }
  groups = groups.filter(([, items]) => items.length);
  pal.items = groups.flatMap(([, items]) => items);
  pal.sel = 0;
  let k = 0;
  $("palList").innerHTML = groups.length
    ? groups
        .map(
          ([name, items]) =>
            `<div class="pal-group">${name}</div>` +
            items
              .map((it) => {
                const i = k++;
                const art = it.img ? `<img class="${it.round ? "round" : ""}" src="${it.img}" alt="" />` : `<span class="glyph">${ICON.spark()}</span>`;
                return `<div class="pal-item ${i === 0 ? "is-sel" : ""}" data-pi="${i}">${art}<div><b>${esc(it.label)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ""}</div><span class="act">${it.hint ?? ""}</span></div>`;
              })
              .join(""),
        )
        .join("")
    : `<div class="pal-empty">没找到「${esc(q)}」。试试歌名、艺人，或者“下一首”“歌词”。</div>`;
}

function selectPal(i) {
  if (!pal.items.length) return;
  pal.sel = (i + pal.items.length) % pal.items.length;
  document.querySelectorAll(".pal-item").forEach((el) => el.classList.toggle("is-sel", +el.dataset.pi === pal.sel));
  document.querySelector(".pal-item.is-sel")?.scrollIntoView({ block: "nearest" });
}

function runPal(i, mod) {
  const it = pal.items[i];
  if (!it) return;
  closePalette();
  it.run(mod);
}

function paletteKey(e) {
  if (e.key === "Escape") {
    e.preventDefault();
    closePalette();
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    selectPal(pal.sel + 1);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    selectPal(pal.sel - 1);
  } else if (e.key === "Enter" && !e.isComposing) {
    e.preventDefault();
    runPal(pal.sel, e.metaKey || e.ctrlKey);
  }
}

$("palette").addEventListener("mousemove", (e) => {
  const item = e.target.closest(".pal-item");
  if (item && +item.dataset.pi !== pal.sel) selectPal(+item.dataset.pi);
});
$("palette").addEventListener("click", (e) => {
  if (e.target.closest('[data-pal="close"]')) return closePalette();
  const item = e.target.closest(".pal-item");
  if (item) runPal(+item.dataset.pi, e.metaKey || e.ctrlKey);
});

/* ---------- toast ---------- */

let toastTimer = 0;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("is-on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("is-on"), 2000);
}

/* ---------- input routing ---------- */

function act(el, e) {
  const { dataset: d } = el;
  switch (d.act) {
    case "nav":
      return openRoot(d.kind);
    case "palette":
      return openPalette();
    case "open":
      return pushSheet({ kind: d.kind, id: d.id });
    case "play-list": {
      const img = el.querySelector("img") || el.closest(".feature, .liked-card, .sheet-body")?.querySelector("img");
      const to = flyTarget();
      playList(d.list, +d.i);
      return fly(img, to);
    }
    case "shuffle":
      playList(d.list, 0, true);
      return toast("随机播放");
    case "like":
      return toggleLike(d.id);
    case "next-up":
      return playNext(d.id);
    case "remove":
      return removeAt(+d.i);
    case "jump":
      setTrack(+d.i);
      return goTime(1);
    case "replay":
      playNow(d.id);
      return goTime(1);
    case "spine":
      return popTo(state.sheets.findIndex((s) => s.el.contains(el)));
    case "back":
      return popSheet();
    case "close":
      return closeAll();
    case "scene":
      return goScene(+d.i);
    case "time":
      return goTime(+d.i);
    case "toggle":
      return togglePlay();
    case "next":
      return next();
    case "prev":
      return prev();
    case "home":
      closeAll();
      return goTime(1);
    case "seek-bar": {
      const r = el.getBoundingClientRect();
      state.pos = clamp((e.clientX - r.left) / r.width, 0, 1) * durationOf(current());
      return;
    }
    case "seek-line":
      state.pos = lyr.lines[+d.i].t + 0.01;
      if (!state.playing) togglePlay();
      return;
    case "color":
      return setColorMode(d.mode);
    case "hints":
      return setHints(d.on === "1");
  }
}

document.addEventListener("click", (e) => {
  if (performance.now() - dragEndedAt < 80) return;
  if (e.target.closest("#palette")) return;
  const el = e.target.closest("[data-act]");
  if (state.sheets.length && e.target.closest("#stage")) return closeAll();
  if (!el) {
    if (state.time !== 1 && e.target.closest("#now")) goTime(1);
    return;
  }
  act(el, e);
});

document.addEventListener("keydown", (e) => {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === "k") {
    e.preventDefault();
    return paletteOpen ? closePalette() : openPalette();
  }
  if (paletteOpen) return paletteKey(e);
  if (e.target.matches("input, textarea")) return;
  if (e.key === " ") {
    e.preventDefault();
    return togglePlay();
  }
  if (e.key === "/") {
    e.preventDefault();
    return openPalette();
  }
  if (e.key === "Escape") {
    if (state.sheets.length) return popSheet();
    if (state.time !== 1) return goTime(1);
    return;
  }
  if (mod && e.key === "ArrowRight") {
    e.preventDefault();
    return next();
  }
  if (mod && e.key === "ArrowLeft") {
    e.preventDefault();
    return prev();
  }
  if (e.key.toLowerCase() === "l" && !mod) return toggleLike(current().id);
  if (state.sheets.length) return;
  const moves = { ArrowLeft: () => goScene(state.scene - 1), ArrowRight: () => goScene(state.scene + 1), ArrowUp: () => goTime(state.time - 1), ArrowDown: () => goTime(state.time + 1) };
  if (moves[e.key]) {
    e.preventDefault();
    moves[e.key]();
  }
});

window.addEventListener("resize", () => {
  offX = anchorX(state.scene);
  offY = anchorY(state.time);
  applyOffsets(false);
  positionLyrics();
});

/* ---------- field + frame loop ---------- */

const field = $("field");
const fctx = field.getContext("2d");
let energy = 0;

function drawField(t, dt) {
  if (Math.abs(offX - anchorX(2)) >= window.innerWidth - 1) return;
  const dpr = window.devicePixelRatio || 1;
  const w = field.clientWidth;
  const h = field.clientHeight;
  if (field.width !== Math.round(w * dpr) || field.height !== Math.round(h * dpr)) {
    field.width = Math.round(w * dpr);
    field.height = Math.round(h * dpr);
  }
  fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  fctx.clearRect(0, 0, w, h);
  const target = state.playing ? 0.5 + 0.5 * Math.abs(Math.sin(t * 1.7) * Math.sin(t * 0.63 + 1)) : 0.06;
  energy += (target - energy) * Math.min(1, dt * 3);
  const [r, g, b] = stageAccent;
  for (let k = 0; k < 8; k++) {
    const amp = (h * 0.05 + k * h * 0.012) * (0.25 + energy);
    const freq = 1.1 + k * 0.33;
    const phase = t * (0.45 + k * 0.12) + k * 1.3;
    fctx.beginPath();
    for (let x = 0; x <= w; x += 6) {
      const u = x / w;
      const y = h * 0.5 + Math.sin(u * Math.PI * freq + phase) * amp * Math.sin(u * Math.PI) + Math.sin(u * 11 + t * 2.2 + k) * amp * 0.16;
      if (x === 0) fctx.moveTo(x, y);
      else fctx.lineTo(x, y);
    }
    fctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${0.8 - k * 0.085})`;
    fctx.lineWidth = k === 0 ? 2.2 : 1.1;
    fctx.stroke();
  }
}

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (state.playing) {
    state.pos += dt;
    state.stats.seconds += dt;
    if (state.pos >= durationOf(current())) next();
  }
  const d = durationOf(current());
  capEls.bar.style.width = `${clamp(state.pos / d, 0, 1) * 100}%`;
  const whole = Math.floor(state.pos);
  if (whole !== capEls.shown) {
    capEls.shown = whole;
    capEls.time.textContent = `${fmt(state.pos)} / ${fmt(d)}`;
    const np = $("npPos");
    if (np) np.textContent = fmt(state.pos);
  }
  updateLyrics();
  drawField(now / 1000, dt);
  requestAnimationFrame(frame);
}

/* ---------- boot ---------- */

renderNav();
renderDots();
renderHint();
onTrackChanged();
offY = anchorY(state.time);
applyOffsets(false);
requestAnimationFrame(frame);
