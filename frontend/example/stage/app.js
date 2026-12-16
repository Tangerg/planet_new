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
const THIN_SPINE = 12;
const FULL_SPINES = 3;
const LENS = 85;
const IDLE_MS = 6000;
const SCENES = ["封面", "歌词", "声场"];
const ROOT_KINDS = new Set(["discover", "library", "me"]);
const LIKED_COVER = { type: { hue: 352, text: "喜欢", latin: "Liked Songs" } };
const STEERS = {
  calm: { label: "更安静", de: -0.3, dt: 0, keys: "安静 轻 慢 放松 calm quiet soft" },
  loud: { label: "更热烈", de: 0.3, dt: 0, keys: "热烈 燃 嗨 快 带劲 loud energy" },
  acoustic: { label: "更原声", de: 0, dt: -0.3, keys: "原声 不插电 钢琴 吉他 acoustic" },
  electric: { label: "更电子", de: 0, dt: 0.3, keys: "电子 合成器 霓虹 electronic synth" },
};
const REGIONS = [
  { label: "深海 · 氛围", e: 0.12, t: 0.97 },
  { label: "霓虹 · 合成器", e: 0.88, t: 1.0 },
  { label: "雨夜 · 钢琴", e: 0.1, t: -0.03 },
  { label: "现场 · 乐队", e: 0.9, t: 0.04 },
];

const albumOf = (s) => albums.get(s.album);
const artistOf = (s) => artists.get(albumOf(s).artist);
const coverOf = (s) => albumOf(s).cover;
const lyricsOf = (s) => LYRICS[s.lyrics].map((text, i) => ({ text, t: INTRO + i * LINE_GAP }));
const durationOf = (s) => INTRO + LYRICS[s.lyrics].length * LINE_GAP + OUTRO;
const bpmOf = (s) => Math.round(64 + s.energy * 72);
const FRESH = SONGS.filter((s) => albumOf(s).year === 2026).map((s) => s.id);
const moodOf = (e, t) =>
  `${e < 0.36 ? "安静" : e > 0.64 ? "热烈" : "中速"} · ${t < 0.36 ? "原声" : t > 0.64 ? "电子" : "混合"}`;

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
  steer: (s = 18) => svg('<circle cx="12" cy="12" r="8"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>', s, false),
};

const startedAt = Date.now();
const state = {
  queue: [...playlists.get("p1").tracks],
  sourceLabel: "来自 歌单 · 今日推荐",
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
  plays: Object.fromEntries(ARTISTS.map((a) => [a.id, a.plays])),
  colorMode: "song",
  hints: true,
  pulse: !matchMedia("(prefers-reduced-motion: reduce)").matches,
  scene: 0,
  sheets: [],
  timeline: false,
  steer: null,
  immersed: false,
  stats: { played: 0, seconds: 0 },
};
const current = () => songs.get(state.queue[state.idx]);

const root = document.documentElement;
const stage = $("stage");
const scenesEl = $("scenes");
const ribbonEl = $("ribbon");
const timelineEl = $("timeline");
const ambBeat = $("ambBeat");
let lyr = null;
let paletteOpen = false;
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

function labelFor(key) {
  if (key === "liked") return "来自 我喜欢的音乐";
  if (key === "fresh") return "来自 新歌";
  if (playlists.has(key)) return `来自 歌单 · ${playlists.get(key).title}`;
  if (albums.has(key)) return `来自 专辑 · ${albums.get(key).title}`;
  if (artists.has(key)) return `来自 艺人 · ${artists.get(key).name}`;
  return "来自 你的选择";
}

function nearestIds(e, t, exclude, n) {
  return SONGS.filter((s) => !exclude.has(s.id))
    .sort((a, b) => Math.hypot(a.energy - e, a.texture - t) - Math.hypot(b.energy - e, b.texture - t))
    .slice(0, n)
    .map((s) => s.id);
}

function steeredIds(from, steer, exclude, n) {
  const e = clamp(from.energy + steer.de, 0, 1);
  const t = clamp(from.texture + steer.dt, 0, 1);
  const behind = new Set(
    SONGS.filter((s) => (s.energy - from.energy) * steer.de + (s.texture - from.texture) * steer.dt <= 0).map((s) => s.id),
  );
  const ahead = nearestIds(e, t, new Set([...exclude, ...behind]), n);
  return ahead.length >= n ? ahead : [...ahead, ...nearestIds(e, t, new Set([...exclude, ...ahead]), n - ahead.length)];
}

function leaveCurrent() {
  const s = current();
  if (!s || state.pos < 2) return;
  state.history.push({ id: s.id, at: Date.now() });
  if (state.history.length > 40) state.history.shift();
  if (state.pos > 10) state.plays[artistOf(s).id]++;
  if (state.pos >= durationOf(s) - 1) state.stats.played++;
}

function setTrack(idx) {
  leaveCurrent();
  state.idx = clamp(idx, 0, state.queue.length - 1);
  state.pos = 0;
  state.playing = true;
  onTrackChanged();
}

function startQueue(ids, label, i = 0) {
  if (!ids.length) return;
  leaveCurrent();
  state.queue = [...ids];
  state.sourceLabel = label;
  state.idx = clamp(i, 0, ids.length - 1);
  state.pos = 0;
  state.playing = true;
  state.steer = null;
  onTrackChanged();
}

function playList(key, i = 0, shuffle = false) {
  const ids = [...listTracks(key)];
  if (shuffle) {
    for (let k = ids.length - 1; k > 0; k--) {
      const j = Math.floor(Math.random() * (k + 1));
      [ids[k], ids[j]] = [ids[j], ids[k]];
    }
    i = 0;
  }
  startQueue(ids, labelFor(key), i);
}

function relay(n) {
  const base = songs.get(state.queue.at(-1));
  const steer = STEERS[state.steer];
  const exclude = new Set([...state.queue.slice(state.idx), ...state.history.slice(-4).map((h) => h.id)]);
  const ids = steer ? steeredIds(base, steer, exclude, n) : nearestIds(base.energy, base.texture, exclude, n);
  const reason = steer ? `比「${base.title}」${steer.label}` : `和「${base.title}」气质相近`;
  return ids.map((id) => ({ song: songs.get(id), reason }));
}

function next() {
  if (state.idx < state.queue.length - 1) return setTrack(state.idx + 1);
  const [pick] = relay(1);
  if (!pick) {
    state.playing = false;
    return renderPlayState();
  }
  state.queue.push(pick.song.id);
  setTrack(state.idx + 1);
  toast(`接力：${pick.song.title} · ${pick.reason}`);
}

function prev() {
  if (state.pos > 3 || state.idx === 0) {
    state.pos = 0;
    return;
  }
  setTrack(state.idx - 1);
}

function togglePlay() {
  state.playing = !state.playing;
  renderPlayState();
}

function playNow(id) {
  if (current().id === id) {
    if (!state.playing) togglePlay();
    return;
  }
  state.queue.splice(state.idx + 1, 0, id);
  setTrack(state.idx + 1);
}

function snapshot() {
  const queue = [...state.queue];
  const { sourceLabel, steer } = state;
  const id = state.queue[state.idx];
  return () => {
    if (state.queue[state.idx] !== id) return toast("已经换歌了，这一步撤销不了");
    Object.assign(state, { queue, sourceLabel, steer });
    renderQueue();
    toast("已撤销");
  };
}

function insertNext(ids, at = state.idx + 1) {
  const undo = snapshot();
  at = clamp(at, state.idx + 1, state.queue.length);
  state.queue.splice(at, 0, ...ids);
  renderQueue();
  pulseRibbon();
  const nth = at - state.idx;
  toast(
    ids.length > 1
      ? `${ids.length} 首排进了接下来，从第 ${nth} 首开始`
      : `「${songs.get(ids[0]).title}」排在接下来第 ${nth} 首`,
    undo,
  );
}

const playNext = (id) => insertNext([id]);
const adopt = (id) => insertNext([id], state.queue.length);

function moveInQueue(from, to) {
  if (from <= state.idx) return;
  const [id] = state.queue.splice(from, 1);
  if (to > from) to--;
  state.queue.splice(clamp(to, state.idx + 1, state.queue.length), 0, id);
  renderQueue();
}

function removeAt(i) {
  if (i <= state.idx || i >= state.queue.length) return;
  const undo = snapshot();
  const [id] = state.queue.splice(i, 1);
  renderQueue();
  toast(`已移出：${songs.get(id).title}`, undo);
}

function steerTo(key) {
  const st = STEERS[key];
  const s = current();
  const ids = steeredIds(s, st, new Set([s.id, ...state.history.slice(-4).map((h) => h.id)]), 5);
  const undo = snapshot();
  state.queue = [...state.queue.slice(0, state.idx + 1), ...ids];
  state.sourceLabel = `转向 · ${st.label}`;
  state.steer = key;
  renderQueue();
  pulseRibbon();
  toast(`这首放完，接下来${st.label}：${songs.get(ids[0]).title}、${songs.get(ids[1]).title}…`, undo);
}

function toggleSteer(key) {
  if (state.steer !== key) return steerTo(key);
  state.steer = null;
  renderQueue();
  toast("不再转向，接力回到相近的气质");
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
  renderQueue();
  markCurrentRows();
  markTunerNow();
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
  markSeg("color", (b) => b.dataset.mode === mode);
  toast(mode === "song" ? "颜色：跟随歌曲" : "颜色：固定霓虹绿");
}

function markSeg(act, isOn) {
  document.querySelectorAll(`[data-act="${act}"]`).forEach((b) => b.classList.toggle("is-on", isOn(b)));
}

/* ---------- stage ---------- */

function renderNow() {
  const s = current();
  const al = albumOf(s);
  const ar = artistOf(s);
  $("sceneCover").innerHTML = `
    <div class="cover-grid">
      <div class="np-text swap-in">
        <div class="np-label"><span>正在播放</span><i></i><span id="npSource">${esc(state.sourceLabel)}</span></div>
        <h1 class="np-title display">${esc(s.title)}</h1>
        <div class="np-artist"><a data-act="open" data-kind="artist" data-id="${ar.id}">${esc(ar.name)}</a></div>
        <div class="np-album"><a data-act="open" data-kind="album" data-id="${al.id}">${esc(al.title)}</a> · <span class="mono">${al.year}</span></div>
        <div class="np-data mono"><span><b id="npPos">0:00</b> / ${fmt(durationOf(s))}</span><span>${esc(s.quality)}</span><span>${bpmOf(s)} BPM</span></div>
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

  $("fieldMeta").innerHTML = `<div class="display">${esc(s.title)}</div><small>${esc(ar.name)} · ${esc(al.title)} · ${moodOf(s.energy, s.texture)}</small>`;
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
}

const hintUsed = new Set();
function renderHint() {
  $("hint").innerHTML = [
    ["← →", "看法"],
    ["↑", "时间带"],
    ["拖封面", "排队"],
    ["⌘K", "一切"],
    ["F", "沉浸"],
  ]
    .map(([k, v]) => `<span><kbd>${k}</kbd>${v}</span>`)
    .join("");
  $("hint").classList.toggle("is-off", !state.hints);
}
function noteUsed(kind) {
  hintUsed.add(kind);
  if (state.hints && ["x", "y", "k", "d"].every((k) => hintUsed.has(k))) setHints(false, true);
}
function setHints(on, auto = false) {
  state.hints = on;
  renderHint();
  markSeg("hints", (b) => (b.dataset.on === "1") === on);
  if (auto) toast("四种操作都用过了，提示先收起。「我」里可以再打开");
}

/* ---------- ribbon & timeline ---------- */

let capEls = {};

const rbItem = (song, attrs, cls = "") =>
  `<div class="rb-item ${cls}" ${attrs} title="${esc(song.title)} · ${esc(artistOf(song).name)}"><img src="${coverURL(coverOf(song))}" alt="" /></div>`;

function renderQueue() {
  renderRibbon();
  if (state.timeline) renderTimeline();
  const src = $("npSource");
  if (src) src.textContent = state.sourceLabel;
}

function renderRibbon() {
  const s = current();
  const liked = state.liked.has(s.id);
  const past = state.history.slice(-3);
  const upcoming = state.queue.slice(state.idx + 1);
  const shown = upcoming.slice(0, 4);
  const peek = upcoming.length < 2 ? relay(2 - upcoming.length) : [];
  const qiAttrs = (qi) => `data-act="jump" data-i="${qi}" data-qi="${qi}" data-drag="queue:${qi}"`;
  ribbonEl.innerHTML = `
    <div class="rb-past">${past
      .map((h, k) => rbItem(songs.get(h.id), `data-act="replay" data-id="${h.id}" data-drag="song:${h.id}" style="--k:${past.length - 1 - k}"`))
      .join("")}</div>
    <div class="rb-now" data-drop="now">
      <button class="rb-art" data-act="timeline" aria-label="展开时间带" title="展开时间带"><img id="capArt" src="${coverURL(coverOf(s))}" alt="" /></button>
      <div class="rb-meta" data-act="home"><div class="rb-title">${esc(s.title)}</div><div class="rb-artist">${esc(artistOf(s).name)}</div></div>
      <div class="rb-more">
        <span class="rb-time mono" id="capTime">0:00 / ${fmt(durationOf(s))}</span>
        <button class="icon-btn rb-like ${liked ? "is-liked" : ""}" data-act="like" data-id="${s.id}" aria-label="喜欢">${liked ? ICON.heartOn() : ICON.heart()}</button>
        <button class="icon-btn" data-act="prev" aria-label="上一首">${ICON.prev(16)}</button>
        <button class="icon-btn" data-act="next" aria-label="下一首">${ICON.next(16)}</button>
      </div>
      <button class="rb-play" id="capPlay" data-act="toggle" aria-label="播放或暂停"></button>
      <div class="rb-bar" data-act="seek-bar"><i id="capBar"></i></div>
    </div>
    <div class="rb-next" data-drop="next">${shown.map((id, k) => rbItem(songs.get(id), qiAttrs(state.idx + 1 + k))).join("")}${
      upcoming.length > shown.length ? `<button class="rb-count mono" data-act="timeline">+${upcoming.length - shown.length}</button>` : ""
    }${peek
      .map((r) => rbItem(r.song, `data-act="adopt" data-id="${r.song.id}" data-drag="song:${r.song.id}" title="接力 · ${esc(r.reason)}"`, "is-relay"))
      .join("")}</div>`;
  capEls = { bar: $("capBar"), time: $("capTime"), play: $("capPlay"), shown: -1 };
  renderPlayState();
}

function pulseRibbon() {
  ribbonEl.classList.remove("is-pulse");
  void ribbonEl.offsetWidth;
  ribbonEl.classList.add("is-pulse");
}

let tlCursor = null;

function renderTimeline() {
  const s = current();
  const past = state.history.slice(-8);
  const upcoming = state.queue.slice(state.idx + 1);
  const card = (song, attrs, sub, extra = "") =>
    `<div class="tl-item" data-cur ${attrs}><img src="${coverURL(coverOf(song))}" alt="" /><b>${esc(song.title)}</b><small>${sub}</small>${extra}</div>`;
  timelineEl.innerHTML = `
    <div class="tl-head">
      <h2 class="display">时间带</h2>
      <span>拖封面排顺序，拖出去就移出，也能把任何地方的歌拖进来</span>
      <span class="tl-keys mono">← → 选 · ↵ 播放 · ⌫ 移出 · ⌥← ⌥→ 挪位置 · ↓ 收起</span>
      <button class="icon-btn" data-act="timeline-close" aria-label="收起时间带">${ICON.x(18)}</button>
    </div>
    <div class="tl-track" id="tlTrack">
      <div class="tl-group tl-past">
        <div class="tl-label">听过的 · <span class="mono">${state.history.length}</span></div>
        <div class="tl-items">${past
          .map((h) => card(songs.get(h.id), `data-act="replay" data-id="${h.id}" data-drag="song:${h.id}"`, esc(ago(h.at))))
          .join("")}</div>
      </div>
      <div class="tl-group tl-now">
        <div class="tl-label">此刻</div>
        <div class="tl-items" data-drop="now">
          <div class="tl-item tl-now-card" data-cur data-act="toggle">
            <img src="${coverURL(coverOf(s))}" alt="" />
            <b class="display">${esc(s.title)}</b>
            <small>${esc(artistOf(s).name)} · ${moodOf(s.energy, s.texture)}</small>
            <div class="tl-bar"><i id="tlBar"></i></div>
          </div>
        </div>
      </div>
      <div class="tl-group tl-next">
        <div class="tl-label">接下来 · ${esc(state.sourceLabel)} · <span class="mono">${upcoming.length}</span> 首</div>
        <div class="tl-items" data-drop="next">${
          upcoming
            .map((id, k) => {
              const qi = state.idx + 1 + k;
              const song = songs.get(id);
              return card(
                song,
                `data-act="jump" data-i="${qi}" data-qi="${qi}" data-drag="queue:${qi}"`,
                esc(artistOf(song).name),
                `<button class="tx" data-act="remove" data-i="${qi}" aria-label="移出队列">${ICON.x(13)}</button>`,
              );
            })
            .join("") || `<div class="tl-empty">队列放完了，接力会自动接上</div>`
        }</div>
      </div>
      <div class="tl-group tl-relay">
        <div class="tl-label">接力 · 队列放完后自动接上${Object.entries(STEERS)
          .map(([k, st]) => `<button class="chip ${state.steer === k ? "is-on" : ""}" data-act="steer" data-steer="${k}">${st.label}</button>`)
          .join("")}</div>
        <div class="tl-items">${relay(3)
          .map((r) => card(r.song, `data-act="adopt" data-id="${r.song.id}" data-drag="song:${r.song.id}"`, `<span class="tl-reason">${esc(r.reason)}</span>`))
          .join("")}</div>
      </div>
    </div>`;
  $("tlTrack").addEventListener(
    "wheel",
    (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      e.currentTarget.scrollLeft += e.deltaY;
    },
    { passive: false },
  );
  const nodes = cursorNodes();
  if (tlCursor == null) tlCursor = nodes.findIndex((n) => n.classList.contains("tl-now-card"));
  setCursor(tlCursor, false);
}

const cursorNodes = () => [...timelineEl.querySelectorAll("[data-cur]")];

function setCursor(i, smooth = true) {
  const nodes = cursorNodes();
  if (!nodes.length) return;
  tlCursor = clamp(i, 0, nodes.length - 1);
  nodes.forEach((n, k) => n.classList.toggle("is-cursor", k === tlCursor));
  const node = nodes[tlCursor];
  const track = $("tlTrack");
  track.scrollTo({ left: node.offsetLeft - track.clientWidth / 2 + node.offsetWidth / 2, behavior: smooth ? "smooth" : "instant" });
}

function openTimeline() {
  if (state.timeline) return;
  closeAll();
  setImmersed(false);
  state.timeline = true;
  tlCursor = null;
  renderTimeline();
  timelineEl.classList.add("is-open");
  stage.classList.add("is-lifted");
  noteUsed("y");
}

function closeTimeline() {
  if (!state.timeline) return;
  state.timeline = false;
  timelineEl.classList.remove("is-open");
  stage.classList.remove("is-lifted");
}

function timelineKey(e) {
  const node = cursorNodes()[tlCursor];
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    const dir = e.key === "ArrowLeft" ? -1 : 1;
    if (e.altKey && node?.dataset.qi) {
      const qi = +node.dataset.qi;
      if (qi + dir <= state.idx || qi + dir >= state.queue.length) return;
      moveInQueue(qi, dir > 0 ? qi + 2 : qi - 1);
    }
    return setCursor(tlCursor + dir);
  }
  if (e.key === "Enter" && node) {
    e.preventDefault();
    return act(node, e);
  }
  if ((e.key === "Backspace" || e.key === "Delete") && node?.dataset.qi) {
    e.preventDefault();
    return removeAt(+node.dataset.qi);
  }
  if (e.key === "ArrowDown" || e.key === "Escape") {
    e.preventDefault();
    closeTimeline();
  }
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

/* ---------- drag to the ribbon ---------- */

let pending = null;
let dragging = null;
let dragEndedAt = -Infinity;

function payloadIds(payload) {
  const [kind, value] = payload.split(":");
  if (kind === "song") return [value];
  if (kind === "queue") return [state.queue[+value]];
  return [...listTracks(value)];
}

document.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || paletteOpen) return;
  const src = e.target.closest("[data-drag]");
  const control = e.target.closest("button, a, input");
  if (!src || (control && control !== src && src.contains(control))) return;
  pending = { src, x: e.clientX, y: e.clientY, id: e.pointerId };
});

document.addEventListener("pointermove", (e) => {
  if (dragging) return moveDrag(e.clientX, e.clientY);
  if (!pending || e.pointerId !== pending.id) return;
  if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) < 6) return;
  const { src } = pending;
  pending = null;
  startDrag(src, e.clientX, e.clientY);
});

document.addEventListener("pointerup", () => {
  pending = null;
  if (dragging) endDrag();
});

document.addEventListener("pointercancel", () => {
  pending = null;
  if (dragging) cleanupDrag();
});

function startDrag(src, x, y) {
  const payload = src.dataset.drag;
  const ids = payloadIds(payload).filter(Boolean);
  if (!ids.length) return;
  const ghost = document.createElement("div");
  ghost.className = "ghost";
  ghost.innerHTML = `<img src="${src.querySelector("img")?.src ?? coverURL(coverOf(songs.get(ids[0])))}" alt="" /><span></span>`;
  document.body.append(ghost);
  dragging = {
    src,
    payload,
    ids,
    ghost,
    label: ghost.querySelector("span"),
    from: payload.startsWith("queue:") ? +payload.slice(6) : null,
    origin: src.closest("[data-drop]"),
    target: null,
    gap: null,
  };
  if (dragging.from != null) src.classList.add("is-lifted-item");
  document.body.classList.add("is-dragging");
  getSelection()?.removeAllRanges();
  noteUsed("d");
  moveDrag(x, y);
}

function insertionIndex(zone, x) {
  const items = [...zone.querySelectorAll("[data-qi]")].filter((el) => el !== dragging.src);
  for (const el of items) {
    const r = el.getBoundingClientRect();
    if (x < r.left + r.width / 2) return +el.dataset.qi;
  }
  return items.length ? +items.at(-1).dataset.qi + 1 : state.idx + 1;
}

function farFromOrigin(x, y) {
  const r = dragging.origin?.getBoundingClientRect();
  if (!r) return true;
  const dx = Math.max(r.left - x, 0, x - r.right);
  const dy = Math.max(r.top - y, 0, y - r.bottom);
  return Math.hypot(dx, dy) > 40;
}

function moveDrag(x, y) {
  const d = dragging;
  d.ghost.style.transform = `translate(${x - 28}px, ${y - 28}px)`;
  const zone = document.elementFromPoint(x, y)?.closest("[data-drop]");
  let target = null;
  if (zone?.dataset.drop === "now") target = { kind: "now", zone };
  else if (zone?.dataset.drop === "next") target = { kind: "next", zone, at: insertionIndex(zone, x) };
  else if (d.from != null && farFromOrigin(x, y)) target = { kind: "remove" };
  showTarget(target);
  d.target = target;
}

function showTarget(t) {
  const d = dragging;
  document.querySelectorAll("[data-drop].is-target").forEach((z) => z !== t?.zone && z.classList.remove("is-target"));
  if (t?.kind === "now") t.zone.classList.add("is-target");
  if (t?.kind === "next") {
    if (!d.gap || d.gap.zone !== t.zone || d.gap.at !== t.at) {
      d.gap?.el.remove();
      const el = document.createElement("div");
      el.className = "drop-gap";
      const items = [...t.zone.querySelectorAll("[data-qi]")].filter((n) => n !== d.src);
      const before = items.find((n) => +n.dataset.qi === t.at);
      if (before) before.before(el);
      else if (items.length) items.at(-1).after(el);
      else t.zone.prepend(el);
      d.gap = { el, zone: t.zone, at: t.at };
    }
  } else if (d.gap) {
    d.gap.el.remove();
    d.gap = null;
  }
  const count = d.ids.length > 1 ? ` · ${d.ids.length} 首` : "";
  let label;
  if (!t) label = d.from != null ? "松手放回原处" : "拖到下方的时间带";
  else if (t.kind === "now") label = `立即播放${count}`;
  else if (t.kind === "remove") label = "松手移出队列";
  else label = `排在接下来第 ${t.at - state.idx - (d.from != null && d.from < t.at ? 1 : 0)} 首${count}`;
  d.label.textContent = label;
  d.ghost.classList.toggle("is-remove", t?.kind === "remove");
}

function cleanupDrag() {
  const d = dragging;
  d.ghost.remove();
  d.gap?.el.remove();
  d.src.classList.remove("is-lifted-item");
  document.querySelectorAll("[data-drop].is-target").forEach((z) => z.classList.remove("is-target"));
  document.body.classList.remove("is-dragging");
  dragging = null;
}

function endDrag() {
  const { target: t, from, payload, ids } = dragging;
  cleanupDrag();
  dragEndedAt = performance.now();
  if (!t) return;
  if (t.kind === "remove") return removeAt(from);
  if (t.kind === "now") {
    if (from != null) return setTrack(from);
    if (payload.startsWith("list:")) return playList(payload.slice(5));
    return playNow(ids[0]);
  }
  if (from != null) return moveInQueue(from, t.at);
  insertNext(ids, t.at);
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
  return `<div class="row ${current().id === s.id ? "is-current" : ""}" data-act="play-list" data-list="${list}" data-i="${i}" data-song="${s.id}" data-drag="song:${s.id}">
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
  `<div class="card" data-act="open" data-kind="playlist" data-id="${p.id}" data-drag="list:${p.id}"><img src="${coverURL(p.cover)}" alt="" /><b>${esc(p.title)}</b><small>${esc(p.curator)}</small></div>`;
const cardAlbum = (al) =>
  `<div class="card" data-act="open" data-kind="album" data-id="${al.id}" data-drag="list:${al.id}"><img src="${coverURL(al.cover)}" alt="" /><b>${esc(al.title)}</b><small>${esc(artists.get(al.artist).name)} · <span class="mono">${al.year}</span></small></div>`;
const personHTML = (a) =>
  `<div class="person" data-act="open" data-kind="artist" data-id="${a.id}" data-drag="list:${a.id}"><img src="${coverURL(a.image)}" alt="" /><b>${esc(a.name)}</b></div>`;
const playButtons = (list, label = "播放") =>
  `<div class="dbtns"><button class="btn-primary" data-act="play-list" data-list="${list}" data-i="0">${ICON.play(14)} ${label}</button><button class="btn" data-act="shuffle" data-list="${list}">${ICON.shuffle()} 随机</button></div>`;

function tunerHTML() {
  const now = current().id;
  return `<div class="tuner">
    <div class="tn-field">
      <span class="tn-axis tn-left">← 安静</span><span class="tn-axis tn-right">热烈 →</span><span class="tn-axis tn-top">电子 ↑</span><span class="tn-axis tn-bottom">原声 ↓</span>
      <div class="tn-plane">
        ${REGIONS.map((r) => `<span class="tn-region" style="left:${r.e * 100}%;top:${(1 - r.t) * 100}%">${r.label}</span>`).join("")}
        <div class="tn-lens"></div>
        ${SONGS.map(
          (s) =>
            `<div class="tn-dot ${s.id === now ? "is-now" : ""}" data-act="tune-to" data-id="${s.id}" data-drag="song:${s.id}" title="${esc(s.title)} · ${esc(artistOf(s).name)}" style="left:${s.energy * 100}%;top:${(1 - s.texture) * 100}%"><img src="${coverURL(coverOf(s))}" alt="" /></div>`,
        ).join("")}
      </div>
    </div>
    <div class="tn-read">
      <div><div class="tn-mood display"></div><small class="tn-count"></small></div>
      <div class="tn-list"></div>
      <button class="btn-primary" data-act="tune-play">${ICON.play(14)} 从这里开始</button>
    </div>
  </div>`;
}

function discoverSheet() {
  const d = new Date();
  const p1 = playlists.get("p1");
  return {
    title: "发现",
    html: `
      <div class="s-date mono">${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} · 星期${"日一二三四五六"[d.getDay()]}</div>
      <h1 class="s-title display">发现</h1>
      <div class="section-head"><h3>调频</h3><span>拖动光圈，或者用方向键；亮着光环的是正在放的歌</span></div>
      ${tunerHTML()}
      <div class="section">
        <div class="feature" data-act="open" data-kind="playlist" data-id="p1" data-drag="list:p1">
          <img src="${coverURL(p1.cover)}" alt="" />
          <div>
            <div class="kicker">每天 6 点更新 · <span class="mono">${p1.tracks.length}</span> 首</div>
            <div class="display">今日推荐</div>
            <p>${esc(p1.curator)}，混进了几首你还没听过的。</p>
            ${playButtons("p1")}
          </div>
        </div>
      </div>
      <div class="section"><div class="section-head"><h3>编辑部歌单</h3><span>封面可以直接拖到时间带</span></div><div class="grid">${PLAYLISTS.slice(1).map(cardPlaylist).join("")}</div></div>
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
      <div class="liked-card" data-act="open" data-kind="liked" data-id="liked" data-drag="list:liked">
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
  const onOff = (act, on) =>
    seg(act, [
      ['data-on="1"', "开", on],
      ['data-on="0"', "关", !on],
    ]);
  return {
    title: "我",
    html: `
      <h1 class="s-title display">我的星球</h1>
      <div class="planet"><canvas id="planet"></canvas><div class="planet-tip"></div></div>
      <p class="planet-cap">离你越近，最近越常听；星球越大，一共听得越多。点一颗星球去看看。</p>
      <div class="section">
        <div class="stats">
          <div class="stat"><b>${state.stats.played}</b><span>这次听完的歌</span></div>
          <div class="stat"><b>${Math.floor(state.stats.seconds / 60)}</b><span>这次听了几分钟</span></div>
          <div class="stat"><b>${state.liked.size}</b><span>喜欢的歌</span></div>
        </div>
      </div>
      <div class="section">
        <div class="section-head"><h3>设置</h3></div>
        <div class="setting"><span>界面颜色<small>跟随歌曲：每首歌从封面取一套颜色。固定：现在应用里的霓虹绿，留着对比。</small></span>${seg("color", [
          ['data-mode="song"', "跟随歌曲", state.colorMode === "song"],
          ['data-mode="fixed"', "固定霓虹绿", state.colorMode === "fixed"],
        ])}</div>
        <div class="setting"><span>节拍呼吸<small>背景的光随节拍轻轻起伏。系统开了「减弱动态效果」时默认关闭。</small></span>${onOff("pulse", state.pulse)}</div>
        <div class="setting"><span>操作提示<small>舞台左下角的快捷操作提示。</small></span>${onOff("hints", state.hints)}</div>
      </div>
      <div class="section">
        <div class="section-head"><h3>快捷键</h3></div>
        <div class="keys">
          <kbd>← →</kbd><span>换个看法：封面 / 歌词 / 声场</span>
          <kbd>↑ ↓</kbd><span>展开或收起时间带；展开后 ← → 选歌，↵ 播放，⌫ 移出，⌥← ⌥→ 挪位置</span>
          <kbd>拖封面</kbd><span>拖到时间带：插到任意位置，或者拖到正在播放上立即播放</span>
          <kbd>⌘K</kbd><span>搜索或执行一切，也可以直接输入“安静一点”</span>
          <kbd>F</kbd><span>沉浸：只留下音乐，动一下鼠标就回来</span>
          <kbd>空格</kbd><span>播放 / 暂停</span>
          <kbd>⌘← ⌘→</kbd><span>上一首 / 下一首</span>
          <kbd>L</kbd><span>喜欢正在放的歌</span>
          <kbd>Esc</kbd><span>退一层</span>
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
        <img src="${coverURL(cover)}" alt="" data-drag="list:${list}" />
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
    <button class="spine" data-act="spine" aria-label="回到 ${esc(title)}" title="${esc(title)}">${cover ? `<img src="${coverURL(cover)}" alt="" />` : ""}<span>${esc(title)}</span></button>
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
  let offset = 0;
  for (let i = n - 1; i >= 0; i--) {
    const { el } = state.sheets[i];
    const top = i === n - 1;
    const thin = n - 2 - i >= FULL_SPINES;
    el.classList.toggle("is-collapsed", !top);
    el.classList.toggle("is-thin", thin);
    if (top) {
      el.style.right = "0px";
      continue;
    }
    const w = thin ? THIN_SPINE : SPINE;
    el.style.setProperty("--collapsed-w", `${w}px`);
    el.style.right = `calc(var(--sheet-w) + ${offset}px)`;
    offset += w;
  }
}

function pushSheet(entry) {
  const open = state.sheets.findIndex((s) => s.kind === entry.kind && s.id === entry.id);
  if (open >= 0) return popTo(open);
  closeTimeline();
  setImmersed(false);
  entry.el = buildSheet(entry, state.sheets.length);
  state.sheets.push(entry);
  entry.el.classList.add("is-entering");
  $("sheets").append(entry.el);
  layoutSheets();
  entry.el.getBoundingClientRect();
  entry.el.classList.remove("is-entering");
  applySheetTheme(entry);
  initTuner(entry.el);
  bindPlanet(entry.el);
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

/* ---------- tuner ---------- */

const tune = { e: 0.5, t: 0.5, el: null };

function initTuner(sheetEl) {
  const el = sheetEl.querySelector(".tuner");
  if (!el) return;
  const s = current();
  Object.assign(tune, { el, e: s.energy, t: s.texture });
  const plane = el.querySelector(".tn-plane");
  plane.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest("[data-drag]")) return;
    plane.setPointerCapture(e.pointerId);
    el.classList.add("is-tuning");
    const move = (ev) => {
      const r = plane.getBoundingClientRect();
      tune.e = clamp((ev.clientX - r.left) / r.width, 0, 1);
      tune.t = clamp(1 - (ev.clientY - r.top) / r.height, 0, 1);
      updateTuner();
    };
    move(e);
    plane.addEventListener("pointermove", move);
    plane.addEventListener(
      "pointerup",
      () => {
        plane.removeEventListener("pointermove", move);
        el.classList.remove("is-tuning");
      },
      { once: true },
    );
  });
  updateTuner();
}

function tunedSongs() {
  const { width: w, height: h } = tune.el.querySelector(".tn-plane").getBoundingClientRect();
  return SONGS.map((s) => ({ s, d: Math.hypot((s.energy - tune.e) * w, (s.texture - tune.t) * h) })).sort((a, b) => a.d - b.d);
}

function updateTuner() {
  if (!tune.el?.isConnected) return;
  const lens = tune.el.querySelector(".tn-lens");
  lens.style.left = `${tune.e * 100}%`;
  lens.style.top = `${(1 - tune.t) * 100}%`;
  const ranked = tunedSongs();
  const inside = ranked.filter((x) => x.d <= LENS);
  const lit = new Set(inside.map((x) => x.s.id));
  tune.el.querySelectorAll(".tn-dot").forEach((d) => d.classList.toggle("in-lens", lit.has(d.dataset.id)));
  tune.el.querySelector(".tn-mood").textContent = moodOf(tune.e, tune.t);
  tune.el.querySelector(".tn-count").textContent = inside.length ? `光圈里有 ${inside.length} 首` : "光圈里没有歌，会从最近的几首开始";
  tune.el.querySelector(".tn-list").innerHTML = (inside.length ? inside : ranked.slice(0, 3))
    .slice(0, 4)
    .map(
      ({ s }) =>
        `<div class="tn-chip" data-act="play-song" data-id="${s.id}" data-drag="song:${s.id}" title="点一下立即播放，或拖到时间带"><img src="${coverURL(coverOf(s))}" alt="" /><span>${esc(s.title)}</span></div>`,
    )
    .join("");
}

function tunePlay() {
  const ranked = tunedSongs();
  const inside = ranked.filter((x) => x.d <= LENS);
  const ids = (inside.length >= 4 ? inside : ranked.slice(0, 4)).map((x) => x.s.id);
  const mood = moodOf(tune.e, tune.t);
  startQueue(ids, `调频 · ${mood}`);
  toast(`调频到「${mood}」· ${ids.length} 首`);
}

function tunerKey(e) {
  const step = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.key];
  if (step) {
    e.preventDefault();
    tune.e = clamp(tune.e + step[0], 0, 1);
    tune.t = clamp(tune.t + step[1], 0, 1);
    return updateTuner();
  }
  if (e.key === "Enter" && !e.target.closest("button")) {
    e.preventDefault();
    tunePlay();
  }
}

function markTunerNow() {
  const id = current().id;
  tune.el?.querySelectorAll(".tn-dot").forEach((d) => d.classList.toggle("is-now", d.dataset.id === id));
}

const tunerOnTop = () => tune.el?.isConnected && state.sheets.at(-1)?.el.contains(tune.el);

/* ---------- planet ---------- */

const planetImages = new Map();
const planet = { hover: null, bodies: [] };

function planetImage(a) {
  if (!planetImages.has(a.id)) {
    const img = new Image();
    img.src = coverURL(a.image);
    planetImages.set(a.id, img);
  }
  return planetImages.get(a.id);
}

function bindPlanet(sheetEl) {
  const canvas = sheetEl.querySelector("#planet");
  if (!canvas) return;
  const tip = sheetEl.querySelector(".planet-tip");
  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const hit = [...planet.bodies].sort((p, q) => q.depth - p.depth).find((b) => Math.hypot(b.x - x, b.y - y) <= b.size + 4);
    planet.hover = hit?.a.id ?? null;
    canvas.style.cursor = hit ? "pointer" : "default";
    tip.classList.toggle("is-on", Boolean(hit));
    if (!hit) return;
    tip.textContent = `${hit.a.name} · 听过 ${state.plays[hit.a.id]} 次`;
    tip.style.left = `${hit.x}px`;
    tip.style.top = `${hit.y - hit.size}px`;
  });
  canvas.addEventListener("pointerleave", () => {
    planet.hover = null;
    tip.classList.remove("is-on");
  });
  canvas.addEventListener("click", () => {
    if (planet.hover) pushSheet({ kind: "artist", id: planet.hover });
  });
}

function drawPlanet(canvas, t) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h / 2;
  const [r, g, b] = stageAccent;
  const order = [...new Set([...state.history.map((x) => artistOf(songs.get(x.id)).id).reverse(), ...ARTISTS.map((a) => a.id)])];
  const inner = 118;
  const span = (w / 2 - inner - 44) / Math.max(1, order.length - 1);
  planet.bodies = order.map((id, rank) => {
    const a = artists.get(id);
    const rx = inner + rank * span;
    const ry = rx * 0.4;
    const ang = ARTISTS.indexOf(a) * 2.399 + (t * 0.16) / (1 + rank * 0.45);
    const depth = (Math.sin(ang) + 1) / 2;
    const size = (8 + Math.sqrt(state.plays[id]) * 2.1) * (0.74 + depth * 0.34);
    return { a, rx, ry, depth, size, x: cx + Math.cos(ang) * rx, y: cy + Math.sin(ang) * ry };
  });

  ctx.lineWidth = 1;
  for (const body of planet.bodies) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, body.rx, body.ry, 0, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
    ctx.stroke();
  }

  const drawBody = (body) => {
    const img = planetImage(body.a);
    const hovered = planet.hover === body.a.id;
    ctx.save();
    ctx.globalAlpha = 0.5 + body.depth * 0.5;
    ctx.beginPath();
    ctx.arc(body.x, body.y, body.size, 0, Math.PI * 2);
    if (hovered) {
      ctx.shadowColor = `rgb(${r}, ${g}, ${b})`;
      ctx.shadowBlur = 26;
    }
    ctx.fillStyle = "#222";
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.clip();
    if (img.complete && img.naturalWidth) {
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, body.x - body.size, body.y - body.size, body.size * 2, body.size * 2);
    }
    ctx.restore();
    if (hovered) {
      ctx.beginPath();
      ctx.arc(body.x, body.y, body.size + 3, 0, Math.PI * 2);
      ctx.strokeStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  };

  const sorted = [...planet.bodies].sort((p, q) => p.depth - q.depth);
  sorted.filter((x) => x.depth < 0.5).forEach(drawBody);
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 80);
  glow.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.5)`);
  glow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(cx - 80, cy - 80, 160, 160);
  ctx.beginPath();
  ctx.arc(cx, cy, 17, 0, Math.PI * 2);
  ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
  ctx.fill();
  ctx.fillStyle = "rgba(0, 0, 0, 0.78)";
  ctx.font = '600 13px -apple-system, "PingFang SC", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("你", cx, cy + 1);
  sorted.filter((x) => x.depth >= 0.5).forEach(drawBody);
}

/* ---------- fly ---------- */

function flyTarget() {
  const onStage = !state.sheets.length && !state.timeline && state.scene === 0;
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
    pulseRibbon();
  });
}

/* ---------- stage gestures ---------- */

let offX = 0;
const anchorX = (i) => -i * window.innerWidth;

function applyOffset(settle) {
  scenesEl.classList.toggle("is-settling", settle);
  scenesEl.style.transform = `translate3d(${offX}px, 0, 0)`;
}

function goScene(i, user = true) {
  state.scene = clamp(i, 0, SCENES.length - 1);
  offX = anchorX(state.scene);
  applyOffset(true);
  if (user) noteUsed("x");
  renderDots();
}

function dragScene(start, raw) {
  const base = anchorX(start);
  const lo = anchorX(SCENES.length - 1);
  let v = clamp(base + raw, base - window.innerWidth, base + window.innerWidth);
  if (v > 0) v *= 0.28;
  if (v < lo) v = lo + (v - lo) * 0.28;
  offX = v;
  applyOffset(false);
}

function settleScene(start, raw, threshold) {
  const moved = raw / window.innerWidth;
  goScene(moved < -threshold ? start + 1 : moved > threshold ? start - 1 : start);
}

function verticalIntent(dy) {
  if (dy > 0) openTimeline();
  else closeTimeline();
}

const stageBlocked = () => state.sheets.length > 0 || paletteOpen || dragging;

let wheel = null;
let wheelTimer = 0;
stage.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    if (stageBlocked()) return;
    const now = performance.now();
    let dx = e.deltaX;
    let dy = e.deltaY;
    if (e.shiftKey && dx === 0) [dx, dy] = [dy, 0];
    if (e.deltaMode === 1) [dx, dy] = [dx * 18, dy * 18];
    if (!wheel || now - wheel.last > 220) wheel = { axis: null, raw: 0, start: state.scene, last: now, stepAt: 0, notched: false, fired: false };
    wheel.last = now;
    if (!wheel.axis) {
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      wheel.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      const legacy = wheel.axis === "x" ? e.wheelDeltaX : e.wheelDeltaY;
      wheel.notched = e.deltaMode === 1 || (legacy !== 0 && Math.abs(legacy) % 120 === 0);
    }
    if (wheel.axis === "y") {
      wheel.raw += dy;
      if (!wheel.fired && (wheel.notched || Math.abs(wheel.raw) > 60)) {
        wheel.fired = true;
        verticalIntent(wheel.raw);
      }
      return;
    }
    if (state.timeline) return;
    if (wheel.notched) {
      if (now - wheel.stepAt > 300) {
        wheel.stepAt = now;
        goScene(state.scene + Math.sign(dx));
      }
      return;
    }
    wheel.raw -= dx;
    dragScene(wheel.start, wheel.raw);
    clearTimeout(wheelTimer);
    const g = wheel;
    wheelTimer = setTimeout(() => {
      settleScene(g.start, g.raw, 0.16);
      wheel = null;
    }, 120);
  },
  { passive: false },
);

let swipe = null;
stage.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || stageBlocked() || e.target.closest("button, a, .scene-dots")) return;
  swipe = { x: e.clientX, y: e.clientY, id: e.pointerId, axis: null, raw: 0, start: state.scene };
});
stage.addEventListener("pointermove", (e) => {
  if (!swipe || e.pointerId !== swipe.id) return;
  const dx = e.clientX - swipe.x;
  const dy = e.clientY - swipe.y;
  if (!swipe.axis) {
    if (Math.hypot(dx, dy) < 8) return;
    swipe.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    stage.setPointerCapture(e.pointerId);
  }
  swipe.raw = swipe.axis === "x" ? dx : dy;
  if (swipe.axis === "x" && !state.timeline) dragScene(swipe.start, swipe.raw);
});
const endSwipe = () => {
  if (!swipe) return;
  if (swipe.axis) {
    dragEndedAt = performance.now();
    if (swipe.axis === "x" && !state.timeline) settleScene(swipe.start, swipe.raw, 0.12);
    if (swipe.axis === "y" && Math.abs(swipe.raw) > 50) verticalIntent(-swipe.raw);
  }
  swipe = null;
};
stage.addEventListener("pointerup", endSwipe);
stage.addEventListener("pointercancel", endSwipe);

/* ---------- immersion ---------- */

let lastInput = performance.now();
let lastPointer = { x: -1, y: -1 };

function setImmersed(on) {
  if (state.immersed === on) return;
  state.immersed = on;
  document.body.classList.toggle("is-immersed", on);
}

function enterImmersion() {
  closeAll();
  closeTimeline();
  setImmersed(true);
}

function wake(e) {
  if (e.type === "keydown" && e.key.toLowerCase() === "f") return;
  if (e.type === "pointermove") {
    if (Math.hypot(e.clientX - lastPointer.x, e.clientY - lastPointer.y) < 3) return;
    lastPointer = { x: e.clientX, y: e.clientY };
  }
  lastInput = performance.now();
  setImmersed(false);
}
for (const type of ["pointermove", "pointerdown", "keydown", "wheel"]) window.addEventListener(type, wake, { capture: true, passive: true });

/* ---------- palette ---------- */

const pal = { items: [], sel: 0 };

function commands() {
  const s = current();
  const upcoming = songs.get(state.queue[state.idx + 1]);
  const view = (scene) => () => {
    closeAll();
    closeTimeline();
    goScene(scene);
  };
  return [
    { label: state.playing ? "暂停" : "播放", sub: s.title, keys: "play pause 播放 暂停", hint: "空格", run: togglePlay },
    { label: "下一首", sub: upcoming ? upcoming.title : "队列放完了，会自动接力", keys: "next skip 下一首 切歌", hint: "⌘→", run: next },
    ...Object.entries(STEERS).map(([k, st]) => ({
      label: `接下来${st.label}`,
      sub: "这首照常放完，重新安排接下来的歌",
      keys: `${st.keys} 转向 一点`,
      hint: "转向",
      icon: "steer",
      run: () => steerTo(k),
    })),
    { label: "展开时间带", sub: "听过的、此刻、接下来、接力", keys: "timeline queue history 时间带 队列 接下来 历史 听过", hint: "↑", run: openTimeline },
    { label: "沉浸", sub: "只留下音乐，动一下鼠标就回来", keys: "immersive focus 沉浸 全屏 专注", hint: "F", run: enterImmersion },
    { label: "上一首", keys: "prev previous 上一首", hint: "⌘←", run: prev },
    { label: state.liked.has(s.id) ? "取消喜欢这首歌" : "喜欢这首歌", sub: s.title, keys: "like love heart 喜欢 红心", hint: "L", run: () => toggleLike(s.id) },
    { label: "看歌词", keys: "lyrics 歌词", run: view(1) },
    { label: "看封面", keys: "cover 封面", run: view(0) },
    { label: "看声场", keys: "visualizer field wave 声场 可视化", run: view(2) },
    { label: "调频", sub: "在气质地图上找歌", keys: "discover tune tuner mood map 发现 调频 心情 地图", run: () => openRoot("discover", false) },
    { label: "打开曲库", keys: "library 曲库 收藏", run: () => openRoot("library", false) },
    { label: "我的星球", keys: "me planet stats 我 星球 星图 统计", run: () => openRoot("me", false) },
    { label: "颜色跟随歌曲", keys: "color theme 颜色 主题 跟随", run: () => setColorMode("song") },
    { label: "颜色固定为霓虹绿", keys: "color theme 颜色 主题 固定 霓虹", run: () => setColorMode("fixed") },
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
  setImmersed(false);
  const el = $("palette");
  el.hidden = false;
  el.innerHTML = `
    <div class="pal-scrim" data-pal="close"></div>
    <div class="pal-panel" role="dialog" aria-label="搜索或执行">
      <div class="pal-input">${ICON.search(20)}<input id="palInput" placeholder="搜歌、艺人、专辑、歌单，或者说“安静一点”“下一首”" autocomplete="off" spellcheck="false" /><kbd>esc</kbd></div>
      <div class="pal-list" id="palList"></div>
      <div class="pal-foot mono"><span><kbd>↑↓</kbd> 选择</span><span><kbd>↵</kbd> 播放 / 打开 / 执行</span><span><kbd>⌘↵</kbd> 排到下一首 / 直接播放整张</span><span><kbd>esc</kbd> 关闭</span></div>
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
  const all = commands();
  let groups;
  if (!query) {
    const recent = [...new Set(state.history.map((h) => h.id).reverse())].slice(0, 3).map((id) => songItem(songs.get(id)));
    const pick = (label) => all.find((c) => c.label === label || c.label.endsWith(label));
    groups = [
      ["最近听过", recent],
      ["试试", [all[0], all[1], pick("更安静"), pick("更热烈"), pick("展开时间带"), pick("沉浸")]],
    ];
  } else {
    const cmds = all.filter((c) => hit(c.label, c.keys));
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
    if (cmds.some((c) => c.label.toLowerCase().includes(query) || c.keys.split(" ").some((k) => query.includes(k)))) groups.unshift(groups.pop());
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
                const art = it.img
                  ? `<img class="${it.round ? "round" : ""}" src="${it.img}" alt="" />`
                  : `<span class="glyph">${(ICON[it.icon] ?? ICON.spark)()}</span>`;
                return `<div class="pal-item ${i === 0 ? "is-sel" : ""}" data-pi="${i}">${art}<div><b>${esc(it.label)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ""}</div><span class="act">${it.hint ?? ""}</span></div>`;
              })
              .join(""),
        )
        .join("")
    : `<div class="pal-empty">没找到「${esc(q)}」。试试歌名、艺人，或者“安静一点”“歌词”。</div>`;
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
let toastUndo = null;
function toast(msg, undo = null) {
  const t = $("toast");
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-act="undo">撤销</button>' : ""}`;
  toastUndo = undo;
  t.classList.toggle("has-action", Boolean(undo));
  t.classList.add("is-on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("is-on"), undo ? 6500 : 2200);
}

$("toast").addEventListener("pointerenter", () => clearTimeout(toastTimer));
$("toast").addEventListener("pointerleave", () => {
  toastTimer = setTimeout(() => $("toast").classList.remove("is-on"), 1500);
});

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
    case "play-song":
      return playNow(d.id);
    case "like":
      return toggleLike(d.id);
    case "next-up":
      return playNext(d.id);
    case "remove":
      return removeAt(+d.i);
    case "jump":
      return setTrack(+d.i);
    case "replay":
      return playNow(d.id);
    case "adopt":
      return adopt(d.id);
    case "steer":
      return toggleSteer(d.steer);
    case "timeline":
      return openTimeline();
    case "timeline-close":
      return closeTimeline();
    case "spine":
      return popTo(state.sheets.findIndex((s) => s.el.contains(el)));
    case "back":
      return popSheet();
    case "close":
      return closeAll();
    case "scene":
      return goScene(+d.i);
    case "toggle":
      return togglePlay();
    case "next":
      return next();
    case "prev":
      return prev();
    case "home":
      closeAll();
      closeTimeline();
      return goScene(0);
    case "seek-bar": {
      const r = el.getBoundingClientRect();
      state.pos = clamp((e.clientX - r.left) / r.width, 0, 1) * durationOf(current());
      return;
    }
    case "seek-line":
      state.pos = lyr.lines[+d.i].t + 0.01;
      if (!state.playing) togglePlay();
      return;
    case "tune-to": {
      const s = songs.get(d.id);
      Object.assign(tune, { e: s.energy, t: s.texture });
      return updateTuner();
    }
    case "tune-play":
      return tunePlay();
    case "color":
      return setColorMode(d.mode);
    case "pulse":
      state.pulse = d.on === "1";
      return markSeg("pulse", (b) => (b.dataset.on === "1") === state.pulse);
    case "hints":
      return setHints(d.on === "1");
    case "undo": {
      const undo = toastUndo;
      toastUndo = null;
      $("toast").classList.remove("is-on");
      return undo?.();
    }
  }
}

document.addEventListener("click", (e) => {
  if (performance.now() - dragEndedAt < 80) return;
  if (e.target.closest("#palette")) return;
  if (state.timeline && e.target.closest("#stage")) return closeTimeline();
  if (state.sheets.length && e.target.closest("#stage")) return closeAll();
  const el = e.target.closest("[data-act]");
  if (el) act(el, e);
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
  if (mod && e.key === "ArrowRight") {
    e.preventDefault();
    return next();
  }
  if (mod && e.key === "ArrowLeft") {
    e.preventDefault();
    return prev();
  }
  if (mod) return;
  if (e.key.toLowerCase() === "l") return toggleLike(current().id);
  if (e.key.toLowerCase() === "f") return enterImmersion();
  if (state.timeline) return timelineKey(e);
  if (state.sheets.length) {
    if (e.key === "Escape") return popSheet();
    if (tunerOnTop()) tunerKey(e);
    return;
  }
  const moves = {
    ArrowLeft: () => goScene(state.scene - 1),
    ArrowRight: () => goScene(state.scene + 1),
    ArrowUp: openTimeline,
  };
  if (moves[e.key]) {
    e.preventDefault();
    moves[e.key]();
  }
});

window.addEventListener("resize", () => {
  offX = anchorX(state.scene);
  applyOffset(false);
  positionLyrics();
  updateTuner();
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
  const s = current();
  const tempo = bpmOf(s) / 100;
  const target = state.playing ? 0.4 + s.energy * 0.6 * Math.abs(Math.sin(t * 1.7 * tempo) * Math.sin(t * 0.63 + 1)) + 0.2 : 0.06;
  energy += (target - energy) * Math.min(1, dt * 3);
  const [r, g, b] = stageAccent;
  for (let k = 0; k < 8; k++) {
    const amp = (h * 0.05 + k * h * 0.012) * (0.25 + energy);
    const freq = 1.1 + k * 0.33;
    const phase = t * (0.45 + k * 0.12) * tempo + k * 1.3;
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
  const s = current();
  const d = durationOf(s);
  const ratio = `${clamp(state.pos / d, 0, 1) * 100}%`;
  capEls.bar.style.width = ratio;
  if (state.timeline) {
    const tl = $("tlBar");
    if (tl) tl.style.width = ratio;
  }
  const whole = Math.floor(state.pos);
  if (whole !== capEls.shown) {
    capEls.shown = whole;
    capEls.time.textContent = `${fmt(state.pos)} / ${fmt(d)}`;
    const np = $("npPos");
    if (np) np.textContent = fmt(state.pos);
  }
  updateLyrics();
  drawField(now / 1000, dt);
  const beat = state.pulse && state.playing ? Math.pow(1 - (((state.pos * bpmOf(s)) / 60) % 1), 5) * (0.3 + s.energy * 0.7) : 0;
  ambBeat.style.opacity = (beat * 0.5).toFixed(3);
  const planetCanvas = state.sheets.at(-1)?.el.querySelector("#planet");
  if (planetCanvas) drawPlanet(planetCanvas, now / 1000);
  if (!state.immersed && state.playing && !state.sheets.length && !state.timeline && !paletteOpen && !dragging && now - lastInput > IDLE_MS) setImmersed(true);
  requestAnimationFrame(frame);
}

/* ---------- boot ---------- */

renderNav();
renderDots();
renderHint();
onTrackChanged();
applyOffset(false);
requestAnimationFrame(frame);
