// ポチたま会話 — 画面と、全体の流れ
// 声・文字・写真は、この端末のブラウザの中だけに残る。外とつながるのは、利用者が「送る」を押したときと、
// SNS の人の公開の投稿を読むとき（sns.js に書いた公式の API だけ）。会話の内容は送らない。
import { COLORS, AVOID } from "./data.js?v=16";
import { T, english, setUi, tx } from "./i18n.js?v=16";
import { SERVICES, goodUser, readAccount, readNewest, readSns } from "./sns.js?v=16";
import { BLOCK, Guests, Loudness, Segmenter, callName, closeness, defaultTitle, ease, glue, isCalled, isChat, isJa, isQuestion, isReply, isSmallFix, makeTitle, phrases, pickEmoji, plainPosts, postMark, rapWords, readXArchive, readXText, rms, showFix, spoken, to16k } from "./lib.js?v=16";

const VERSION = 16;
const ENROLL_SEC = 6, ENROLL_LIMIT = 40, JOIN_PAUSE = 1.2, JOIN_EVERY = 20, JOINS_IN_A_ROW = 3, RAP_VERSION = 3;
const MINE = 0, BLUE = 1, WHITE = 6;
const VOICES = { get f() { return T`女性`; }, get f2() { return T`女性・低め`; }, get m() { return T`男性`; }, get m2() { return T`男性・高め`; } };
/** 動物: 名前、絵文字、鳴き声の文字、鳴きたくなる話 */
const kind = (name, mark, cry, near) => Object.defineProperties(["", mark, "", near], { 0: { get: name }, 2: { get: cry } });
const PETS = {
  dog: kind(() => T`犬`, "🐶", () => T`ワン！`, /犬|いぬ|わんちゃん|ワンちゃん|ワンコ|わんこ|散歩|さんぽ|おやつ|ごはん|ご飯|\b(dogs?|puppy|walk|treats?|dinner)\b/i),
  cat: kind(() => T`猫`, "🐱", () => T`ニャー`, /猫|ねこ|ネコ|にゃん|ニャン|おやつ|ごはん|ご飯|お魚|かつお|\b(cats?|kitty|kitten|fish|tuna|dinner)\b/i),
  bird: kind(() => T`鳥`, "🐦", () => T`チュンチュン`, /鳥|小鳥|インコ|空|朝|\b(birds?|parrot|morning)\b/i), other: kind(() => T`ほかの動物`, "🐾", () => "♪", /動物|おやつ|ごはん|ご飯|\b(animals?|treats?)\b/i),
};
const cryShown = (text, pet) => (english() && isJa(text) ? (tx(text) !== text ? tx(text) : PETS[pet]?.[2] ?? text) : text);
const SIZES = { get base() { return T`標準`; }, get small() { return T`くわしい`; } };
const PHONE = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 900;
const now = () => performance.now() / 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (id) => document.getElementById(id);

/** 画面の部品を作る。el("button.b.plain", { onclick }, "文字") */
function el(kind, props = {}, ...kids) {
  const [tag, ...cls] = kind.split("."), e = document.createElement(tag);
  if (cls.length) e.className = cls.join(" ");
  if (tag === "button") e.type = "button";
  for (const [k, v] of Object.entries(props)) if (k === "style") e.style.cssText = v; else if (k in e) e[k] = v; else e.setAttribute(k, v);
  e.append(...kids.flat().filter((k) => k != null && k !== false && k !== ""));
  return e;
}
function svg(body, box = 24, attrs = "") {
  const t = document.createElement("template");
  t.innerHTML = `<svg viewBox="0 0 ${box} ${box}" aria-hidden="true" ${attrs}>${body}</svg>`;
  return t.content.firstChild;
}

// ───────────── 絵（アイコン） ─────────────
const TONE = { mic: ["#ff6b5e", "#e5392f"], stop: ["#ff6b5e", "#e5392f"], gear: ["#8b96a8", "#5f6b7e"], camera: ["#5fd183", "#22a353"], list: ["#74d3f8", "#2aa6e0"], star: ["#ffcf4a", "#f0a010"], share: ["#8b96a8", "#5f6b7e"], home: ["#8b7bf5", "#6148df"],
  post: ["#4a5160", "#14181f"], chat: ["#4fd07a", "#1fa850"], copy: ["#6ea8ff", "#2f66dd"], save: ["#ffb84d", "#ef8a17"], photo: ["#4fd07a", "#1fa850"] };
const DRAW = {
  mic: '<rect x="39" y="19" width="22" height="39" rx="11"/><path d="M32.7 46a17.3 17.3 0 0 0 34.6 0M50 64v13M39 78h22" fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round"/>',
  stop: '<rect x="31" y="31" width="38" height="38" rx="8"/>',
  list: [30, 50, 70].map((y) => `<circle cx="27" cy="${y}" r="5.5"/><rect x="39" y="${y - 4.5}" width="39" height="9" rx="4.5"/>`).join(""),
star: '<path d="M50 19l9.600 20 21.900 2.900-16 15.200 4 21.800L50 68.400 30.500 78.900l4-21.800-16-15.200L40.400 39z" stroke="#fff" stroke-width="4" stroke-linejoin="round"/>',
  share: '<g fill="none" stroke="#fff" stroke-width="6.500" stroke-linecap="round" stroke-linejoin="round"><path d="M50 60V22M37 34l13-13 13 13"/><path d="M36 46h-6a4 4 0 0 0-4 4v24a4 4 0 0 0 4 4h40a4 4 0 0 0 4-4V50a4 4 0 0 0-4-4h-6"/></g>',
  home: '<path d="M50 20 19 47h9v29a4 4 0 0 0 4 4h36a4 4 0 0 0 4-4V47h9z"/><path d="M50 46v20M40 56h20" stroke="#6b52e4" stroke-width="6" stroke-linecap="round"/>',
  camera: '<path fill-rule="evenodd" d="M40 26h20l5 8h6a9 9 0 0 1 9 9v23a9 9 0 0 1-9 9H29a9 9 0 0 1-9-9V43a9 9 0 0 1 9-9h6zM50 40.500a14 14 0 1 0 0 28 14 14 0 0 0 0-28z"/><circle cx="50" cy="54.500" r="8.500"/>',
  gear: `<path fill-rule="evenodd" d="${Array.from({ length: 8 }, (_, k) => { const a = (Math.PI * k) / 4, c = Math.cos(a), s = Math.sin(a), p = (r, t) => `${(50 + c * r - s * t).toFixed(1)} ${(50 + s * r + c * t).toFixed(1)}`; return `M${p(18, -8)}L${p(31, -5)}L${p(31, 5)}L${p(18, 8)}z`; }).join("")}"/><path fill-rule="evenodd" d="M50 27a23 23 0 1 0 0 46 23 23 0 0 0 0-46zm0 13.500a9.500 9.500 0 1 1 0 19 9.500 9.500 0 0 1 0-19z"/>`,
  post: '<path d="M18 50 82 20 47 57z"/><path d="M82 20 62 80 47 60z"/>',
  chat: '<path fill-rule="evenodd" d="M38 24h24a20 20 0 0 1 20 20v4a20 20 0 0 1-20 20H50L32 82V67a20 20 0 0 1-14-19v-4a20 20 0 0 1 20-20zM36 41.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9zm14 0a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9zm14 0a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9z"/>',
  copy: '<path d="M31 20h24a7 7 0 0 1 7 7v3H44a12 12 0 0 0-12 12v22h-1a7 7 0 0 1-7-7V27a7 7 0 0 1 7-7z"/><rect x="38" y="36" width="38" height="44" rx="7"/>',
  save: '<path d="M50 22v32M36 42l14 14 14-14M26 60v10a6 6 0 0 0 6 6h36a6 6 0 0 0 6-6V60" fill="none" stroke="#fff" stroke-width="6.500" stroke-linecap="round" stroke-linejoin="round"/>',
  photo: '<path fill-rule="evenodd" d="M27 24h46a9 9 0 0 1 9 9v34a9 9 0 0 1-9 9H27a9 9 0 0 1-9-9V33a9 9 0 0 1 9-9zm9 10.500a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM25 69h50V57l-9-10-10 13-11-10z"/>',
};
const LINES = { back: "M15 5l-7 7 7 7", share: "M12 15V3.500M8 7l4-4 4 4M8 10H6a1.500 1.500 0 0 0-1.500 1.500v7.500A1.500 1.500 0 0 0 6 20.500h12a1.500 1.500 0 0 0 1.500-1.500v-7.500A1.500 1.500 0 0 0 18 10h-2", trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" };
const iconSvg = (k) => svg(`<defs><linearGradient id="g-${k}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${TONE[k][0]}"/><stop offset="1" stop-color="${TONE[k][1]}"/></linearGradient></defs><rect width="100" height="100" fill="url(#g-${k})"/><g fill="#fff">${DRAW[k]}</g>`, 100);
const lineSvg = (k) => svg(`<path d="${LINES[k]}" fill="none" stroke="#161b24" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`);
const HEART = "M12 21S3 14.600 3 8.700A5 5 0 0 1 12 6a5 5 0 0 1 9 2.700C21 14.600 12 21 12 21z";
const heartSvg = () => svg(`<path d="${HEART}" fill="#e8365d"/>`);
const icon = (kind, label, onclick) => el("button.icon", { onclick }, iconSvg(kind), el("span", {}, label));
const btn = (text, onclick, kind = "") => el(`button.b${kind && "." + kind}`, { onclick }, text);
const round = (kind, label, onclick) => el("button.round", { onclick, "aria-label": label }, lineSvg(kind));
function toggle(text, on, change) {
  const e = el("button.switch", { role: "switch", "aria-checked": on, onclick: () => { on = !on; e.setAttribute("aria-checked", on); change?.(on); } }, text);
  return Object.defineProperty(e, "on", { get: () => on });
}

// ───────────── 端末への保存（IndexedDB） ─────────────
const db = await new Promise((ok, ng) => {
  const r = indexedDB.open("oshaberi", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("talks", { keyPath: "id" }); r.result.createObjectStore("kv"); };
  r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error);
}).catch(() => null);
function store(name, mode, work) {
  if (!db) return Promise.resolve(undefined);
  return new Promise((ok, ng) => { const t = db.transaction(name, mode), r = work(t.objectStore(name)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => ng(t.error); });
}
const kvGet = async (k, other) => (await store("kv", "readonly", (s) => s.get(k)).catch(() => undefined)) ?? other;
const kvPut = (k, v) => store("kv", "readwrite", (s) => s.put(v, k)).catch((e) => say(T`保存できませんでした（${e?.message ?? e}）`, [], 30));

const had = await kvGet("config", null);
const config = { ui: had || (navigator.languages ?? [navigator.language]).some((v) => /^ja/i.test(v)) ? "ja" : "en", topicWait: 30, used: [], avoid: AVOID, size: PHONE ? "base" : "small", ...had };
if (config.ui !== "en") config.ui = "ja";
delete config.lang;                                  // 前の版の「翻訳する言葉」
const showUi = () => { setUi(config.ui); document.documentElement.lang = config.ui; document.title = T`ポチたま会話`; };
showUi();
if (!SIZES[config.size]) config.size = "base";
let voices = await kvGet("voices", {});              // 登録した声: 名前 → { vec: 声の特徴, color }。人の音声そのものは残さない。動物は { pet, cries: 鳴き声, join: 会話に入るか } も持つ
let xPeople = await kvGet("x", []);                  // 会話に入る SNS の人: { service, user, name, posts, voice, join: 会話に入るか, loaded: 読み込んだ時刻 }
if (xPeople.some((p) => !p.service || p.join == null)) {      // 前の版の記録に、サービスの名前と、会話に入るかどうかを足す
  for (const p of xPeople) { p.service ??= "x"; p.join ??= !!config.topicOn; }
  kvPut("x", xPeople);
}
delete config.topicOn;
let faces = await kvGet("faces", {});                // 顔アイコン（SNS の人は @ユーザー名）
let talks = ((await store("talks", "readonly", (s) => s.getAll()).catch(() => [])) ?? []).filter((t) => t.messages?.length);
const saveConfig = () => kvPut("config", { ...config });
// はじめから入っている犬と猫。声のファイルはアプリに付いている
const HOUSE = { dog: ["ポチ", 2, [["dog1", "ワン！", 1], ["dog2", "ワン！", 1], ["dog3", "ワンワン！", 0], ["dog4", "ワンワン！", 0]]], cat: ["たま", 4, [["cat1", "ニャー！", 1], ["cat2", "ニャー！", 1], ["cat3", "ニャー！", 1]]] };
if (!config.house) {
  for (const [pet, [name, color]] of Object.entries(HOUSE)) if (!voices[name]) voices[name] = { pet, house: true, join: false, color };
  config.house = 2; saveConfig(); kvPut("voices", voices);
}
const houseCries = { dog: [], cat: [] };
async function loadHouse() {
  for (const [pet, [, , files]] of Object.entries(HOUSE)) for (const [file, text, short] of files) {
    const r = await fetch(`./pets/${file}.wav`).catch(() => null);
    if (r?.ok) houseCries[pet].push({ rate: 32000, pcm: new Int16Array((await r.arrayBuffer()).slice(44)), text, short });
  }
}
loadHouse();
const criesOf = (v) => (v.house ? houseCries[v.pet] : v.cries) ?? [];
const enrolled = () => Object.values(voices).some((v) => !v.house);      // はじめから入っている犬と猫のほかに、登録した声があるか
const joined = () => Object.entries(voices).filter(([, v]) => v.pet && v.join && criesOf(v).length);
const byDate = () => talks.sort((a, b) => b.messages.at(-1).time - a.messages.at(-1).time);
byDate();

// ───────────── 会話 ─────────────
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const newTalk = () => ({ id: newId(), title: "", by: "auto", messages: [], rap: null });
const saidOf = (t) => t.messages.filter((m) => !m.kind);      // その場の人が話した発言（SNS の人の一言や、鳴き声は入れない）
const liveOf = (t) => t.messages.filter((m) => !m.kind || m.kind === "cry");      // その場で聞こえた声（本物の鳴き声も入れる）
const isPet = (m) => m.kind === "cry" || m.kind === "animal";      // cry: その場で鳴いた声、animal: アプリが鳴らした登録の声
const heading = (t) => (t.title && t.title !== "ポチたま会話" ? t.title : defaultTitle());
const two = (n) => String(n).padStart(2, "0");
const day = (ms) => (english() ? new Date(ms).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", weekday: "short" }) : jaDay(new Date(ms)));
const jaDay = (t) => `${t.getFullYear()}年${t.getMonth() + 1}月${t.getDate()}日（${"日月火水木金土"[t.getDay()]}）`;
/** 投稿の日付（日本語で残してある）を、いまの言葉で書く */
const posted = (s = "") => { const m = english() && s.match(/^(\d+)年(\d+)月(\d+)日/); return m ? new Date(m[1], m[2] - 1, m[3]).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : s; };
const clock = (ms, sec = true) => { const t = new Date(ms); return `${two(t.getHours())}:${two(t.getMinutes())}${sec ? ":" + two(t.getSeconds()) : ""}`; };
const whenOf = (t) => { const ms = t.messages[0]?.time ?? Date.now(); return `${day(ms).replace(new RegExp(`^${new Date().getFullYear()}年|, ${new Date().getFullYear()}`), "")} ${clock(ms, false)}`; };
const sounds = new WeakMap(), withSound = [];        // 聞き直し用の音。端末には残さない
const gone = new WeakSet();
const guestBook = new WeakMap();                     // フリーモードで聞いた、登録していない人の声
const guestsOf = (t) => { if (!guestBook.has(t)) guestBook.set(t, new Guests(t.guests ?? [])); return guestBook.get(t); };
const guestColor = (id) => [3, 5, 2, 4, 1][(id.charCodeAt(0) - 65 + (+id.slice(1) || 0)) % 5];
const TALKING = 1.4 * 16000;                         // これより短い発言は、返事かもしれないとみて聞き取る

function saveTalk(t) {
  if (gone.has(t) || !liveOf(t).length) return;
  t.id ||= newId();
  if (t.by === "auto") t.title = saidOf(t).length ? makeTitle(saidOf(t)) : T`${nameShown(liveOf(t)[0])}の声`;
  store("talks", "readwrite", (s) => s.put(JSON.parse(JSON.stringify(t)))).catch((e) => say(T`会話を保存できませんでした（${e?.message ?? e}）`, [], 30));
}

// ───────────── 別に動く2つの部分（文字起こし・声づくり） ─────────────
class Helper {
  constructor(file, onprogress) { this.file = file; this.onprogress = onprogress; this.n = 0; this.wait = new Map(); }
  start() {
    if (this.w) return;
    this.w = new Worker(this.file, { type: "module" });
    this.queue = [];                                 // 読み込みが終わる前に頼むと届かないことがあるので、ためておく
    this.w.onmessage = ({ data }) => {
      if (data.hello) { for (const q of this.queue) this.w.postMessage(...q); this.queue = null; return; }
      if (data.progress != null) this.onprogress?.(data);
      const p = this.wait.get(data.id);
      if (!p) return;
      this.wait.delete(data.id);
      if (data.error) p[1](Object.assign(new Error(tx(data.error)), { raw: data.error })); else p[0](data.value);
    };
    this.w.onerror = (e) => { const err = new Error(e.message || T`読み込めませんでした。通信を確かめてください`); for (const p of this.wait.values()) p[1](err); this.stop(); };
  }
  ask(job, data = {}, move = []) { this.start(); return new Promise((ok, ng) => { this.wait.set(++this.n, [ok, ng]); const q = [{ id: this.n, job, ...data }, move]; if (this.queue) this.queue.push(q); else this.w.postMessage(...q); }); }
  stop() { this.w?.terminate(); this.w = null; for (const p of this.wait.values()) p[1](new Error(T`止めました`)); this.wait.clear(); }
}
const engine = new Helper("./engine.js?v=16", (p) => { S.progress = p.progress; if (p.net) S.fetching = true; refresh(); prepareBar(); });
let loadNews = "";                                   // 声の部品を受け取っている間のお知らせ。済んだら消す
const voicer = new Helper("./voice.js?v=16", (p) => { if (p.progress < 1) say(loadNews = T`声の部品を受け取っています… ${Math.round(p.progress * 100)}%（はじめの1回だけ）`, [], 60); else if (S.news[0] === loadNews) quiet(); });

/** いまの状態 */
const S = { mode: "check", progress: 0, fetching: false, recording: null, mic: null, pending: 0, levels: [0, 0, 0, 0, 0], silentSince: null, hearing: false,
  lastTalk: 0, lastVoice: 0, lastJoin: 0, unanswered: [], joinsInARow: 0, lastCry: 0, lastSmall: 0, nextCry: 0, cried: [], small: "", petHeard: [], chorus: false, choosing: false, prepared: null, composing: false, rapping: null, news: ["", [], 0], untitled: null };
let page = { kind: "home" };

const sizeText = (n) => T`約${Math.round(n / 1e6)}MB`;
async function check() {
  if (localStorage.getItem("heavy") && config.size === "small") {      // 前に「くわしい」を開いている途中で、ページごと止まってしまった
    localStorage.removeItem("heavy"); config.size = "base"; saveConfig();
    say(T`この端末には「くわしい」が重いようなので、「標準」に戻しました。`, [], 20);
  }
  try {
    if (await engine.ask("kept", { size: config.size })) await prepare();
    else { S.mode = "need"; S.bytes = await engine.ask("size", { size: config.size }); }
  } catch (e) { S.mode = "failed"; S.error = e.message; }
  draw();
}
async function prepare() {
  S.mode = "loading"; S.progress = 0; S.fetching = false;
  draw();
  if (config.size === "small") localStorage.setItem("heavy", "1");
  const threads = self.crossOriginIsolated ? Math.max(1, Math.min(4, navigator.hardwareConcurrency || 2)) : 1;
  try {
    try { await engine.ask("load", { size: config.size, threads }); }
    catch (e) {                                      // 同時に動かせる数が足りない端末では、1つずつ動かす
      if (threads === 1 || /受け取れません|壊れて|大きさが合いません|fetch/i.test(e.raw ?? e.message)) throw e;
      engine.stop();
      await engine.ask("load", { size: config.size, threads: 1 });
    }
    localStorage.removeItem("heavy");
    S.mode = "ready";
    if (petKinds().length) engine.ask("tagger").catch(() => {});
    if (S.fetching) navigator.storage?.persist?.().catch(() => {});
  } catch (e) {
    engine.stop(); localStorage.removeItem("heavy");
    S.mode = "failed"; S.error = e.message;
  }
  draw();
}

// ───────────── 下のお知らせとアイコン ─────────────
/** お知らせを、アイコンの上にしばらく出す。actions は [文字, 押したときの動作] の一覧 */
function say(text, actions = [], seconds = 12) { S.news = [text, actions, now() + seconds]; refresh(); }
const quiet = () => { S.news = ["", [], 0]; refresh(); };

function status() {
  if (now() < S.news[2]) return S.news;
  if (S.recording) {
    if (S.silentSince && now() - S.silentSince > 3) return [T`マイクの音がまったく入っていません。マイクの使用許可と、ミュートを確かめてください。`, []];
    return [(S.recording.free ? T`録音中（フリー）` : T`録音中（★お気に入り）`) + (S.pending ? T`　文字にしています（残り ${S.pending}）` : ""), []];
  }
  if (S.mode === "loading") return [T`準備しています… ${Math.round(S.progress * 100)}%`, []];
  if (S.pending) return [T`文字にしています（残り ${S.pending}）`, []];
  if (canRap()) return ["", [[T`ラップ解説`, startRap]]];
  if (S.mode === "ready") return [T`「録音」を押すと、会話の記録が始まります。`, []];
  return ["", []];
}

const dock = {};
function buildDock() {
  dock.bars = el("span.bars", {}, ...Array.from({ length: 5 }, () => el("i")));
  dock.text = el("span", { "aria-live": "polite" });
  dock.acts = el("span.row");
  dock.rec = icon("mic", T`録音`, () => (S.recording ? stopRecording() : startRecording()));
  dock.stop = icon("stop", T`停止`, stopRecording);
  dock.list = icon("list", T`一覧`, () => go({ kind: "home" }));
  dock.fav = icon("star", T`お気に入り`, () => go({ kind: "fav" }));
  dock.shot = icon("camera", T`スクショ`, () => screenshot(false));
  dock.set = icon("gear", T`設定`, () => go({ kind: "settings" }));
  dock.pets = el("div.pets", { role: "group", "aria-label": T`会話に入る動物や人` });
  $("dock").replaceChildren(dock.pets, el("div.say", {}, dock.bars, dock.text, dock.acts), el("div.icons", {}, dock.rec, dock.stop, dock.list, dock.fav, dock.shot, dock.set));
}
/** 会話の画面に並ぶ、犬や猫と、SNS の人のボタン。押すと会話に入り、もう一度押すと抜ける */
function drawPets() {
  dock.pets.hidden = page.kind !== "talk";
  if (dock.pets.hidden) return;
  const list = Object.entries(voices).filter(([, v]) => v.pet).sort(([, a], [, b]) => (b.house ? 1 : 0) - (a.house ? 1 : 0));
  const t = page.talk;
  dock.pets.replaceChildren(el("button.petb.freeb", { "aria-pressed": !!t.free, onclick: () => toggleFree(t) }, T`🎙 フリー${t.free ? T`中` : ""}`), ...list.map(([name, v]) => el("button.petb", { "aria-pressed": !!v.join, "data-pet": name, onclick: () => togglePet(name) }, `${PETS[v.pet][1]} ${petShown(name, v.house)}${v.join ? " ✓" : ""}`)),
    ...xPeople.filter((p) => p.posts.length).map((p) => el("button.petb.snsb", { "aria-pressed": !!p.join, onclick: () => toggleSns(p) }, face(p.name, `@${p.user}`, WHITE), `${nameOf(p)}${p.join ? " ✓" : ""}`)));
}
/** フリーモード（登録に関係なく、聞こえた会話を全部残す）と、★お気に入りだけを残すモードを切り替える */
function toggleFree(t) {
  t.free = !t.free; config.free = t.free; saveConfig(); saveTalk(t); drawPets();
  if (t.free) { engine.ask("tagger").catch(() => {}); say(T`フリーモードにしました。聞こえた会話を、全部文字にします。`, [], 6); }
  else say(enrolled() ? T`★お気に入りの声だけを、文字にします。` : T`★お気に入りの声だけを残すモードです。まだ登録がありません。発言を長押しすると登録できます。`, [], 8);
}
function togglePet(name) {
  const v = voices[name];
  v.join = !v.join; saveVoices(); drawPets();
  if (!v.join) { S.petHeard = []; say(T`${petShown(name, v.house)}が会話から抜けました。`, [], 5); return; }
  say(T`${petShown(name, v.house)}が入りました。返事や質問に、声で答えます。`, [], 8);
  if (!S.hearing) petCry([name, v], true);
}
let shownActs = null;
function refresh() {
  if (!dock.text) return;
  const [text, acts] = status(), rec = !!S.recording;
  if (dock.text.textContent !== text) dock.text.textContent = text;
  if (acts !== shownActs && !(acts.length === shownActs?.length && acts.every((a, i) => a[0] === shownActs[i][0] && a[1] === shownActs[i][1]))) {
    dock.acts.replaceChildren(...acts.map(([t, f]) => btn(t, f, f === startRap ? "s" : "plain.s")));
  }
  shownActs = acts;
  dock.bars.hidden = !rec;
  if (rec) [...dock.bars.children].forEach((b, i) => { b.style.height = `${Math.min(24, 4 + 130 * S.levels[i])}px`; });
  dock.rec.hidden = rec; dock.stop.hidden = !rec;
  dock.rec.disabled = S.mode === "loading" || S.mode === "check";
  dock.list.disabled = page.kind === "home";
  dock.set.disabled = page.kind === "settings" || rec;
  dock.shot.disabled = page.kind !== "talk" || !page.talk.messages.length;
  dock.fav.disabled = page.kind === "fav";
}

// ───────────── 下から出る札 ─────────────
function sheet(...kids) { const s = $("sheet"); s.replaceChildren(...kids.flat().filter(Boolean)); s.hidden = false; $("dock").hidden = true; s.scrollTop = 0; stick(); return s; }
function closeSheet() { const s = $("sheet"); if (s.hidden) return; s.hidden = true; s.replaceChildren(); $("dock").hidden = false; onSheetClose?.(); onSheetClose = null; refresh(); stick(); }
let onSheetClose = null;
const tell = (title, text, buttons = [["OK", "", null]]) => sheet(el("h2", {}, title), el("p.small", { style: "margin-top:6px; white-space:pre-wrap" }, text),
  el("div.row.end", {}, buttons.map(([t, kind, f]) => btn(t, () => { closeSheet(); f?.(); }, kind))));
function askText(title, text, done, long = true) {
  const box = long ? el("textarea", { value: text, "aria-label": title }) : el("input", { type: "text", value: text, "aria-label": title });
  const ok = () => { const v = box.value.trim(); closeSheet(); if (v && v !== text) done(v); };
  if (!long) box.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) ok(); };
  sheet(el("h2", {}, title), el("div.gap"), box, el("div.row.end", {}, btn(T`やめる`, closeSheet, "plain"), btn(T`決定`, ok)));
  box.focus();
}

// ───────────── 画面の切り替え ─────────────
function go(to, push = true) {
  if (S.rapping) stopRap();
  closeSheet();
  if (to.kind === "talk" && push && joinedSns().length) openAudio().catch(() => {});      // 新しい投稿を声に出せるように、押した直後に許可をもらう
  page = to;
  if (push) history.pushState({ kind: to.kind, id: to.talk?.id }, "");
  draw();
}
addEventListener("popstate", (e) => {
  const s = e.state ?? { kind: "home" }, talk = s.kind === "talk" && (talks.find((t) => t.id === s.id) ?? S.recording);
  go(talk ? { kind: "talk", talk } : { kind: ["settings", "fav"].includes(s.kind) ? s.kind : "home" }, false);
});
function draw() {
  ({ home: drawHome, talk: drawTalk, settings: drawSettings, fav: drawFav })[page.kind]();
  drawPets();
  refresh();
}
const color = (n) => COLORS[n] ?? COLORS[BLUE];
function face(name, key, n, pet = key === name ? voices[name]?.pet : "", guest = "") {
  if (guest && !pet) return el("span.face.guest", { style: `color:${color(n)[1]}` }, el("span", {}, guest));
  const e = el("span.face", { style: faces[key] ? `background-image:url(${faces[key]})` : `background-color:${color(n)[1]}` });
  if (!faces[key]) e.append(el("span", pet ? { style: "font-size:.56em" } : {}, pet ? PETS[pet][1] : [...callName(name)][0]?.toUpperCase() ?? "?"));
  return e;
}

function drawHome() {
  $("head").replaceChildren(el("img", { src: "icon-192.png", alt: "" }), el("div.names", {}, el("h1", {}, T`ポチたま会話`)), shareButton());
  const box = [];
  if (S.mode === "need" || S.mode === "loading" || S.mode === "failed") box.push(prepareBox());
  if (S.recording && !talks.includes(S.recording)) box.push(talkCard(S.recording));
  byDate();
  for (const t of talks.slice(0, page.count ?? 60)) box.push(talkCard(t));
  if (talks.length > (page.count ?? 60)) box.push(el("div.row.mid", {}, btn(T`もっと見る（残り ${talks.length - (page.count ?? 60)}）`, () => { page.count = (page.count ?? 60) + 60; drawHome(); }, "plain")));
  if (!talks.length && !S.recording) box.push(el("div.empty", {}, el("p", {}, T`まだ記録はありません。`), el("p", {}, T`話した会話が、題名と日時つきで`, el("br"), T`ここに並びます。`)));
  $("main").replaceChildren(...box);
}
function prepareBox() {
  if (S.mode === "loading") return el("div.box", {}, el("h2", {}, T`準備しています`), el("div.bar", {}, el("i", { id: "bar", style: `width:${S.progress * 100}%` })), el("p.small", {}, S.fetching ? T`声を聞き取る部品を受け取っています。次からは、すぐに始まります。` : T`声を聞き取る部品を開いています。`));
  const failed = S.mode === "failed";
  return el("div.box", {}, el("h2", {}, failed ? T`準備できませんでした` : T`はじめの準備`),
    el("p.small", { style: "margin:6px 0 14px" }, failed ? `${S.error}` : T`声を文字にする部品（${sizeText(S.bytes)}）を、この端末に入れます。はじめの1回だけです。Wi-Fi につないでから始めてください。`),
    el("div.row", {}, btn(failed ? T`もう一度` : T`準備する`, prepare), failed && config.size === "small" && btn(T`「標準」で試す`, () => setSize("base"), "plain")));
}
function prepareBar() { const b = $("bar"); if (b) b.style.width = `${S.progress * 100}%`; else if (S.mode === "loading" && page.kind === "home") drawHome(); }
function talkCard(t) {
  const likes = t.messages.filter((m) => m.liked).length, who = [...new Map(t.messages.filter((m) => m.kind !== "topic").map((m) => [m.name, m])).values()].slice(0, 4);
  return el("button.talk", { onclick: () => go({ kind: "talk", talk: t }) },
    el("div", {}, el("h2", {}, heading(t)), el("span.small", {}, t === S.recording ? T`録音中　` : "", T`${whenOf(t)}　${t.messages.length}件${t.free ? T`　🎙フリー` : ""}`), likes ? el("span.hearts", {}, `♥ ${likes}`) : null),
    el("div.faces", {}, who.map((m) => face(m.name, m.name, m.color, m.pet, m.guest))));
}

// ───────────── 会話の画面 ─────────────
const rows = new Map();                              // 発言 → 画面の部品
let atEnd = true;
const stick = () => { const m = $("main"); if (atEnd && page.kind === "talk" && !S.rapping) m.scrollTop = m.scrollHeight; };
$("main").addEventListener("scroll", () => { const m = $("main"); atEnd = m.scrollHeight - m.scrollTop - m.clientHeight < 60; }, { passive: true });
new ResizeObserver(stick).observe($("main"));

function drawTalk() {
  const t = page.talk;
  $("head").replaceChildren(round("back", T`戻る`, () => go({ kind: "home" })),
    el("button.names", { onclick: () => askText(T`題名を変える`, heading(t), (v) => { t.title = v; t.by = "me"; saveTalk(t); drawHead(t); }, false) }, el("h1", {}, heading(t)), el("span.small", {}, whenOf(t))),
    t.messages.length ? round("trash", T`この会話を削除`, () => removeTalk(t)) : "", shareButton());
  rows.clear();
  const list = [];
  let d = "";
  for (const m of t.messages) { const now = day(m.time); if (now !== d) list.push(el("div.day", {}, (d = now))); list.push(row(t, m)); }
  $("main").replaceChildren(...(list.length ? list : [el("div.empty", {}, el("p", {}, T`話した言葉が、ここに並びます`), el("p.small", {}, T`1回タッチで間違い直し、2回でいいね`, el("br"), T`長押しで、その声を★お気に入りに登録`))]));
  atEnd = true; stick();
}
const drawHead = (t) => { if (page.kind === "talk" && page.talk === t) $("head").querySelector("h1").textContent = heading(t); else if (page.kind === "home") drawHome(); };
function removeTalk(t) {
  if (t === S.recording) { say(T`録音を止めてから削除してください。`); return; }
  tell(T`この会話を削除しますか？`, T`「${heading(t)}」を消します。元には戻せません。`, [[T`やめる`, "plain", null], [T`削除`, "danger", async () => {
    gone.add(t); talks = talks.filter((o) => o !== t);
    if (t.id) await store("talks", "readwrite", (s) => s.delete(t.id)).catch(() => {});
    go({ kind: "home" }); say(T`削除しました。`);
  }]]);
}

const footOf = (m) => (m.kind === "topic" ? (m.fresh ? T`${(SERVICES[m.service] ?? SERVICES.x).name} の新しい投稿` : T`${(SERVICES[m.service] ?? SERVICES.x).name} の投稿から　${posted(m.posted)}`) : m.kind === "animal" ? (m.house ? T`アプリの声` : T`登録した声`) : "");
const petShown = (name, house) => (house && english() ? { ポチ: "Pochi", たま: "Tama" }[name] ?? name : name);
const nameShown = (m) => (m.guest ? (m.pet ? PETS[m.pet][0] : T`${m.guest}さん`) : petShown(m.name, m.house));
const faceKey = (m) => (m.kind === "topic" ? `@${m.user}` : m.name);
/** ★はお気に入り（登録した声）、付いていないのはフリーモードで聞いた声 */
const whoOf = (m) => (m.kind === "topic" ? callName(m.name) : m.guest || m.house ? nameShown(m) : `★ ${m.name}${m.sure ? "" : T`（推定）`}`);
function row(t, m) {
  const c = color(m.color), mine = m.color === MINE && !m.kind, emo = isPet(m) ? PETS[m.pet][1] : m.kind ? "" : pickEmoji(m.text);
  const bub = el("div.bub", { style: `background:${m.guest ? "#fff" : c[0]}; --c:${c[1]}`, tabIndex: 0, role: "button" }, el("p", { lang: m.lang }, m.text));
  if (footOf(m)) bub.append(el("p.foot", {}, footOf(m)));
  if (m.liked) bub.append(el("span.like", {}, heartSvg()));
  let timer = 0, hold = 0, held = false, from = [0, 0];
  const long = () => { held = true; clearTimeout(timer); timer = 0; favorite(t, m); };      // 長押しなら、お気に入りに登録
  bub.onpointerdown = (e) => { held = false; from = [e.clientX, e.clientY]; clearTimeout(hold); if (!e.button) hold = setTimeout(long, 550); };
  bub.onpointermove = (e) => { if (Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 10) clearTimeout(hold); };
  bub.onpointerup = bub.onpointercancel = bub.onpointerleave = () => clearTimeout(hold);
  bub.oncontextmenu = (e) => { e.preventDefault(); clearTimeout(hold); if (!held) long(); };
  bub.onclick = () => {                              // 1回なら間違い直し、続けて2回ならいいね
    if (held) { held = false; return; }
    if (S.rapping) return;
    if (timer) { clearTimeout(timer); timer = 0; like(t, m); return; }
    timer = setTimeout(() => { timer = 0; fix(t, m); }, 300);
  };
  bub.onkeydown = (e) => { if (e.key === "Enter") fix(t, m); else if (e.key === " ") { e.preventDefault(); like(t, m); } };
  const e = el(`div.m${mine ? ".mine" : ""}${m.guest ? ".free" : ""}`, {}, mine ? "" : face(m.name, faceKey(m), m.color, m.pet, m.guest),
    el("div.who", {}, el("b", { style: `color:${c[2]}` }, whoOf(m)), clock(m.time)),
    el("div.line", {}, bub, emo ? el("span.emo", {}, emo) : ""));
  rows.set(m, e);
  return e;
}
/** 名前や色がまとめて変わったときに、見ている場所を保って描き直す */
function redraw(t) { const m = $("main"), top = m.scrollTop, end = atEnd; drawTalk(); if (!end) { atEnd = false; m.scrollTop = top; } }
function changed(t, m, pop = false) {
  const old = rows.get(m);
  if (page.kind !== "talk" || page.talk !== t || !old) return;
  const e = row(t, m);
  old.replaceWith(e);
  if (pop) e.querySelector(".bub").classList.add("pop");
  stick();
}
function added(t, m) {
  if (page.kind === "home") { drawHome(); return; }
  if (page.kind !== "talk" || page.talk !== t) return;
  if (t.messages.length === 1) { drawTalk(); return; }
  const before = t.messages.at(-2);
  if (day(before.time) !== day(m.time)) $("main").append(el("div.day", {}, day(m.time)));
  $("main").append(row(t, m));
  drawHead(t); stick();
}

// ───────────── 録音 ─────────────
let ear = null;                                      // 音の出し入れに使う AudioContext
async function openAudio() { ear ??= new (self.AudioContext ?? self.webkitAudioContext)(); if (ear.state !== "running") await ear.resume(); return ear; }

async function openMic(onblock, onend) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error(T`このブラウザではマイクを使えません。Chrome か Safari の新しいものでお試しください。`);
  await openAudio();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 } }); }
  catch (e) {
    throw new Error({ NotAllowedError: T`マイクの使用が許可されていません。ブラウザの設定で、このページのマイクを許可してください。`, NotFoundError: T`マイクが見つかりません。接続を確かめてください。`,
      NotReadableError: T`マイクを開けませんでした。ほかのアプリが使っていないか確かめてください。` }[e.name] ?? T`マイクを開けませんでした（${e.message}）`);
  }
  session("play-and-record");
  let from, node, came = false, closed = false;
  const mic = { rate: 0, last: now(), close() { if (closed) return; closed = true; if (node) node.port.onmessage = null; from?.disconnect(); stream.getTracks().forEach((t) => { t.onended = null; t.stop(); }); session("playback"); } };
  const connect = async () => {
    const c = await openAudio();
    if (!withMic.has(c)) { await c.audioWorklet.addModule("./mic.js?v=16"); withMic.add(c); }
    mic.rate = c.sampleRate;
    from = c.createMediaStreamSource(stream); node = new AudioWorkletNode(c, "mic", { numberOfOutputs: 0 });
    node.port.onmessage = ({ data }) => { mic.last = now(); came = true; onblock(data, mic.rate); };
    from.connect(node);
  };
  try {
    await connect();
    for (let i = 0; i < 20 && !came; i++) await sleep(100);
    if (!came) {                                     // iPhone では、マイクを開くと音の出し入れが止まることがあるので、作り直す
      node.port.onmessage = null; from.disconnect(); await ear.close().catch(() => {}); ear = null;
      await connect();
      for (let i = 0; i < 20 && !came; i++) await sleep(100);
    }
    if (!came) throw new Error(T`マイクから音が届きません。ほかのアプリがマイクを使っていないか確かめてください。`);
  } catch (e) { mic.close(); throw e; }
  stream.getAudioTracks()[0].onended = onend;
  return mic;
}
const withMic = new WeakSet();
/** 音の出し方を端末に伝える（iPhone で、消音のときも声やラップが聞こえるようにする） */
function session(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* 使えない端末ではそのまま */ } }

let awake = null;
const stayAwake = async () => { try { if (S.recording && document.visibilityState === "visible") awake = await navigator.wakeLock?.request("screen"); } catch { /* 省電力のときは断られる */ } };
document.addEventListener("visibilitychange", stayAwake);

/** 録音のはじめに、フリーモードか、★お気に入りの声だけかを選ぶ */
function chooseMode() {
  const people = Object.entries(voices).filter(([, v]) => !v.house).map(([n]) => n);
  const card = (title, text, onclick, kind = "") => el(`button.mode${kind}`, { onclick }, el("b", {}, title), el("span", {}, text));
  sheet(el("h2", {}, T`どちらで録音しますか？`),
    card(T`🎙 フリーモード`, T`登録はいりません。聞こえた会話を、全部文字にします。`, () => { closeSheet(); startRecording(true); }, ".free"),
    card(T`★ お気に入り`, people.length ? T`登録した声だけを文字にします（${people.slice(0, 3).join(T`、`)}${people.length > 3 ? T` ほか${people.length - 3}` : ""}）。` : T`登録した声だけを文字にします。まだ登録がないので、先に登録します。`, () => { closeSheet(); if (people.length) startRecording(false); else { go({ kind: "fav" }); addVoice(); } }),
    el("div.row.end", {}, btn(T`やめる`, closeSheet, "plain")));
}
async function startRecording(free = null) {
  if (S.recording || S.rapping) return;
  if (S.mode !== "ready") { if (page.kind !== "home") go({ kind: "home" }); say(S.mode === "need" ? T`先に「準備する」を押してください。` : T`準備が終わるまでお待ちください。`); return; }
  const seg = {}, talk = page.kind === "talk" ? page.talk : newTalk();
  if (free === null) { if (!talk.messages.length) { chooseMode(); return; } free = !!talk.free; }      // 続きの録音は、前と同じモードで
  if (!free && !enrolled()) { chooseMode(); return; }
  talk.free = free; config.free = free; saveConfig();
  if (free) engine.ask("tagger").catch(() => {});
  dock.rec.disabled = true;
  try {
    const mic = await openMic((block, rate) => {
      if (S.recording !== talk) return;              // 始まる前と、止めたあとの音は使わない
      seg.s ??= new Segmenter(rate, { min: 0.12 });
      const level = rms(block);
      S.levels = [...S.levels.slice(1), level];
      S.silentSince = level > 0 ? null : (S.silentSince ?? now());
      // アプリが出している声を、だれかの発言として記録しない。動物の声は短いので、その間だけ飛ばして聞き続ける
      const done = petSound() ? seg.s.skip(block, !sound) : busy() ? (seg.s.speaking ? seg.s.flush() : null) : seg.s.feed(block, level);
      S.hearing = seg.s.speaking;
      if (S.hearing) S.lastVoice = now();
      if (done) recognize(talk, done);
    }, () => { stopRecording(); tell(T`マイクが使えなくなりました`, T`録音を止めました。ここまでの会話は保存してあります。`); });
    S.mic = mic; S.seg = seg;
  } catch (e) { refresh(); tell(T`録音を始められません`, e.message); return; }
  S.recording = talk; S.silentSince = null; S.untitled = null;
  S.lastTalk = S.lastVoice = now(); S.lastJoin = -1e9; S.unanswered = []; S.joinsInARow = 0; S.prepared = null;
  S.lastCry = S.lastSmall = S.lastTalk - 20; S.cried = []; S.nextCry = S.lastTalk + 20 + Math.random() * 30; S.petHeard = [];
  if (joinedSns().length) { readyVoice(); freshen(); }
  quiet(); stayAwake();
  if (page.kind !== "talk") go({ kind: "talk", talk }); else refresh();
}
function stopRecording() {
  const t = S.recording;
  if (!t) return;
  S.mic.close();
  const rest = S.seg.s?.speaking ? S.seg.s.flush() : null;
  S.recording = S.mic = null; S.hearing = false; S.prepared = null; S.levels = [0, 0, 0, 0, 0];
  awake?.release().catch(() => {}); awake = null;
  if (rest) recognize(t, rest);
  S.untitled = t;
  quiet(); titleWhenDone();
}

/** 1つの発言を話し手ごとに分け、文字にして載せる */
let line = Promise.resolve();
const petKinds = () => [...new Set(Object.values(voices).flatMap((v) => (v.pet && !v.house ? v.pet : [])))];
function recognize(talk, { audio, start, voiced }) {
  const free = !!talk.free;
  S.pending++;
  line = line.then(async () => {
    try {
      const people = Object.fromEntries(Object.entries(voices).filter(([, v]) => !v.pet).map(([n, v]) => [n, v.vec])), kinds = free ? ["dog", "cat", "bird", ...petKinds().filter((k) => k === "other")] : petKinds(), rest = [];
      const zones = kinds.length ? await engine.ask("cries", { audio, kinds, people }).catch(() => []) : [];
      let from = 0;
      for (const z of [...zones, { a: audio.length }]) { if (z.a - from > (zones.length ? 6400 : 0)) rest.push([from, z.a]); from = z.b; }
      const own = (z) => S.cried.some((c) => c.pet === z.kind && start + z.b / 16 > c.from && start + z.a / 16 < c.to + 900);      // マイクに入った、アプリの動物の声
      for (const z of zones) if (!gone.has(talk) && !own(z)) addCry(talk, z, start, audio.slice(z.a, z.b));
      for (const [f, t] of rest) {
        const part = audio.slice(f, t);
        for (const q of free ? await listenFree(talk, part, people) : await engine.ask("split", { audio: part, people })) {
          const a = q.a + f, b = q.b + f, clip = audio.slice(a, b), short = clip.length < TALKING, lang = config.ui;
          let text = await engine.ask("write", { audio: clip, lang, prompt: hint(short) });
          if (/^(笑|w+|ｗ+)$/.test(text)) text = "（笑）";
          // とても短い音は、「はい」「うん」のような返事のときだけ残す（物音を発言にしない）
          if (!text || gone.has(talk) || (voiced < 0.2 && !(isReply(text) && (free || (await engine.ask("hum", { audio: clip })) > 0.045)))) continue;
          addMessage(talk, { name: q.name, text, time: start + a / 16, color: q.guest ? guestColor(q.guest) : voices[q.name]?.color ?? BLUE, sure: q.sure, lang, liked: false, before: "", ...(q.guest ? { guest: q.guest } : {}) }, clip);
        }
      }
      if (free) joinGuests(talk);
    } catch (e) { say(T`文字にできなかった発言があります（${e.message}）`); }
    S.pending--;
    titleWhenDone(); refresh();
  });
}
/** フリーモード: 人の声らしければ、話し手ごとに分ける。登録していない人は「Aさん」「Bさん」と呼び分ける */
async function listenFree(talk, audio, people) {
  const g = await engine.ask("talking", { audio });
  if (audio.length < 1.5 * 16000 ? g.voice < 0.05 && g.hum < 0.045 : g.voice < 0.15 && !(g.hum > 0.3 && g.voice + g.other === 0)) return [];
  const book = guestsOf(talk), parts = await engine.ask("splitFree", { audio, people, guests: book.vecs() }), ids = book.place(parts);
  return parts.map((q, i) => (ids[i][0] === "@" ? { ...q, name: ids[i].slice(1) } : { ...q, name: T`${ids[i]}さん`, guest: ids[i], sure: true }));
}
/** 聞くうちに同じ人だと分かった声をまとめ、声の特徴を会話と一緒に残す */
function joinGuests(talk) {
  const book = guestsOf(talk), to = book.merge();
  talk.guests = book.list.map((g) => ({ id: g.id, n: Math.round(g.n * 10) / 10, sum: g.sum.map((v) => Math.round(v * 1e4) / 1e4) }));
  let hit = false;
  for (const m of talk.messages) if (m.guest && !m.pet && to[m.guest]) { m.guest = to[m.guest]; m.name = T`${m.guest}さん`; m.color = guestColor(m.guest); hit = true; }
  saveTalk(talk);
  if (hit && page.kind === "talk" && page.talk === talk) redraw(talk);
}
/** その場で鳴いた声。登録した動物なら、声の近いほうの名前にする */
function addCry(talk, z, start, clip) {
  const near = Object.entries(voices).filter(([, v]) => v.pet === z.kind && !v.house).map(([n, v]) => [n, v, v.vec.reduce((s, e, i) => s + e * z.vec[i], 0)]).sort((p, q) => q[2] - p[2])[0];
  if (!near && !talk.free) return;
  addMessage(talk, { name: near?.[0] ?? PETS[z.kind][0], text: cryShown(z.text, z.kind), time: start + z.a / 16, color: near?.[1].color ?? { dog: 2, cat: 4, bird: 5 }[z.kind] ?? 3, sure: true, lang: config.ui, liked: false, before: "", kind: "cry", pet: z.kind, ...(near ? {} : { guest: z.kind }) }, clip);
}
/** 書き取りの手がかり。よく話す言葉や名前を書いておくと、正しい字になりやすい */
function hint(short = false) {
  const names = [...xPeople.map((p) => callName(p.name)), ...Object.entries(voices).filter(([, v]) => !v.house || v.join).map(([n, v]) => petShown(n, v.house))].filter((n) => n !== "わたし" && (!english() || !isJa(n)));
  return english() ? `Coffee, cake, a walk, a movie. ${names.length ? names.join(", ") + ". " : ""}${short ? "Yes. Yeah. No. Okay. Right. Sure. Oh, really?" : ""}`.trim()
    : `Grok、喫茶店、コーヒー、ケーキ、散歩、映画。${names.length ? names.join("、") + "。" : ""}${short ? "はい。うん。いいえ。ううん。ええ。違う。へえ。" : ""}`;
}

function keepSound(m, clip) {
  sounds.set(m, Int16Array.from(clip, (v) => Math.max(-1, Math.min(1, v)) * 32767));
  withSound.push(m);
  while (withSound.length > 400) sounds.delete(withSound.shift());
}
function addMessage(talk, m, clip) {
  if (!talks.includes(talk)) talks.push(talk);
  S.lastTalk = now();
  talk.messages.push(m);
  if (clip) keepSound(m, clip);
  if (m.kind) { saveTalk(talk); added(talk, m); return; }
  S.joinsInARow = 0; S.unanswered = [...S.unanswered, m].slice(-4); S.petHeard = [...S.petHeard, { m, at: now() }].slice(-4);
  saveTalk(talk); added(talk, m);
}

// ───────────── 文章のわかる AI（ブラウザに入っているもの。端末の中だけで動く） ─────────────
const AI = {
  state: "none",                                     // none: 使えない / empty: まだ入っていない / ready
  get opts() { const k = [{ type: "text", languages: [config.ui] }]; return { expectedInputs: k, expectedOutputs: k }; },
  async check() {
    try { const a = await self.LanguageModel?.availability(this.opts); this.state = a === "available" ? "ready" : a === "downloadable" || a === "downloading" ? "empty" : "none"; } catch { this.state = "none"; }
  },
  async pull(progress) {
    const s = await self.LanguageModel.create({ ...this.opts, monitor: (m) => m.addEventListener("downloadprogress", (e) => progress(e.loaded)) });
    s.destroy(); this.state = "ready";
  },
  /** keys（名前＝型）の形の答えをもらう */
  async ask(order, text, keys) {
    const s = await self.LanguageModel.create({ ...this.opts, initialPrompts: [{ role: "system", content: order }] });
    try {
      const got = JSON.parse(await s.prompt(text, { responseConstraint: { type: "object", properties: Object.fromEntries(Object.entries(keys).map(([k, t]) => [k, { type: t }])), required: Object.keys(keys), additionalProperties: false } }));
      return Object.fromEntries(Object.entries(keys).map(([k, t]) => [k, t === "string" ? String(got[k]).trim().replace(/\s+/g, " ") : Math.trunc(Number(got[k]))]));
    } finally { s.destroy(); }
  },
  correct(text, heard, before, after) {
    if (english()) return this.ask("You proofread speech recognition. Using the surrounding conversation, fix misheard words in one line of a casual chat. Keep the wording, tone and meaning, and do not add or remove words. If nothing is wrong, return it unchanged. Answer in JSON with only the corrected line in \"text\".",
      ["[Before]", ...(before.length ? before : ["(none)"]), "", "[After]", ...(after.length ? after : ["(none)"]), "", ...(heard && heard !== text ? ["[Second hearing of the same audio, for reference]", heard, ""] : []), "[Line to fix]", text].join("\n"), { text: "string" }).then((r) => r.text);
    const order = "あなたは音声認識の校正係です。会話の1つの発言に、同じ読みの漢字の取り違え（例: 空腹→空服、橋→箸）や聞き間違いがないかを、前後の会話から判断して直してください。言い回し・口調・意味は変えず、言葉を足したり削ったりしないでください。間違いがなければ、そのまま返してください。答えは JSON で、キー \"text\" に直した発言だけを入れてください。";
    return this.ask(order, ["【前の会話】", ...(before.length ? before : ["（なし）"]), "", "【後の会話】", ...(after.length ? after : ["（なし）"]), "", ...(heard && heard !== text ? ["【同じ音声をもう一度聞き取った結果（参考）】", heard, ""] : []), "【直す発言】", text].join("\n"), { text: "string" }).then((r) => r.text);
  },
  title(lines) {
    const order = english() ? "Give this chat between friends one short title that will bring the memory back: at most 5 words, saying what it was about, no quotation marks or period. Answer in JSON with \"title\"." : "友だちどうしの会話に、思い出として見返しやすい題名を1つ付けてください。日本語で15文字以内、何の話だったかが分かる言葉にします。かぎかっこや句点は付けません。答えは JSON で、キー \"title\" に入れてください。";
    return this.ask(order, lines.join("\n").slice(-3000), { title: "string" }).then((r) => r.title.replace(/^[「」『』。 ]+|[「」『』。 ]+$/g, ""));
  },
  async pickLine(lines, says) {
    const order = english() ? "Friends are chatting. Pick the one remark that would sound most natural as the next thing said, and put its number in pick. Never pick remarks about work, money, politics, illness, or private matters, or remarks that speak badly of someone. If none fits, pick 0. Answer in JSON." : "友だちどうしのおしゃべりに、もう1人が加わります。次の一言の候補から、会話の流れでいちばん自然に聞こえるものを1つ選び、番号を pick に入れてください。仕事・お金・政治・病気・人の悪口・個人の事情にかかわるものは選びません。合うものがなければ 0 にします。答えは JSON で返してください。";
    const r = await this.ask(order, ["【これまでの会話】", ...(lines.length ? lines : ["（まだありません）"]), "", "【候補】", ...says.map((p, i) => `${i + 1}. ${p}`)].join("\n"), { pick: "integer" });
    return r.pick > 0 && r.pick <= says.length ? r.pick - 1 : -1;
  },
  async rap(lines) {
    const order = "友だちどうしの会話を、ラップ調で短く説明する歌詞を日本語で作ってください。文は4つ（l1〜l4）で、流れるように語る口調にします。どれもふつうの漢字かな交じりで、読むと14〜17音。まんなかの切れ目に半角の空白を1つ入れ、4つとも最後の2音をそろえて韻を踏みます（例: 始まった、広がった、変わった）。句読点と英字は使いません。n1〜n4 には、その文が説明している発言の番号を、会話の順に入れます。会話にないことは書きません。mood は、ふだんのおしゃべりなら fun。言い合いやけんかなら fight にして、スポーツの実況のように明るく歌い、どちらの味方もせず、悪口は書かず、最後は仲直りを応援します。暴力・いじめ・病気・死・別れなど、ふざけてはいけない内容なら grave にします。答えは JSON で返してください。";
    const g = await this.ask(order, lines.map((t, i) => `${i + 1}. ${t.slice(0, 120)}`).join("\n"), { mood: "string", l1: "string", n1: "integer", l2: "string", n2: "integer", l3: "string", n3: "integer", l4: "string", n4: "integer" });
    const found = [1, 2, 3, 4].map((i) => [g[`l${i}`].replace(/^[。、]+|[。、]+$/g, ""), Math.min(Math.max(g[`n${i}`] || 1, 1), lines.length) - 1]);
    if (!["fun", "fight", "grave"].includes(g.mood) || !found.every(([t]) => t.length >= 7 && t.length <= 28)) throw new Error("歌詞の形が合いませんでした");
    return { mood: g.mood, lines: found };
  },
};


// ───────────── 言葉（日本語・英語） ─────────────
function setLang(k) {
  closeSheet();
  if (k === config.ui) return;
  config.ui = k; saveConfig(); showUi(); S.prepared = null; S.news = ["", [], 0]; note = "";
  AI.check().then(() => page.kind === "settings" && drawSettings());
  buildDock(); shownActs = null; draw();
  say(S.recording ? T`日本語にしました。これからの発言を、日本語で聞き取ります。` : T`日本語にしました。`, [], 6);
}

/** 録音が終わり、文字起こしも済んだら、AI に題名を付けてもらう */
async function titleWhenDone() {
  const t = S.untitled;
  if (!t || S.pending) return;
  S.untitled = null;
  const said = saidOf(t);
  if (t.by === "me" || said.length < 3 || AI.state !== "ready") return;
  try { const v = await AI.title(said.map((m) => m.text)); if (v && v.length <= (english() ? 60 : 30) && t.by !== "me") { t.title = v; t.by = "ai"; saveTalk(t); drawHead(t); } } catch { /* 言葉から付けた題名のまま */ }
}

// ───────────── 長押しで、★お気に入りに登録 ─────────────
function favorite(t, m) {
  if (S.rapping || m.kind === "topic" || m.kind === "animal") return;
  if (!m.guest) { say(T`「${m.name}」は、★お気に入りに登録してあります。`, [], 6); return; }
  const clip = sounds.get(m), mine = Object.values(voices).some((v) => v.color === MINE);
  if (m.kind === "cry") {                            // フリーモードで鳴いた、本物の動物
    if (!clip) { tell(T`登録できません`, T`鳴き声の音が残っていません。録音したすぐあとの会話から登録できます。`); return; }
    const raw = Float32Array.from(clip, (v) => v / 32767);
    engine.ask("cry", { audio: raw, kind: m.pet }).then((r) => nameVoice({ pet: m.pet, vec: r.vec, cries: [{ rate: 16000, pcm: keepCry(raw, 16000), text: m.text }], on: true, talk: t, guest: m.guest, was: nameShown(m) }), (e) => say(T`登録できませんでした（${e.message}）`));
    return;
  }
  const g = guestsOf(t).list.find((v) => v.id === m.guest);
  if (!g) { tell(T`登録できません`, T`声の特徴が残っていません。この端末で録音した会話から登録できます。`); return; }
  nameVoice({ vec: guestsOf(t).vec(m.guest), on: !mine, talk: t, guest: m.guest, was: nameShown(m), short: g.n < 4, clip });
}
/** フリーモードの「Aさん」の発言を、登録した名前に変える */
function adopt(t, id, name) {
  const v = voices[name], book = guestsOf(t);
  book.list = book.list.filter((g) => g.id !== id); t.guests = book.list;
  for (const m of t.messages) if (m.guest === id) { m.name = name; m.color = v.color; m.sure = true; delete m.guest; }
  saveTalk(t);
  if (page.kind === "talk" && page.talk === t) { redraw(t); drawPets(); }
}

// ───────────── 発言を直す・いいね ─────────────
const fixing = new WeakSet();
/** 前後の会話を手がかりに、聞き間違いや漢字の間違いを直す */
async function fix(t, m) {
  if (isPet(m)) { const c = voices[m.name] ? criesOf(voices[m.name]) : houseCries[m.pet]; if (c?.length) playCry(c[Math.floor(Math.random() * c.length)]).catch(() => {}); return; }      // 動物なら、登録した声で鳴く
  if (m.kind) { window.open((SERVICES[m.service] ?? SERVICES.x).page(m.user), "_blank", "noopener"); return; }      // SNS の人の一言なら、その人のページを開く
  if (fixing.has(m)) return;
  const byHand = [T`手で直す`, () => edit(t, m)], clip = S.mode === "ready" ? sounds.get(m) : null, useAI = AI.state === "ready" && m.lang === config.ui;
  if (!clip && !useAI) { edit(t, m); return; }       // 手がかりがないので、手で直してもらう
  const said = saidOf(t), i = said.indexOf(m), before = said.slice(Math.max(0, i - 6), i), after = said.slice(i + 1, i + 5), near = (ms) => ms.map((o) => `${o.name}: ${o.text}`);
  const same = [...after, ...before].filter((o) => o.lang === m.lang).map((o) => o.text).join(m.lang === "ja" ? "" : " ").slice(-160), old = m.text;      // 直前の会話が最後に来る順
  let text = old, error = null;
  fixing.add(m);
  rows.get(m)?.querySelector(".bub").classList.add("fixing");
  say(T`前後の会話から確かめています…`, [], 60);
  try {
    if (clip) {
      const heard = await engine.ask("write", { audio: Float32Array.from(clip, (v) => v / 32767), lang: m.lang, prompt: same || hint() });
      if (heard.length >= old.length / 2 && heard.length <= old.length * 2) text = heard;
    }
    if (useAI) { const v = await AI.correct(old, text, near(before), near(after)); if (isSmallFix(old, v) || isSmallFix(text, v)) text = v; }
  } catch (e) { error = e; }
  fixing.delete(m);
  changed(t, m);
  if (m.text !== old || gone.has(t)) return;         // 待つ間に手で直された
  const plain = (s) => s.replace(/[\s。、，．,.!?！？]/g, "");
  if (plain(text) === plain(old)) { say(error ? T`確かめられませんでした（${error.message}）` : T`前後の会話から確かめました。直すところは見つかりませんでした。`, [byHand]); return; }
  rewrite(t, m, text);
  say(T`直しました: ${showFix(old, text)}`, [[T`元に戻す`, () => { rewrite(t, m, old); say(T`元に戻しました。`, [byHand]); }], byHand]);
}
function rewrite(t, m, text) {
  m.before ||= m.text; m.text = text;
  if (m.before === text) m.before = "";
  saveTalk(t); changed(t, m); drawHead(t);
}
const edit = (t, m) => { quiet(); askText(T`発言を直す`, m.text, (v) => rewrite(t, m, v)); };
function like(t, m) { m.liked = !m.liked; saveTalk(t); changed(t, m, m.liked); }

// ───────────── アプリの声 ─────────────
let sound = null, soundEnds = -1, soundIsPet = false;
const echo = () => (soundIsPet ? 0.25 : 0.5) + Math.min(0.4, ear?.outputLatency || 0);
const petSound = () => soundIsPet && (!!sound || now() < soundEnds + echo());
const busy = () => !!sound || now() < soundEnds + echo();      // 話している間と、部屋の響きが消えるまでの少しの間
async function play({ audio, rate, speed = 1, gain = 1, pet = false }) {
  if (!S.recording && $("sheet").querySelector(".bars") === null) session("playback");
  const ctx = await openAudio(), b = ctx.createBuffer(1, audio.length, rate), s = ctx.createBufferSource();
  stopSound();
  b.copyToChannel(audio, 0);
  s.buffer = b; s.playbackRate.value = speed;
  if (gain === 1) s.connect(ctx.destination); else { const g = ctx.createGain(); g.gain.value = gain; s.connect(g).connect(ctx.destination); }
  const delay = 0.05, at = ctx.currentTime + delay;
  sound = s; soundIsPet = pet;
  s.start(at);
  return { ended: new Promise((r) => { s.onended = () => { if (sound === s) { sound = null; soundEnds = now(); } r(); } }), time: () => ctx.currentTime - at - (ctx.outputLatency || ctx.baseLatency || 0) };
}
function stopSound() { const s = sound; sound = null; if (s) { soundEnds = now(); try { s.stop(); } catch { /* もう止まっている */ } } }

// ───────────── 会話に入る SNS の人 ─────────────
const MAX_POSTS = 300, HOUR = 36e5;
const nameOf = (p) => callName(p.name);
const findSns = (service, user) => xPeople.find((p) => p.service === service && p.user.toLowerCase() === user.toLowerCase());
const joinedSns = () => xPeople.filter((p) => p.join && p.posts.length);
const cuts = new WeakMap();                          // 投稿 → 話せる一言
const cutsOf = (post) => { if (!cuts.has(post)) cuts.set(post, phrases(post.text).map((text) => ({ text, lang: isJa(text) ? "ja" : "en", mark: postMark({ text }) }))); return cuts.get(post); };
/** その人たちが話せる一言。まだ話していないものを選び、ひととおり話したら最初から */
function linesOf(people) {
  const all = people.flatMap((who) => who.posts.filter((post) => !config.avoid.some((w) => post.text.includes(w))).flatMap((post) => cutsOf(post).map((c) => ({ who, post, ...c }))));
  const same = all.filter((l) => l.lang === config.ui), good = same.length ? same : all, used = new Set(config.used), fresh = good.filter((l) => !used.has(l.mark));
  return fresh.length ? fresh : good;
}
function addPosts(p, posts) { const have = new Set(posts.map((q) => q.text)); p.posts = [...posts, ...p.posts.filter((q) => !have.has(q.text))].slice(0, MAX_POSTS); }
/** 会話に入っている人の、新しい投稿を読み直す（自動で読めるサービスだけ。6時間に1回まで） */
async function freshen() {
  for (const p of joinedSns()) {
    if (p.service === "x" || Date.now() - (p.loaded ?? 0) < 6 * HOUR || !navigator.onLine) continue;
    p.loaded = Date.now();
    try { const r = await readSns(p.service, p.user); addPosts(p, r.posts); p.id = r.id; saveSns(); } catch { /* 読めなければ、前の投稿で話す */ }
  }
}
/** 声の部品を先に開いておく。英語の声は、ボタンを押した直後に1度使っておかないと鳴らない端末がある */
function readyVoice() {
  const lines = linesOf(joinedSns());
  if (lines.some((l) => l.lang === "ja")) voicer.ask("load").then(() => S.news[0] === loadNews && quiet(), (e) => say(T`声を準備できませんでした（${e.message}）`, [], 20));
  if (lines.some((l) => l.lang === "en") && voiceEn("f")) { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); }
}
function toggleSns(p) {
  p.join = !p.join; saveSns(); drawPets();
  if (!p.join) { if (S.prepared?.who === p) S.prepared = null; say(T`${nameOf(p)}さんが会話から抜けました。`, [], 5); return; }
  readyVoice(); freshen();
  say(p.service === "x" ? T`${nameOf(p)}さんが入りました。話に合う投稿があると、その言葉で話します。` : T`${nameOf(p)}さんが入りました。話に合う投稿や、新しい投稿を話します。`, [[T`今すぐ`, () => chimeIn({ forced: true, people: [p] })]]);
}

/** 録音中と、会話の画面を出している間は、入っている人の新しい投稿がないかを1分ごとに確かめる。あれば、その人がそのまま話す */
const news = { from: 0, next: 0, asking: false, list: [] };
async function watchPosts() {
  const on = (S.recording || page.kind === "talk") && document.visibilityState === "visible", people = joinedSns().filter((p) => p.service !== "x");
  if (!on) { news.from = 0; news.list = []; return; }
  if (!news.from) { news.from = Date.now(); news.next = 0; }
  if (!people.length || news.asking || now() < news.next || !navigator.onLine) return;
  news.asking = true;
  let wait = 60;
  for (const p of people) {
    try {
      const posts = await readNewest(p), had = new Set(p.posts.map((q) => q.text)), fresh = posts.filter((q) => q.at > Math.max(news.from - 60e3, p.heard ?? 0) && !had.has(q.text)).sort((x, y) => x.at - y.at);
      if (!fresh.length) continue;
      p.heard = fresh.at(-1).at; addPosts(p, fresh.toReversed()); saveSns();
      if (p.join && news.from) news.list.push(...fresh.map((post) => ({ who: p, post })));
    } catch { wait = 300; }                          // 混み合っているときや通信が切れたときは、間をあける
  }
  news.next = now() + wait; news.asking = false;
}
/** 届いた投稿を、その人の発言として会話に入れる。話している人をさえぎらない */
async function sayNews() {
  if (!news.list.length || busy() || S.choosing || S.prepared || S.rapping || S.composing || S.hearing || (S.recording && (S.pending || now() - S.lastVoice < 0.8))) return;
  const { who, post } = news.list.shift(), words = spoken(post.text, 200), lang = isJa(words) ? "ja" : "en", talk = S.recording ?? page.talk;
  if (!talk || !who.join || config.avoid.some((w) => post.text.includes(w))) return;
  S.choosing = true;
  try {
    const aloud = words && (S.recording || ear?.state === "running");      // 画面に触れる前は、音を出せない端末がある
    const voice = !aloud ? null : lang === "ja" ? await voicer.ask("talk", { text: words.replace(/(?<![。！？!?…])$/, "。"), kind: who.voice }) : { words, kind: who.voice };
    for (let i = 0; i < 100 && S.recording && (S.hearing || now() - S.lastVoice < 0.6); i++) await sleep(200);
    if (S.recording !== talk && !(page.kind === "talk" && page.talk === talk)) return;      // 待つ間に、会話が終わった
    S.prepared = { talk, who, post, text: post.text, lang, mark: postMark(post), voice, fresh: true };
    await enter();
  } catch (e) { say(T`声を作れませんでした（${e.message}）`, [], 30); }
  finally { S.choosing = false; }
}

/** 録音中に、SNS の人が口を開く頃合いかを調べる。話している人をさえぎらない */
function maybeJoin() {
  if (busy() || S.hearing || S.pending || !S.recording || S.rapping) return;
  const people = joinedSns(), t = now(), calm = t - S.lastVoice;
  if (!people.length) return;
  if (S.prepared) { if (t > S.prepared.until) S.prepared = null; else if (calm > 0.6) enter(); return; }
  if (S.choosing) return;
  const fresh = S.unanswered;
  if (fresh.length && calm > 0.6) {
    const called = people.find((p) => fresh.some((m) => m.by !== p && isCalled(p.name, m.text)));
    if (called) { S.unanswered = []; chimeIn({ people: [called], called: true }); return; }      // 名前を呼ばれた
  }
  if (fresh.length && calm > JOIN_PAUSE) {
    S.unanswered = [];
    const by = fresh.at(-1).by, others = people.filter((p) => p !== by);      // SNS の人どうしが続けて話すのは、2回まで
    const replied = !by && S.recording.messages.filter((m) => !isPet(m)).at(-1 - fresh.length)?.kind === "topic";      // SNS の人の一言に、だれかが答えた
    if (others.length && (by ? S.joinsInARow < 2 && Math.random() < 0.6 : t - S.lastJoin > (replied ? 5 : JOIN_EVERY))) { chimeIn({ people: others, match: true }); return; }
  }
  if (config.topicWait && S.joinsInARow < JOINS_IN_A_ROW && t - Math.max(S.lastTalk, S.lastJoin, S.lastVoice) > config.topicWait) chimeIn({ people });      // 会話が止まった
}

/** いまの話に合う一言を、投稿から選んで話す。match なら、合うものがないときは黙っている */
async function chimeIn({ forced = false, people = joinedSns(), match = false, called = false }) {
  if (forced) { stopSound(); S.prepared = null; }
  if ((busy() && !forced) || S.choosing || S.rapping || S.composing) return;
  const talk = S.recording ?? (page.kind === "talk" ? page.talk : null), lately = () => (talk ? talk.messages.filter((m) => !isPet(m)).slice(-4).map((m) => m.text) : []);
  let pool = linesOf(people).map((l) => { const near = closeness(lately(), l.text); return { ...l, near, score: near + ease(l.text) + Math.random() * 0.8 }; });
  if (match) pool = pool.filter((l) => l.near >= 2);
  if (!pool.length) { if (forced) say(T`話せる投稿がありません。「お気に入り」で、この人の投稿を足してください。`); else if (!match) S.lastJoin = now(); return; }
  pool = pool.sort((p, q) => q.score - p.score).slice(0, 8);
  const asked = now();
  S.choosing = true; S.lastJoin = asked;
  if (forced) say(T`声を用意しています…`, [], 60);
  try {
    let pick = 0;
    if (AI.state === "ready" && !match && !called) pick = Math.max(0, await AI.pickLine(talk ? talk.messages.slice(-8).map((m) => `${m.name}: ${m.text}`) : [], pool.map((l) => l.text)).catch(() => 0));
    const l = pool[pick], voice = l.lang === "ja" ? await voicer.ask("talk", { text: l.text.replace(/(?<![。！？!?…])$/, "。"), kind: l.who.voice }) : { words: l.text, kind: l.who.voice };
    if (!forced && !called && S.lastTalk > asked && closeness(lately(), l.text) < 1) return;      // 声を作っている間に、別の話になった
    S.prepared = { ...l, talk, voice, until: now() + 8 };
    if (forced) await enter();
  } catch (e) { say(T`声を作れませんでした（${e.message}）`, [], 30); }
  finally { S.choosing = false; }
}
/** 用意した声を出し、同時に会話にも載せる */
async function enter() {
  const { talk, who, post, text, lang, mark, voice, fresh = false } = S.prepared;
  S.prepared = null;
  let p;
  try { p = !voice ? { silent: true, ended: sleep(300) } : voice.words ? sayEn(voice) : await play(voice); } catch (e) { say(T`声を出せませんでした（${e.message}）`, [], 30); return; }
  config.used = [...config.used, mark, ...(fresh ? cutsOf(post).map((c) => c.mark) : [])].slice(-1000); saveConfig();
  S.joinsInARow++;
  if (voice || !p.silent) say(p.silent ? T`この端末には英語の声が入っていないので、文字だけで入ります。` : T`${nameOf(who)}さんが話しています`, p.silent ? [] : [[T`止める`, stopSound]], p.silent ? 6 : 90);
  if (talk && !gone.has(talk) && (talk === S.recording || (liveOf(talk).length && Date.now() - talk.messages.at(-1).time < 12 * HOUR))) {      // 前の日の会話には、書き足さない
    if (!talks.includes(talk)) talks.push(talk);
    const m = { name: who.name, text, time: Date.now(), color: WHITE, sure: true, lang, liked: false, before: "", kind: "topic", service: who.service, user: who.user, posted: post.date, ...(fresh ? { fresh: true } : {}) };
    talk.messages.push(m); saveTalk(talk); added(talk, m);
    S.unanswered = [{ text, by: who }];              // ほかの SNS の人が、続けて話せるように
  }
  await p.ended;
  S.lastJoin = S.lastVoice = now(); if (!p.silent) quiet();
}
/** 英語は、端末に入っている声で読む（文を外へ送って読ませる声は使わない） */
function voiceEn(kind) {
  const all = (self.speechSynthesis?.getVoices() ?? []).filter((v) => v.localService && /^en/i.test(v.lang)).sort((a, b) => /^en.US/i.test(b.lang) - /^en.US/i.test(a.lang));
  const man = /\b(male|man|aaron|alex|daniel|david|fred|gordon|guy|james|mark|nathan|oliver|reed|rishi|ryan|thomas|tom)\b/i;
  return kind[0] === "m" ? all.find((v) => man.test(v.name)) ?? all[0] : all.find((v) => /\b(samantha|ava|allison|karen|moira|zira|aria|jenny|female|woman)\b/i.test(v.name)) ?? all.find((v) => !man.test(v.name)) ?? all[0];
}
self.speechSynthesis?.getVoices();                   // 声の一覧は、1度たずねておくと届く
function sayEn({ words, kind }) {
  const v = voiceEn(kind);
  stopSound();
  if (!v) return { silent: true, ended: sleep(1200) };
  const u = new SpeechSynthesisUtterance(words), s = { stop: () => speechSynthesis.cancel() };
  u.voice = v; u.lang = v.lang; u.pitch = { f: 1.05, f2: 0.85, m: 0.95, m2: 1.2 }[kind] ?? 1;
  sound = s; soundIsPet = false;
  return { ended: new Promise((r) => { const end = () => { if (sound === s) { sound = null; soundEnds = now(); } r(); }; u.onend = u.onerror = end; setTimeout(end, 4000 + words.length * 130); speechSynthesis.speak(u); }) };
}

// ───────────── ラップ解説 ─────────────
/** ラップの声は日本語だけなので、日本語の会話のときに出す */
const canRap = () => !english() && page.kind === "talk" && saidOf(page.talk).filter((m) => isJa(m.text)).length >= 2 && !S.recording && !S.pending && !S.composing && !S.rapping && !S.choosing && !sound;
async function startRap() {
  if (!canRap()) return;
  const t = page.talk, said = saidOf(t);
  S.composing = true;
  openAudio().catch(() => {});                       // 音を出す許可は、ボタンを押した直後にもらう
  say(T`ラップを作っています…`, [], 90);
  try {
    let rap = t.rap?.v === RAP_VERSION && t.rap.count === said.length ? t.rap : null;
    if (!rap && AI.state === "ready") try {
      const some = said.slice(-60), off = said.length - some.length, r = await AI.rap(some.map((m) => `${m.name}: ${m.text}`));
      rap = { mood: r.mood, lines: r.mood === "grave" ? [] : r.lines.map(([s, i]) => [s, i + off]) };
    } catch { /* うまく作れなければ、決まった形の歌詞にする */ }
    rap ??= rapWords(said);
    if (rap.mood === "grave") { say(T`大切な話のようなので、今回はラップをお休みします。`); return; }
    const song = await voicer.ask("rap", { lines: rap.lines.map(([s]) => s), fight: rap.mood === "fight", cries: { cat: rapCry("cat"), dog: rapCry("dog") } });
    t.rap = { v: RAP_VERSION, mood: rap.mood, count: said.length, lines: rap.lines }; saveTalk(t);
    quiet();
    if (page.kind === "talk" && page.talk === t && !S.recording) await playRap(t, rap, said, song);
  } catch (e) { say(T`ラップを作れませんでした（${e.message}）`, [], 20); }
  finally { S.composing = false; refresh(); }
}
/** ラップに入れる鳴き声。登録した犬や猫がいれば、その声にする */
function rapCry(pet) {
  const own = Object.values(voices).filter((v) => v.pet === pet && !v.house && criesOf(v).length), c = pickCry(own[0] ?? { house: true, pet }, true);
  return c ? { audio: Float32Array.from(c.pcm, (v) => v / 32767), rate: c.rate } : null;
}
/** 吹き出しを大きくしたとき、画面の端で切れない大きさと位置にする */
function fit(e) {
  const b = e.querySelector(".bub"), line = e.querySelector(".line").getBoundingClientRect(), page = $("main").getBoundingClientRect(), mine = e.classList.contains("mine");
  const left = mine ? page.left + 10 : line.left - 12, right = page.right - 10, w = b.offsetWidth, z = Math.min(1.15, Math.max(1, (right - left) / w));
  e.style.setProperty("--z", z.toFixed(3));
  e.style.setProperty("--dx", (mine ? Math.max(0, left + w * z - line.right) : Math.min(0, right - line.left - w * z)).toFixed(1) + "px");
}
/** 文1・文2・鳴き声・文3・文4 の順に、歌に合わせて見せる */
async function playRap(t, rap, said, song) {
  const turns = [...rap.lines.slice(0, 2), ["🐱 ニャー　🐶 ワン ワン", -1], ...rap.lines.slice(2)], words = turns.map(([s, i]) => el(i < 0 ? "b.paws" : "b", {}, s)), key = {};
  const p = await play(song);
  S.rapping = key;
  sheet(el("div.lyrics", {}, el("span.small", {}, rap.mood === "fight" ? T`けんか実況ラップ` : T`ラップ解説`), words), el("div.row.mid", {}, btn(T`止める`, stopRap, "plain.s")));
  let shown = -1;
  const step = () => {
    if (S.rapping !== key) return;
    const at = p.time(), i = song.cues.filter((c) => at >= c - 0.12).length - 1;      // 歌い出しの少し前に、動き始める
    if (i >= 0) {
      const e = rows.get(said[turns[i][1]]);
      if (i !== shown) {
        shown = i;
        words.forEach((w, k) => w.classList.toggle("on", k === i));
        document.querySelectorAll(".m.sing").forEach((o) => o !== e && o.classList.remove("sing", "big"));
        if (e) { fit(e); e.classList.add("sing"); }
        if (e) { const m = $("main"); m.scrollTo({ top: e.offsetTop - (m.clientHeight - e.offsetHeight) / 2, behavior: "smooth" }); }
      }
      e?.classList.toggle("big", Math.floor((Math.max(0, at) / song.beat) * 2) % 2 === 0);
    }
    requestAnimationFrame(step);
  };
  step();
  await p.ended;
  if (S.rapping === key) stopRap();
}
function stopRap() {
  if (!S.rapping) return;
  S.rapping = null; stopSound(); closeSheet();
  document.querySelectorAll(".m.sing").forEach((o) => o.classList.remove("sing", "big"));
}

// ───────────── スクショ ─────────────
const FONT = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Yu Gothic UI", "Yu Gothic", Meiryo, sans-serif';
const loadImage = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
/** 発言を、画面と同じ見た目の画像にする */
async function picture(t, messages) {
  const W = 640, fs = 24, cv = document.createElement("canvas"), g = cv.getContext("2d"), font = (px, w = 400) => { g.font = `${w} ${px}px ${FONT}`; };
  const photos = new Map();
  for (const m of messages) { const k = faceKey(m); if (faces[k] && !photos.has(k)) photos.set(k, await loadImage(faces[k])); }
  const wrap = (s, px, max) => {
    font(px);
    const out = [];
    for (const para of s.split("\n")) {
      let l = "";
      for (const w of para.match(/[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Hangul}\p{N}'’_.,!?-]+|\p{Extended_Pictographic}[\ufe0f\u200d\p{Extended_Pictographic}]*|./gu) ?? [""]) {
        if (l && g.measureText(l + w).width > max && !/^[、。，．,.!?！？）」』】〉》・ー…ぁぃぅぇぉっゃゅょァィゥェォッャュョ々]/.test(w)) { out.push(l); l = w === " " ? "" : w; } else l += w;
      }
      out.push(l);
    }
    return out;
  };
  const items = [];
  let y = 84, d = "";
  for (const m of messages) {
    const it = { m, mine: m.color === MINE && !m.kind, c: color(m.color) };
    if (day(m.time) !== d) { d = day(m.time); it.day = d; it.dayY = y + 6; y += 44; }
    it.emo = isPet(m) ? PETS[m.pet][1] : m.kind ? "" : pickEmoji(m.text);
    font(26);
    const max = W - 16 - 72 - 34 - (it.emo ? Math.max(48, g.measureText(it.emo).width + 7) : 48);      // 絵文字の場所を空けておく
    it.text = wrap(m.text, fs, max);
    font(fs); it.w = Math.max(...it.text.map((s) => g.measureText(s).width)); font(15);
    if (footOf(m)) it.w = Math.max(it.w, g.measureText(footOf(m)).width);
    it.nameY = y + 14; it.y = y + 28; it.h = 22 + it.text.length * 35 + (footOf(m) ? 24 : 0);
    y = it.y + it.h + (m.liked ? 30 : 20); items.push(it);
  }
  const H = y + 10, k = Math.min(2, 15000 / H, Math.sqrt(16e6 / (W * H)));
  cv.width = Math.round(W * k); cv.height = Math.round(H * k); g.scale(k, k);
  g.fillStyle = "#f1f4f9"; g.fillRect(0, 0, W, H);
  g.textBaseline = "middle";
  g.fillStyle = "#161b24"; font(23, 700); let title = heading(t); while (g.measureText(title).width > W - 40) title = title.slice(0, -2) + "…"; g.fillText(title, 20, 32);
  g.fillStyle = "#667080"; font(15); g.fillText(whenOf(t), 20, 62);
  for (const it of items) {
    const { m, mine, c } = it, w = it.w + 34, x = mine ? W - 16 - w : 72;
    if (it.day) { font(15); const dw = g.measureText(it.day).width + 30; g.fillStyle = "#dce4ee"; g.beginPath(); g.roundRect((W - dw) / 2, it.dayY, dw, 28, 14); g.fill(); g.fillStyle = "#4a5568"; g.fillText(it.day, (W - dw) / 2 + 15, it.dayY + 15); }
    const who = whoOf(m), time = clock(m.time);
    font(15); const nw = g.measureText(who).width, tw = g.measureText(time).width, nx = mine ? W - 20 - tw - 8 - nw : 76;
    g.fillStyle = c[2]; g.fillText(who, nx, it.nameY); g.fillStyle = "#667080"; g.fillText(time, nx + nw + 8, it.nameY);
    if (!mine) {
      const im = photos.get(faceKey(m));
      g.save(); g.beginPath(); g.arc(39, it.y + 13, 23, 0, 7); g.fillStyle = m.guest && !m.pet ? "#fff" : c[1]; g.fill(); g.clip(); if (m.guest && !m.pet) { g.strokeStyle = c[1]; g.lineWidth = 5; g.stroke(); }
      if (im) g.drawImage(im, 16, it.y - 10, 46, 46); else { g.fillStyle = m.guest ? c[1] : "#fff"; font(m.pet ? 26 : 20); g.textAlign = "center"; g.fillText(m.pet ? PETS[m.pet][1] : m.guest ? m.guest : [...callName(m.name)][0]?.toUpperCase() ?? "?", 39, it.y + 14); g.textAlign = "left"; }
      g.restore();
    }
    g.fillStyle = m.guest ? "#fff" : c[0]; g.beginPath(); g.roundRect(x, it.y, w, it.h, mine ? [20, 5, 20, 20] : [5, 20, 20, 20]); g.fill();
    if (m.guest) { g.save(); g.clip(); g.strokeStyle = c[1]; g.lineWidth = 4; g.stroke(); g.restore(); }
    let ty = it.y + 11 + 17.5;
    g.fillStyle = "#161b24"; font(fs); for (const s of it.text) { g.fillText(s, x + 17, ty); ty += 35; }
    if (footOf(m)) { g.fillStyle = "#667080"; font(15); g.fillText(footOf(m), x + 17, it.y + it.h - 20); }
    if (it.emo) { font(26); const ew = g.measureText(it.emo).width; g.fillStyle = "#161b24"; g.fillText(it.emo, mine ? x - 7 - ew : x + w + 7, it.y + it.h - 19); }
    if (m.liked) { const hx = mine ? x + 16 : x + w - 52; g.fillStyle = "#fff"; g.beginPath(); g.roundRect(hx, it.y + it.h - 12, 36, 25, 12.5); g.fill(); g.save(); g.translate(hx + 9, it.y + it.h - 8.5); g.scale(0.75, 0.75); g.fillStyle = "#e8365d"; g.fill(new Path2D(HEART)); g.restore(); }
  }
  return new Promise((ok) => cv.toBlob(ok, "image/png"));
}
async function screenshot(all) {
  const t = page.talk;
  if (page.kind !== "talk" || !t.messages.length) return;
  let list = t.messages;
  if (!all) { const box = $("main").getBoundingClientRect(); const seen = t.messages.filter((m) => { const r = rows.get(m)?.querySelector(".bub").getBoundingClientRect(); return r && r.bottom > box.top + 12 && r.top < box.bottom - 12; }); screenshot.seen = seen.length ? seen : t.messages.slice(-5); list = screenshot.seen; }
  const cut = list.length > 150;
  if (cut) list = list.slice(-150);                  // 長すぎる画像は、開けない端末がある
  const blob = await picture(t, list);
  if (!blob) { say(T`画像を作れませんでした。`); return; }
  const s = new Date(), file = new File([blob], T`ポチたま会話_${s.getFullYear()}${two(s.getMonth() + 1)}${two(s.getDate())}_${two(s.getHours())}${two(s.getMinutes())}${two(s.getSeconds())}.png`, { type: "image/png" });
  const url = URL.createObjectURL(blob), note = el("p.small", {}, cut ? T`新しいほうの150件を画像にしました。送り先を選んでください。` : T`送り先を選んでください。`), text = T`${heading(t)}（${day(t.messages[0].time)}）`;
  const save = () => el("a", { href: url, download: file.name }).click();
  const copy = async () => { try { await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); return true; } catch { return false; } };
  const share = async () => { try { await navigator.share({ files: [file], text }); } catch (e) { if (e.name !== "AbortError") note.textContent = T`送れませんでした。「保存」してから、X や LINE で画像を選んでください。`; } };
  const toX = async () => { const w = window.open(`https://x.com/intent/tweet?text=${encodeURIComponent(heading(t))}`, "_blank", "noopener"), ok = await copy(); if (!ok) save(); note.textContent = ok ? T`画像をコピーしました。開いた X の画面で貼り付け（Ctrl+V）てください。` : T`画像を保存しました。開いた X の画面で選んでください。`; return w; };
  const toLine = async () => { const ok = await copy(); if (!ok) save(); note.textContent = ok ? T`画像をコピーしました。LINE のトークで貼り付け（Ctrl+V）てください。` : T`画像を保存しました。LINE のトークで選んでください。`; };
  const direct = PHONE && navigator.canShare?.({ files: [file] });
  sheet(el("div.shot", {}, el("img", { src: url, alt: T`できた画像` }), el("div", {}, el("h2", {}, T`画像ができました`), note)),
    el("div.icons", {}, direct ? icon("post", "X・LINE", share) : [icon("post", T`X に送る`, toX), icon("chat", "LINE", toLine)], icon("copy", T`コピー`, async () => { note.textContent = (await copy()) ? T`画像をコピーしました。` : T`このブラウザではコピーできません。「保存」を使ってください。`; }), icon("save", T`保存`, save)),
    el("div.row.mid", { style: "margin-top:14px" }, btn(all ? T`見えているところだけ` : T`会話をぜんぶ`, () => { closeSheet(); if (all) requestAnimationFrame(() => screenshot(false)); else screenshot(true); }, "plain.s"), btn(T`閉じる`, closeSheet, "plain.s")));
  onSheetClose = () => setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// ───────────── 設定 ─────────────
let note = "";
function person(name, key, n, sub, onclick, pet) { return el("button.person", { onclick }, face(name, key, n, pet), el("b", {}, name), sub ? el("span.small", {}, sub) : ""); }
const plusMark = () => svg('<path d="M12 5v14M5 12h14" stroke="#2f66dd" stroke-width="1.8" stroke-linecap="round"/>', 24, 'style="width:.62em; height:.62em"');
const plus = (onclick) => el("button.person", { onclick }, el("span.face.add", {}, plusMark()), el("b", {}, T`追加`));
const showFav = () => { if (page.kind === "fav") drawFav(); else if (page.kind === "talk") drawPets(); else draw(); };
const set = (...k) => el("section.set", {}, ...k);
function fill(box) {
  const m = $("main"), top = m.scrollTop, was = m.dataset.page === page.kind;
  m.replaceChildren(...box); m.dataset.page = page.kind; m.scrollTop = was ? top : 0;
}
/** ★ お気に入り: 登録した声・動物・SNS の人を、1か所にまとめる */
function drawFav() {
  $("head").replaceChildren(round("back", T`戻る`, () => history.back()), el("div.names", {}, el("h1", {}, T`★ お気に入り`)), shareButton());
  const all = Object.entries(voices), wait = [[15, T`15秒`], [30, T`30秒`], [60, T`1分`], [180, T`3分`], [0, T`話さない`]];
  const tile = (mark, text, onclick) => el("button.person", { onclick }, el("span.face.add", {}, mark), el("b", {}, text));
  fill([
    note ? el("p.small", { id: "note", style: "margin-bottom:14px" }, note) : "",
    set(el("h2", {}, T`人の声`), el("p.small", {}, T`登録した声で、だれが話したかを見分けます。フリーモードの発言を長押ししても登録できます。`),
      el("div.people", {}, all.filter(([, v]) => !v.pet).map(([n, v]) => person(n, n, v.color, v.color === MINE ? T`自分` : "", () => editPerson(n))), tile(plusMark(), T`声を登録`, () => addVoice()))),
    set(el("h2", {}, T`動物`), el("p.small", {}, T`返事や質問に、声で答えます。静かなときは、小さく鳴きます。`),
      el("div.people", {}, all.filter(([, v]) => v.pet).sort(([, a], [, b]) => (b.house ? 1 : 0) - (a.house ? 1 : 0)).map(([n, v]) => person(petShown(n, v.house), n, v.color, v.join ? T`参加中` : "", () => editPet(n), v.pet)), tile(plusMark(), T`動物を登録`, () => addVoice("dog")))),
    set(el("h2", {}, T`X・SNS の人`), el("p.small", {}, T`その場にいなくても、投稿の言葉で会話に加わります。食べ物の話になったら、食べ物の投稿から一言、という具合です。録音中に新しい投稿があれば、そのまま話します（X を除く）。`),
      el("div.people", {}, xPeople.map((p) => person(p.name, `@${p.user}`, WHITE, p.join ? T`参加中` : SERVICES[p.service].name, () => editSns(p))), tile(el("span", { style: "font-size:.42em; margin:0; font-weight:700" }, "X"), T`X から登録`, () => addSns("x")), tile(plusMark(), T`ほかの SNS`, () => addSns("bluesky"))),
      xPeople.length ? [el("p.small", {}, T`会話が止まったら、話し始めるまで`), el("div.row", { style: "margin:8px 0 12px" }, wait.map(([s, t]) => btn(t, () => { config.topicWait = s; saveConfig(); drawFav(); }, config.topicWait === s ? "s" : "plain.s"))),
        el("div.row", {}, btn(T`話さない言葉`, () => askText(T`話さない言葉（この言葉を含む投稿は話しません）`, config.avoid.join(T`、`), (v) => { config.avoid = v.split(/[、,\s]+/).filter(Boolean); saveConfig(); }), "plain.s"))] : ""),
  ].filter(Boolean));
}
function drawSettings() {
  $("head").replaceChildren(round("back", T`戻る`, () => history.back()), el("div.names", {}, el("h1", {}, T`設定`)), shareButton());
  fill([
    set(el("h2", {}, T`言葉`), el("p.small", {}, T`画面の文字と、聞き取る言葉を切り替えます。`), el("div.row", { style: "margin-top:10px" }, [["ja", "日本語"], ["en", "English"]].map(([k, v]) => btn(v, () => setLang(k), config.ui === k ? "s" : "plain.s")))),
    set(el("h2", {}, T`聞き取り`), el("p.small", {}, T`「くわしい」は漢字の間違いが減りますが、部品が大きく（約282MB）、文字になるまでに時間がかかります。パソコン向きです。`),
      el("div.row", { style: "margin-top:10px" }, Object.entries(SIZES).map(([k, v]) => btn(v, () => setSize(k), config.size === k ? "s" : "plain.s"))),
      el("p.small", { style: "margin-top:8px" }, { ready: T`使えます。`, loading: T`準備しています…`, need: T`まだ準備していません。`, failed: T`準備できませんでした。${S.error ?? ""}`, check: "" }[S.mode]), S.mode === "need" || S.mode === "failed" ? btn(T`準備する`, () => { prepare(); go({ kind: "home" }); }, "s") : ""),
    set(el("h2", {}, T`文章の AI`),
      el("p.small", {}, { ready: T`使えます。前後の会話からの直し、題名、ラップの歌詞に使います。`, empty: T`準備すると、漢字の直し・題名・歌詞が良くなります。Chrome が約4GBの部品を受け取ります（空き容量が22GB以上必要です）。`,
        none: T`この端末では使えません。なくても、直し・題名・ラップは動きます。` }[AI.state]), AI.state === "empty" ? btn(T`準備する`, async () => { try { say(T`AI の部品を受け取っています…`, [], 600); await AI.pull((v) => say(T`AI の部品を受け取っています… ${Math.round(v * 100)}%`, [], 600)); say(T`AI が使えるようになりました。`); } catch (e) { say(T`AI を準備できませんでした（${e.message}）`, [], 20); } drawSettings(); }, "s") : ""),
    set(el("h2", {}, T`記録の持ち運び`), el("p.small", {}, T`記録は、このブラウザの中だけにあります。機種を変えるときや、念のための控えに使います。書き出したファイルには、会話と声の特徴が入っています。`),
      el("div.row", { style: "margin-top:10px" }, btn(T`書き出す`, exportAll, "plain.s"), btn(T`読み込む`, importAll, "plain.s"))),
    set(el("h2", {}, T`このアプリについて`), el("p.small", {}, T`声の聞き取り・話した人の判別・声づくりは、すべてこの端末の中で行います。会話の音や文字を、外へ送りません。`),
      el("p.small", { style: "margin-top:8px" }, T`SNS の人を登録したときだけ、その人の公開の投稿を読むために、Bluesky・mastodon.social・misskey.io のうち選んだサービスの、無料の公式の窓口につなぎます。会話に入れている間は、録音中と会話の画面を開いている間だけ、1分ごとに新しい投稿がないか確かめます。`),
      el("p.small", { style: "margin-top:8px" }, T`使っているもの: ポチの声（plingativator さんの「dogbarks.wav」、CC BY 3.0、低く加工）、たまの声（CC0）、Whisper（MIT）、WeSpeaker の話者モデル（CC BY 4.0、VoxCeleb で学習）、CED-Tiny（鳴き声の聞き分け、Apache 2.0）、ONNX Runtime Web（MIT）、Open JTalk・hts_engine_API（修正 BSD）、声「Mei」「nitech_jp_atr503_m001」（CC BY 3.0）。くわしくは `, el("a", { href: "LICENSES.txt", target: "_blank", rel: "noopener" }, "LICENSES"), T`。　（版 ${VERSION}）`)),
  ]);
}

// ───────────── 共有・ホーム画面に追加 ─────────────
const shareButton = () => round("share", T`共有`, shareApp);
let installer = null;                                // 「ホーム画面に追加」を、アプリから出せるブラウザが渡してくれるもの
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installer = e; });
addEventListener("appinstalled", () => { installer = null; });
const installed = () => matchMedia("(display-mode: standalone)").matches || !!navigator.standalone;
/** このアプリのリンクを送る。会話の画面では、会話の画像も送れる */
function shareApp() {
  const url = new URL("./", location.href).href, text = T`会話を吹き出しで残せるアプリ「ポチたま会話」`, info = el("p.small", { "aria-live": "polite", style: "margin-top:4px" }, T`このアプリのリンクを送ります。会話の内容は送りません。`);
  const open = (u) => window.open(u, "_blank", "noopener"), q = encodeURIComponent;
  const canSend = page.kind === "talk" && page.talk.messages.length;
  sheet(el("h2", {}, T`共有`), info,
    el("div.icons.share", { style: "margin-top:16px" }, icon("chat", "LINE", () => open(`https://social-plugins.line.me/lineit/share?url=${q(url)}&text=${q(text)}`)), icon("post", "X", () => open(`https://x.com/intent/tweet?text=${q(text)}&url=${q(url)}`)),
      icon("copy", T`コピー`, async () => { try { await navigator.clipboard.writeText(url); info.textContent = T`リンクをコピーしました。`; } catch { info.textContent = url; } }),
      navigator.share ? icon("share", T`ほか`, () => navigator.share({ title: T`ポチたま会話`, text, url }).catch(() => {})) : "",
      installed() ? "" : icon("home", T`ホームに追加`, addHome)),
    canSend ? el("div.row.mid", { style: "margin-top:16px" }, btn(T`この会話を画像で送る`, () => { closeSheet(); requestAnimationFrame(() => screenshot(false)); }, "plain.s")) : "",
    el("div.row.end", {}, btn(T`閉じる`, closeSheet, "plain")));
}
/** ホーム画面に追加する。アプリから出せないブラウザでは、やり方を案内する */
async function addHome() {
  if (installer) { const e = installer; installer = null; closeSheet(); await e.prompt().catch(() => {}); return; }
  const ua = navigator.userAgent, apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), inside = /\bLine\/|FBAN|FBAV|Instagram|Twitter/i.test(ua);
  const steps = inside ? [T`この画面は、LINE や X などのアプリの中で開いています。ここからは追加できません。`, apple ? T`リンクをコピーして、Safari で開いてください。` : T`リンクをコピーして、Chrome で開いてください。`]
    : apple ? [T`ブラウザの共有ボタン（□に↑の印）を押します。見当たらないときは「…」の中にあります。`, T`下へ送って「ホーム画面に追加」を選びます。`, T`右上の「追加」を押します。`]
    : PHONE ? [T`ブラウザの右上の「︙」を押します。`, T`「ホーム画面に追加」を選びます。`] : [T`アドレス欄の右はしにある、インストールの印を押します。`, T`見当たらないときは、ブラウザのメニューから「アプリをインストール」を選びます。`];
  sheet(el("h2", {}, T`ホーム画面に追加`), el("ol.steps", {}, steps.map((s) => el("li", {}, s))),
    apple && !inside && (talks.length || enrolled() || xPeople.length) ? el("p.small", {}, T`iPhone では、ホーム画面のアプリと Safari の記録は別々です。いまの会話や登録を移すには、先に「設定」の「書き出す」で控えを作り、ホーム画面のアプリの「設定」で「読み込む」を押してください。`) : "",
    el("div.row.end", {}, inside ? btn(T`リンクをコピー`, () => navigator.clipboard.writeText(new URL("./", location.href).href).then(() => { closeSheet(); say(T`リンクをコピーしました。`); }, () => {}), "plain") : "", btn(T`閉じる`, closeSheet, "plain")));
}
async function setSize(k) {
  if (k === config.size && S.mode !== "failed") return;
  if (S.recording || S.pending) { say(T`録音と文字起こしが終わってから変えてください。`); return; }
  config.size = k; saveConfig(); engine.stop(); S.mode = "check"; draw();
  await check();
  if (S.mode === "need") { go({ kind: "home" }); }
}
const freeColor = (name) => {                        // 青は Grok に取っておき、ほかの人には最後に回す
  if (/^(grok|グロック)$/i.test(name)) return BLUE;
  const used = Object.values(voices).filter((v) => !v.house).map((v) => v.color), n = (c) => used.filter((u) => u === c).length;
  return [2, 3, 4, 5, BLUE].reduce((a, b) => (n(b) < n(a) ? b : a));
};
const saveVoices = () => kvPut("voices", voices), saveFaces = () => kvPut("faces", faces), saveSns = () => kvPut("x", xPeople);
/** 自分は1人だけ。前の「自分」は左側に移す */
function setMine(name, mine) {
  if (mine) for (const [n, v] of Object.entries(voices)) if (v.color === MINE && n !== name) v.color = freeColor(n);
  voices[name].color = mine ? MINE : voices[name].color === MINE ? freeColor(name) : voices[name].color;
}

/** 声の登録のはじめ。「声を登録」を押すと、すぐ録音が始まる（名前は録れたあとで入れる） */
function addVoice(pet = "") {
  if (S.recording) { say(T`録音を止めてから登録してください。`); return; }
  if (S.mode !== "ready") { tell(T`先に準備をしてください`, T`一覧の画面の「準備する」を押すと、声を登録できるようになります。`, [["OK", "", () => go({ kind: "home" })]]); return; }
  const pick = (k, text) => el(`button.pick${pet === k || (k === "dog" && text === T`🐾 動物` && pet) ? ".on" : ""}`, { onclick: () => addVoice(k) }, text);
  sheet(el("h2", {}, T`★ だれの声をお気に入りにしますか？`), el("div.picks", {}, pick("", T`🙂 人`), pick("dog", T`🐾 動物`)),
    pet && el("div.picks.sub", {}, Object.entries(PETS).map(([k, [name, mark]]) => pick(k, `${mark} ${k === "other" ? T`ほか` : name}`))),
    el("p.small", { style: "margin:12px 0" }, pet ? T`押すと、すぐ録音が始まります。鳴くと自動で拾います。撮ってある動画からも選べます。名前は、そのあとで入れます。` : T`押すと、すぐ録音が始まります。${ENROLL_SEC}秒ほど話してください。名前は、そのあとで入れます。`),
    el("button.b.wide", { onclick: () => (pet ? enrollPet({ pet }) : enroll({})) }, T`声を登録`),
    el("div.row.end", {}, pet ? btn(T`動画・音声から`, () => petFromFile({ pet }), "plain") : "", btn(T`やめる`, closeSheet, "plain")));
}

/** 話し声だけを集め、十分にたまったら名前を入れてもらう。d.name があれば録り直し */
async function enroll(d) {
  const again = !!d.name, n = again ? voices[d.name].color : BLUE, ring = el("div.ring", {}, again ? face(d.name, d.name, n) : el("span.face", { style: `background:${color(BLUE)[1]}` }, el("span", {}, "🎤")));
  const words = el("h2", { style: "text-align:center" }, T`どうぞ話してください`), under = el("p.small", { style: "text-align:center" }, T`声が${ENROLL_SEC}秒ぶん集まると、自動で次に進みます`);
  const paint = (p) => { ring.style.background = `conic-gradient(${color(n)[1]} ${Math.min(1, p) * 360}deg, #e3e8f0 0)`; };
  let mic = null, over = false;
  paint(0);
  sheet(ring, words, under, el("div.row.mid", { style: "margin-top:14px" }, btn(T`やめる`, () => { closeSheet(); tellNote(T`登録をやめました。`); }, "plain")));
  onSheetClose = () => { over = true; mic?.close(); };
  try {
    const loud = new Loudness(), kept = [], began = now();
    let hold = 0;
    await new Promise((ok, ng) => {
      openMic((block) => {
        hold = loud.test(rms(block)) ? Math.round(0.3 / BLOCK) : hold - 1;
        if (hold > 0) kept.push(block);
        paint((kept.length * BLOCK) / ENROLL_SEC);
        if (kept.length * BLOCK >= ENROLL_SEC) ok();
        else if (now() - began > ENROLL_LIMIT) ng(new Error(T`声があまり聞こえませんでした。マイクに近づいて、もう一度お試しください。`));
      }, () => ng(new Error(T`マイクが使えなくなりました。`))).then((m) => { mic = m; if (over) m.close(); }, ng);
    });
    if (over) return;
    onSheetClose = null; mic.close();
    words.textContent = T`声を覚えています…`; under.textContent = "";
    d.vec = await engine.ask("voice", { audio: to16k(glue(kept), mic.rate) });
    if (again) { voices[d.name].vec = d.vec; await saveVoices(); closeSheet(); tellNote(T`★「${d.name}」の声を録り直しました。`); return; }
    const twin = Object.entries(voices).filter(([, v]) => !v.pet).map(([k, v]) => [k, v.vec.reduce((s, e, i) => s + e * d.vec[i], 0)]).sort((x, y) => y[1] - x[1])[0];
    d.twin = twin?.[1] > 0.6 ? twin[0] : ""; d.on = !Object.values(voices).some((v) => v.color === MINE);
    nameVoice(d);
  } catch (e) {
    mic?.close();
    if (over) return;
    onSheetClose = null;
    tell(T`登録できませんでした`, e.message, [[T`やめる`, "plain", null], [T`もう一度`, "", () => enroll(d)]]);
  }
}

/** 録れたあとに、名前とアイコンを決める */
function nameVoice(d) {
  const [kind, mark] = PETS[d.pet] ?? [], name = el("input", { type: "text", value: d.name ?? "", placeholder: d.pet ? { dog: T`例: チロ`, cat: T`例: ミケ`, bird: T`例: ピーちゃん` }[d.pet] ?? T`名前` : d.on ? T`例: わたし` : T`例: Grok`, maxLength: 20, "aria-label": T`名前` });
  const sw = toggle(d.pet ? T`会話に入る` : T`自分（右側に緑で表示）`, d.on, (on) => { d.on = on; }), warn = el("p.small", { style: "color:#c02347" });
  const pic = el("button.person", { onclick: () => { d.name = name.value; pickImage((im) => { d.image = im ?? d.image; nameVoice(d); }); } });
  pic.append(d.image ? el("span.face", { style: `background-image:url(${d.image})` }) : el("span.face.add", { style: "background:var(--field)" }, d.pet ? el("span", { style: "font-size:.5em; margin:0" }, mark) : plusMark()), el("span.small", {}, T`アイコン`));
  const done = () => {
    const n = name.value.trim();
    if (!n) { warn.textContent = T`名前を入れてください。`; name.focus(); return; }
    if (voices[n]) { warn.textContent = T`同じ名前がすでにあります。別の名前にしてください。`; return; }
    voices[n] = d.pet ? { pet: d.pet, vec: d.vec, cries: d.cries, join: d.on, color: freeColor(n) } : { vec: d.vec, color: freeColor(n) };
    if (!d.pet) setMine(n, d.on);
    if (d.image) { faces[n] = d.image; saveFaces(); }
    saveVoices(); navigator.storage?.persist?.().catch(() => {});
    if (d.pet) engine.ask("tagger").catch(() => {});
    closeSheet();
    if (d.guest) adopt(d.talk, d.guest, n);
    tellNote(T`★「${n}」をお気に入りに登録しました。${d.pet && d.on ? T`録音中に、返事や質問に声で答えます。静かなときは、小さく鳴きます。` : T`続けて追加できます。`}`);
  };
  name.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) done(); };
  const others = d.guest && !d.pet ? Object.entries(voices).filter(([, v]) => !v.pet).map(([n]) => n) : [];
  sheet(el("h2", {}, d.guest ? T`★ お気に入りに登録` : d.pet ? T`${kind}の声が録れました` : T`声が録れました`), el("p.small", {}, d.guest ? T`「${d.was}」の声に、名前を付けます。この会話の「${d.was}」の発言も、その名前に変わります。${d.short ? T`まだ声が短いので、聞き分けを間違えるかもしれません。あとで「お気に入り」から録り直せます。` : ""}` : d.twin ? T`「${d.twin}」と声が似ています。同じ人なら「やめる」を押してください。` : T`名前を入れて、★お気に入りに登録します。`),
    d.clip && !S.recording ? el("div.row", { style: "margin-top:10px" }, btn(T`▶ この声を聞く`, () => play({ audio: Float32Array.from(d.clip, (v) => v / 32767), rate: 16000 }).catch(() => {}), "plain.s")) : "",
    el("div.row", { style: "flex-wrap:nowrap; align-items:flex-start; margin-top:12px" }, pic, el("div", { style: "flex:1; min-width:0" }, name, warn)), sw,
    others.length ? el("div.row", { style: "margin-top:8px" }, el("span.small", {}, T`登録してある人なら`), others.map((n) => btn(`★ ${n}`, () => {      // 別の人として聞こえていただけなら、その人の声に足す
      const v = voices[n], sum = v.vec.map((e, i) => e * 0.6 + d.vec[i] * 0.4), len = Math.hypot(...sum) || 1;
      v.vec = sum.map((e) => e / len); saveVoices(); closeSheet(); adopt(d.talk, d.guest, n); say(T`「${d.was}」を「${n}」にしました。`);
    }, "plain.s"))) : "",
    el("div.row.end", {}, btn(T`やめる`, () => { closeSheet(); tellNote(T`登録をやめました。`); }, "plain"), btn(T`★ 登録`, done)));
  if (!PHONE) name.focus();
}

// ───────────── 動物の声 ─────────────
const MAX_CRIES = 5;
/** 録った鳴き声の大きさをそろえ、前後をなめらかにして残す */
function keepCry(raw, rate) {
  let top = 1e-4;
  for (const v of raw) top = Math.max(top, Math.abs(v));
  const fade = Math.round(rate * 0.012), n = Math.min(raw.length, rate * 4);
  return Int16Array.from({ length: n }, (_, i) => Math.max(-1, Math.min(1, (raw[i] / top) * 0.85 * Math.min(1, i / fade, (n - 1 - i) / fade))) * 32767);
}
const playCry = async (c, speed = 1, gain = 1) => play({ audio: Float32Array.from(c.pcm, (v) => v / 32767), rate: c.rate, speed, gain, pet: true });

/** 拾った鳴き声の一覧。聞いて確かめ、使うものを選ぶ */
function cryList(d, items, after) {
  const box = el("div.cries"), ok = btn(T`決定`, () => after());
  const draw = () => {
    box.replaceChildren(...items.map((c, i) => el("div.cry", {}, el("button.round", { "aria-label": T`${i + 1}つめを聞く`, onclick: () => playCry(c).catch(() => {}) }, svg('<path d="M8 5v14l11-7z" fill="#2f66dd"/>')),
      el("div", {}, el("b", {}, c.known || c.use ? c.text : T`この音`), c.known ? "" : el("span.small", {}, T`${PETS[d.pet][0]}の声に聞こえませんでした`)), toggle(T`使う`, c.use, (on) => { c.use = on; draw(); }))));
    ok.disabled = !items.some((o) => o.use);
  };
  draw();
  return { box, ok, draw };
}
const finishPet = async (d, items) => {
  const used = items.filter((c) => c.use).slice(-MAX_CRIES);
  d.cries = used.map(({ rate, pcm, text }) => ({ rate, pcm, text }));
  const sum = used[0].vec.map((_, i) => used.reduce((s, c) => s + c.vec[i], 0)), len = Math.hypot(...sum) || 1;
  d.vec = sum.map((v) => v / len);
  if (d.name) { Object.assign(voices[d.name], { cries: d.cries, vec: d.vec }); await saveVoices(); closeSheet(); tellNote(T`★「${d.name}」の声を録り直しました。`); return; }
  d.on = true; nameVoice(d);
};
async function hearCry(d, u) {
  const r = await engine.ask("cry", { audio: u.audio, kind: d.pet });
  return { ...r, rate: u.rate, pcm: keepCry(u.raw, u.rate), use: r.known };
}

/** 鳴くのを待って、鳴き声を拾う */
async function enrollPet(d) {
  const items = [], bars = el("span.bars", {}, ...Array.from({ length: 5 }, () => el("i"))), levels = [0, 0, 0, 0, 0];
  const title = el("h2", { style: "text-align:center" }, T`${PETS[d.pet][1]} 鳴くのを待っています`), under = el("p.small", { style: "text-align:center", "aria-live": "polite" }, T`鳴いたら自動で拾います。いくつか録ると、いろいろ鳴きます。`);
  let mic = null, over = false;
  const stop = () => { over = true; mic?.close(); };
  const list = cryList(d, items, () => { onSheetClose = null; stop(); finishPet(d, items); });
  sheet(title, el("div.row.mid", { style: "margin:8px 0" }, bars), under, list.box,
    el("div.row.end", {}, btn(T`動画から`, () => { onSheetClose = null; stop(); petFromFile(d); }, "plain"), btn(T`やめる`, () => { closeSheet(); tellNote(T`登録をやめました。`); }, "plain"), list.ok));
  onSheetClose = stop;
  let seg = null, wait = Promise.resolve(), waiting = 0;
  const began = now();
  try {
    mic = await openMic((block, rate) => {
      if (over) return;
      seg ??= new Segmenter(rate, { min: 0.09, silence: 0.45, max: 4 });
      const level = rms(block);
      levels.shift(); levels.push(level);
      [...bars.children].forEach((b, i) => { b.style.height = `${Math.min(24, 4 + 130 * levels[i])}px`; });
      const u = busy() ? (seg.speaking ? (seg.reset(), null) : null) : seg.feed(block, level);
      if (u && waiting < 4) {
        waiting++;
        wait = wait.then(async () => {
          const c = await hearCry(d, u);
          waiting--;
          if (over) return;
          if (!c.known && items.filter((o) => !o.known).length >= 2) items.splice(items.findIndex((o) => !o.known && !o.use), items.some((o) => !o.known && !o.use) ? 1 : 0);      // 物音ばかりで一覧があふれないように
          items.push(c);
          while (items.length > MAX_CRIES + 2) items.shift();
          under.textContent = c.known ? T`「${c.text}」を拾いました。続けて拾うか、「決定」を押してください。` : T`音を拾いました。これが鳴き声なら「使う」にしてください。`;
          list.draw(); $("sheet").scrollTop = 1e6;
        }).catch((e) => { waiting--; under.textContent = e.message; });
      }
      if (now() - began > 300) { stop(); under.textContent = T`5分たったので、録音を止めました。`; }
    }, () => { stop(); under.textContent = T`マイクが使えなくなりました。`; });
    if (over) mic.close();
  } catch (e) { if (!over) { onSheetClose = null; tell(T`登録できませんでした`, e.message, [[T`やめる`, "plain", null], [T`もう一度`, "", () => enrollPet(d)]]); } }
}
/** 撮ってある動画や音声から、鳴き声を拾う */
function petFromFile(d) {
  const f = el("input", { type: "file", accept: "video/*,audio/*" });
  f.onchange = async () => {
    const file = f.files[0];
    if (!file) return;
    const wait = el("p.small", {}, T`鳴き声を探しています…`);
    sheet(el("h2", {}, T`${PETS[d.pet][1]} 動画・音声から`), wait);
    let left = false;
    onSheetClose = () => { left = true; };
    try {
      if (file.size > 400e6) throw new Error(T`大きすぎます。短く切り取った動画を選んでください。`);
      const ctx = await openAudio(), b = await ctx.decodeAudioData(await file.arrayBuffer()).catch(() => { throw new Error(T`この動画からは音を取り出せませんでした。別の動画か、音声のファイルを選んでください。`); });
      const x = b.getChannelData(0), size = Math.round(b.sampleRate * BLOCK), seg = new Segmenter(b.sampleRate, { min: 0.09, silence: 0.45, max: 4 }), found = [];
      for (let i = 0; i + size <= Math.min(x.length, b.sampleRate * 180); i += size) { const u = seg.feed(x.slice(i, i + size)); if (u) found.push(u); }
      if (seg.speaking) { const u = seg.flush(); if (u) found.push(u); }
      const items = [];
      for (const [i, u] of found.slice(0, 40).entries()) { if (left) return; wait.textContent = T`鳴き声を探しています…（${i + 1} / ${Math.min(40, found.length)}）`; items.push(await hearCry(d, u)); }
      if (left) return;
      const good = items.sort((p, q) => q.score - p.score).filter((c, i) => c.known || i < 3).slice(0, MAX_CRIES);
      if (!good.length) throw new Error(T`音が見つかりませんでした。`);
      onSheetClose = null;
      const list = cryList(d, good, () => finishPet(d, good));
      sheet(el("h2", {}, good.some((c) => c.known) ? T`${PETS[d.pet][1]} 鳴き声が見つかりました` : T`この音でしょうか？`), el("p.small", {}, T`聞いて確かめて、使うものを選んでください。`), list.box,
        el("div.row.end", {}, btn(T`ほかの動画`, () => petFromFile(d), "plain"), btn(T`やめる`, closeSheet, "plain"), list.ok));
    } catch (e) { if (!left) { onSheetClose = null; tell(T`登録できませんでした`, e.message, [[T`やめる`, "plain", null], [T`選び直す`, "", () => petFromFile(d)]]); } }
  };
  f.click();
}

const HUSH = 5;                                      // だれも話さないとき、この秒数ごとに小さく鳴く
/** 会話に入る動物が、鳴く頃合いかを調べる。返事や質問、「お腹すいた」などの言葉に答え、名前を呼ばれたときや、たまにも鳴く。静かなときは小さく鳴く */
function maybeCry() {
  if (!S.recording || S.chorus || busy() || S.hearing || S.rapping || S.choosing || S.prepared) return;
  const t = now(), pets = joined(), calm = t - S.lastVoice, since = t - S.lastCry;
  S.petHeard = pets.length ? S.petHeard.filter((h) => t - h.at < 8) : [];
  if (!pets.length || calm < 0.25) return;
  const fresh = S.petHeard.map((h) => h.m);
  if (fresh.some((m) => isReply(m.text) || isQuestion(m.text))) { S.petHeard = []; chorus(pets); return; }      // 返事や質問には、みんなで答える
  if (calm < 0.7) return;
  S.petHeard = [];
  const called = pets.find(([n, v]) => fresh.some((m) => isCalled(n, m.text) || (v.house && isCalled(petShown(n, true), m.text))));
  if (called && since > 3) { petCry(called); return; }
  if (since > 4 && fresh.some((m) => isChat(m.text) || pets.some(([, v]) => PETS[v.pet][3].test(m.text)))) { chorus(pets); return; }
  if (S.pending) return;
  // 声の終わりは 0.7 秒の静けさで決まるので、その分も無言の時間に入れる
  if (t - Math.max(S.lastVoice - 0.7, soundIsPet ? 0 : soundEnds, S.lastCry, S.lastSmall) >= HUSH) { murmur(pets); return; }
  if (calm < HUSH && t > S.nextCry && S.lastTalk > S.lastCry && liveOf(S.recording).length) petCry(pets[Math.floor(Math.random() * pets.length)]);
}
/** 会話に入っている動物が、順に鳴く。だれかが話し始めたら、そこでやめる */
async function chorus(pets) {
  S.chorus = true;
  try { for (const p of pets.slice(0, 4)) { if (!S.recording || S.hearing) break; await petCry(p, true); await sleep(120); } }
  finally { S.chorus = false; }
}
const pickCry = (v, short) => { const all = criesOf(v), some = short ? all.filter((c) => c.short) : all, pool = some.length ? some : all; return pool[Math.floor(Math.random() * pool.length)]; };
/** 鳴いた時刻を控える。マイクに入った自分の声を、その場の動物の声と取り違えないため */
const heardOwn = (pet, c) => { const from = Date.now(); S.cried = [...S.cried, { pet, from, to: from + (c.pcm.length / c.rate) * 1000 + 50 + (ear?.outputLatency || 0) * 1000 }].slice(-30); };
async function petCry([name, v], short = false) {
  const c = pickCry(v, short), talk = S.recording;
  if (!c) return;
  S.lastCry = now(); S.nextCry = S.lastCry + 40 + Math.random() * 80;
  let p;
  try { p = await playCry(c, 0.97 + Math.random() * 0.06); } catch (e) { say(T`声を出せませんでした（${e.message}）`); return; }
  heardOwn(v.pet, c);
  if (talk && !gone.has(talk) && liveOf(talk).length) {
    const m = { name, text: cryShown(c.text, v.pet), time: Date.now(), color: v.color, sure: true, lang: config.ui, liked: false, before: "", kind: "animal", pet: v.pet, house: !!v.house };
    talk.messages.push(m); saveTalk(talk); added(talk, m);
  }
  await p.ended;
}
/** 静かなときの、小さなひと声。5秒ごとに続くので、会話の記録には残さず、ボタンが少し動くだけにする */
async function murmur(pets) {
  const others = pets.length > 1 ? pets.filter(([n]) => n !== S.small) : pets, [name, v] = others[Math.floor(Math.random() * others.length)], c = pickCry(v, true);
  S.lastSmall = now(); S.small = name;
  if (!c) return;
  try { await playCry(c, 1.02 + Math.random() * 0.06, 0.28); } catch { return; }
  heardOwn(v.pet, c);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) [...dock.pets.children].find((b) => b.dataset.pet === name)?.animate([{ transform: "none" }, { transform: "translateY(-4px) rotate(-3deg)" }, { transform: "none" }], { duration: 320, easing: "ease-out" });
}
function tellNote(text) { note = text; if (page.kind === "fav") drawFav(); else { drawPets(); say(text); } }

function editPerson(name) {
  const v = voices[name];
  sheet(el("div.row", { style: "gap:14px" }, el("span", { style: "font-size:64px; line-height:0" }, face(name, name, v.color)), el("h2", {}, name)),
    el("div.gap"), toggle(T`自分（右側に緑で表示）`, v.color === MINE, (on) => { setMine(name, on); saveVoices(); showFav(); }),
    el("div.row", { style: "margin-top:10px" }, btn(T`アイコンを変える`, () => pickImage((im) => { if (im) { faces[name] = im; saveFaces(); showFav(); } editPerson(name); }), "plain.s"),
      btn(T`名前を変える`, () => askText(T`名前を変える`, name, (to) => renamePerson(name, to.slice(0, 20)), false), "plain.s"), btn(T`声を録り直す`, () => enroll({ name }), "plain.s")),
    el("div.row.end", {}, btn(T`削除`, () => tell(T`「${name}」を削除しますか？`, T`登録した声とアイコンを消します。これまでの会話の記録は残ります。`, [[T`やめる`, "plain", null], [T`削除`, "danger", () => { delete voices[name]; delete faces[name]; saveVoices(); saveFaces(); tellNote(T`「${name}」を削除しました。`); }]]), "warn"), btn(T`閉じる`, closeSheet, "plain")));
}
function editPet(name) {
  const v = voices[name];
  sheet(el("div.row", { style: "gap:14px" }, el("span", { style: "font-size:64px; line-height:0" }, face(name, name, v.color)), el("div", {}, el("h2", {}, petShown(name, v.house)), el("span.small", {}, PETS[v.pet][0]))), el("div.gap"),
    toggle(T`会話に入る`, !!v.join, (on) => { v.join = on; saveVoices(); showFav(); }), el("p.small", {}, T`録音中に、「はい」「いいえ」などの返事や、「ご飯食べた？」のような質問、「お腹すいた」などの言葉に、声で答えます。だれも話さないときは、5秒ごとに小さく鳴きます。会話の画面のボタンでも切り替えられます。`),
    el("div.row", { style: "margin-top:10px" }, criesOf(v).map((c) => btn(`▶ ${cryShown(c.text, v.pet)}`, () => playCry(c).catch(() => {}), "plain.s"))),
    el("div.row", { style: "margin-top:10px" }, btn(T`アイコンを変える`, () => pickImage((im) => { if (im) { faces[name] = im; saveFaces(); showFav(); } editPet(name); }), "plain.s"),
      btn(T`名前を変える`, () => askText(T`名前を変える`, name, (to) => renamePerson(name, to.slice(0, 20)), false), "plain.s"), v.house ? "" : btn(T`声を録り直す`, () => enrollPet({ pet: v.pet, name }), "plain.s")),
    el("div.row.end", {}, v.house ? "" : btn(T`削除`, () => tell(T`「${name}」を削除しますか？`, T`登録した声とアイコンを消します。これまでの会話の記録は残ります。`, [[T`やめる`, "plain", null], [T`削除`, "danger", () => { delete voices[name]; delete faces[name]; saveVoices(); saveFaces(); tellNote(T`「${name}」を削除しました。`); }]]), "warn"), btn(T`閉じる`, closeSheet, "plain")));
}
/** 名前を変える。これまでの記録の名前もそろえる */
function renamePerson(old, to) {
  if (voices[to]) { tell(T`同じ名前の人がいます`, T`「${to}」はすでに登録されています。`); return; }
  voices = Object.fromEntries(Object.entries(voices).map(([k, v]) => [k === old ? to : k, v]));
  if (faces[old]) { faces[to] = faces[old]; delete faces[old]; saveFaces(); }
  for (const t of talks) { let hit = false; for (const m of t.messages) if (m.kind !== "topic" && !m.guest && m.name === old) { m.name = to; hit = true; } if (hit) saveTalk(t); }
  saveVoices(); showFav();
}

/** 写真を選んで、顔アイコンにするところを決める。done には画像（やめたら null）を渡す */
function pickImage(done) {
  const read = async (blob) => { const url = URL.createObjectURL(blob), im = await loadImage(url); if (im) crop(im, done, url); else tell(T`写真を開けませんでした`, T`JPEG か PNG の写真を選んでください。`, [["OK", "", () => done(null)]]); };
  sheet(el("h2", { style: "text-align:center" }, T`アイコンを選ぶ`), el("div.gap"), el("div.icons", {},
    icon("photo", T`写真から`, () => { const f = el("input", { type: "file", accept: "image/*" }); f.onchange = () => f.files[0] && read(f.files[0]); f.click(); }),
    icon("copy", T`貼り付け`, async () => {
      try { for (const i of await navigator.clipboard.read()) { const k = i.types.find((t) => t.startsWith("image/")); if (k) { read(await i.getType(k)); return; } } } catch { /* 許可されなかった */ }
      tell(T`画像がコピーされていません`, T`写真や、X のアイコンの画像をコピーしてから、もう一度押してください。`, [["OK", "", () => pickImage(done)]]);
    })), el("div.row.mid", { style: "margin-top:14px" }, btn(T`やめる`, () => { closeSheet(); done(null); }, "plain.s")));
}
function crop(im, done, url) {
  const D = 240, min = D / Math.min(im.naturalWidth, im.naturalHeight), pts = new Map();
  let z = min, x = (D - im.naturalWidth * z) / 2, y = Math.min(0, (D - im.naturalHeight * z) / 2.6);
  const pic = el("img", { src: im.src, alt: "", draggable: false }), box = el("div.crop", {}, pic);
  const put = () => { x = Math.min(0, Math.max(D - im.naturalWidth * z, x)); y = Math.min(0, Math.max(D - im.naturalHeight * z, y)); pic.style.transform = `translate(${x}px,${y}px) scale(${z})`; };
  const zoom = (k, cx = D / 2, cy = D / 2) => { const n = Math.min(min * 8, Math.max(min, z * k)); x = cx - ((cx - x) * n) / z; y = cy - ((cy - y) * n) / z; z = n; put(); };
  box.onpointerdown = (e) => { box.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); };
  box.onpointermove = (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const far = () => { const [a, b] = [...pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }, was = pts.size === 2 ? far() : 0;
    if (pts.size === 1) { x += e.clientX - p[0]; y += e.clientY - p[1]; }
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (was) zoom(far() / was); else put();
  };
  box.onpointerup = box.onpointercancel = (e) => pts.delete(e.pointerId);
  box.onwheel = (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.offsetX, e.offsetY); };
  put();
  sheet(el("h2", { style: "text-align:center" }, T`アイコンにするところ`), el("p.small", { style: "text-align:center" }, T`写真を動かして、丸の中に合わせます`), box,
    el("div.row.mid", {}, btn("－", () => zoom(1 / 1.2), "plain.s"), btn("＋", () => zoom(1.2), "plain.s")),
    el("div.row.end", {}, btn(T`やめる`, () => { closeSheet(); done(null); }, "plain"), btn(T`決定`, () => {
      const c = document.createElement("canvas"); c.width = c.height = 192;
      c.getContext("2d").drawImage(im, -x / z, -y / z, D / z, D / z, 0, 0, 192, 192);
      closeSheet(); URL.revokeObjectURL(url); done(c.toDataURL("image/jpeg", 0.88));
    })));
}

/** SNS の人を足す。Bluesky などは、公式の API で名前・アイコン・投稿を自動で読む。X は、コピーした文を貼り付けて入れる */
function addSns(service = "x", d = {}) {
  d = { service, user: "", name: "", posts: [], image: null, ...d };
  const auto = service !== "x", info = el("p.small", { "aria-live": "polite", style: "margin-top:8px" }), box = el("div");
  const says = () => d.posts.flatMap((q) => cutsOf(q)).sort((a, b) => ease(b.text) - ease(a.text)).slice(0, 3).map((c) => el("p.sayso", {}, c.text));
  const paint = (text = "") => { info.textContent = text; box.replaceChildren(...(d.posts.length ? [el("p.small", { style: "margin:10px 0 2px" }, T`投稿 ${d.posts.length}件。会話では、たとえばこう話します。`), ...says()] : [])); };
  const user = el("input", { type: "text", value: d.typed ?? (d.user && `@${d.user}`), placeholder: T`例: ${SERVICES[service].example}`, autocapitalize: "none", spellcheck: false, "aria-label": T`アカウント` }), name = el("input", { type: "text", value: d.name, placeholder: T`名前`, maxLength: 50, "aria-label": T`名前` });
  const keep = () => { d.typed = user.value; d.name = name.value.trim() || d.name; }, again = (more = {}) => { keep(); addSns(service, { ...d, ...more }); };
  const pic = el("button.person", { onclick: () => { keep(); pickImage((im) => again({ image: im ?? d.image })); } });
  pic.append(d.image ? el("span.face", { style: `background-image:url(${d.image})` }) : el("span.face.add", { style: "background:var(--field)" }, plusMark()), el("span.small", {}, T`アイコン`));
  const account = () => { const r = readAccount(user.value, service); if (r.service !== service) { addSns(r.service, { typed: user.value }); return null; } return r.user; };
  const tabs = el("div.picks.sub", {}, Object.entries(SERVICES).map(([k, v]) => el(`button.pick${k === service ? ".on" : ""}`, { onclick: () => k !== service && addSns(k) }, v.name)));
  const done = btn(T`決定`, () => {
    if (!auto && text.value.trim()) take(text.value);
    keep();
    try { if (!auto || !d.user) { const id = account(); if (!id) return; d.user = id; } } catch (e) { paint(e.message); user.focus(); return; }
    if (!d.posts.length) { paint(auto ? T`先に「読み込む」を押してください。` : T`投稿を1つ以上、貼り付けるか書いてください。`); return; }
    keepSns(d);
  });

  // 自動で読むサービス
  const load = async () => {
    let id; try { id = account(); } catch (e) { paint(e.message); return; }
    if (!id) return;
    d.posts = []; paint(T`読み込んでいます…`); go.disabled = done.disabled = true;
    try {
      const r = await readSns(service, id);
      if (!info.isConnected) return;                 // 待つ間に閉じられた
      if (!r.posts.some((q) => cutsOf(q).length)) throw new Error(T`会話で話せる投稿が見つかりませんでした。`);
      addSns(service, { ...r, typed: user.value, loaded: Date.now() });
    } catch (e) { if (info.isConnected) { paint(e.message); go.disabled = done.disabled = false; } }
  };
  const go = btn(T`読み込む`, load, d.posts.length ? "plain" : "");
  if (auto) user.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) load(); };

  // X: 貼り付けた文から読み取る
  const text = el("textarea", { placeholder: T`投稿の文を、ここに貼り付けるか書きます`, "aria-label": T`投稿` });
  const add = (p) => {                               // 別の人の内容なら、そちらに入れ替える
    if (d.user && p.user && p.user.toLowerCase() !== d.user.toLowerCase()) { d.posts = []; d.image = null; }
    d.user = p.user || d.user; d.name = name.value.trim() || p.name || d.name;
    const have = new Set(d.posts.map((q) => q.text));
    d.posts = [...d.posts, ...p.posts.filter((q) => !have.has(q.text))].slice(0, MAX_POSTS);
    if (p.user) user.value = `@${p.user}`; if (d.name) name.value = d.name;
  };
  const take = (s) => {
    const link = s.trim().match(/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(\w+)(?:\/status\/\d+)?\S*$/i);
    if (link) { if (!user.value.trim()) user.value = `@${link[1]}`; text.value = ""; paint(T`リンクからは、投稿の文を読めません。投稿の文を長押しして「コピー」してから、貼り付けてください。`); return; }
    const p = readXText(s), was = d.posts.length;
    if (p) add(p); else add({ posts: plainPosts(s) });
    if (d.posts.length > was || p) text.value = "";
    paint(d.posts.length > was ? T`${d.posts.length - was}件 足しました。続けて足せます。` : p ? "" : T`新しい投稿を見つけられませんでした。`);
  };
  text.onpaste = () => setTimeout(() => text.value.trim() && take(text.value), 30);
  const paste = async () => { try { const s = await navigator.clipboard.readText(); if (s.trim()) take(s); else paint(T`何もコピーされていません。X で投稿の文を長押しして「コピー」してください。`); } catch { paint(T`下の欄を長押しして「ペースト」を押してください。`); text.focus(); } };
  const archive = () => { const f = el("input", { type: "file", accept: ".zip,application/zip" }); f.onchange = async () => { if (!f.files[0]) return; paint(T`読み取っています…`); try { const p = await readXArchive(f.files[0]); add(p); paint(); if (p.image) { keep(); crop(await loadImage(URL.createObjectURL(p.image)), (im) => again({ image: im ?? d.image }), ""); } } catch (e) { paint(T`読み取れませんでした（${e.message}）。X の「設定」→「データのアーカイブをダウンロード」で受け取った zip を選んでください。`); } }; f.click(); };

  sheet(el("h2", {}, T`SNS の人を追加`), tabs,
    auto ? [el("p.small", { style: "margin:12px 0 8px" }, service === "bluesky" ? T`アカウント名か、プロフィールのリンクを入れて「読み込む」を押すと、名前と投稿が自動で入ります。アイコンは写真から選べます。` : T`アカウント名か、プロフィールのリンクを入れて「読み込む」を押すと、名前・アイコン・投稿が自動で入ります。`),
      user, el("div.row.end", { style: "margin-top:8px" }, go),
      d.posts.length ? el("div.row", { style: "flex-wrap:nowrap; align-items:center; margin-top:12px" }, pic, el("div", { style: "flex:1; min-width:0" }, name)) : ""]
      : [el("p.small", { style: "margin:12px 0" }, PHONE ? T`X で投稿の文を長押しして「コピー」し、ここに戻って「貼り付け」を押します。くり返すと、いくつでも足せます。` : T`X のプロフィール画面で Ctrl+A、Ctrl+C を押し、「貼り付け」を押すと、名前と投稿をまとめて読み取ります。`),
        el("div.row", { style: "flex-wrap:nowrap; align-items:flex-start" }, pic, el("div", { style: "flex:1; min-width:0; display:grid; gap:8px" }, user, name)),
        el("div.row", { style: "margin:10px 0" }, btn(T`X で開く`, () => { let u = ""; try { u = readAccount(user.value).user; } catch { /* まだ入れていない */ } window.open(u ? SERVICES.x.page(u) : "https://x.com/explore", "_blank", "noopener"); }, "plain.s"), btn(T`貼り付け`, paste, "s"), btn(T`自分のデータから`, archive, "plain.s")), text],
    info, box, !auto ? el("p.small", { style: "margin-top:8px" }, T`X の投稿を自動で読む公式の方法は有料なので、使っていません。`) : "",
    el("div.row.end", {}, btn(T`やめる`, closeSheet, "plain"), done));
  paint(auto && d.posts.length && !d.image ? T`アイコンは自動では入りませんでした。「＋」を押すと、写真から選べます。` : "");
}
/** 登録する。同じ人なら、投稿を足す */
function keepSns(d) {
  let p = findSns(d.service, d.user);
  if (p) { p.name = d.name || p.name; addPosts(p, d.posts); }
  else { const used = (k) => xPeople.filter((o) => o.voice === k).length; p = { service: d.service, user: d.user, name: d.name || d.user, posts: d.posts.slice(0, MAX_POSTS), voice: Object.keys(VOICES).reduce((a, b) => (used(b) < used(a) ? b : a)) }; xPeople.push(p); }      // 人ごとに違う声にする
  p.join = true; p.loaded = d.loaded ?? p.loaded ?? 0; if (d.id) p.id = d.id;
  if (d.image) { faces[`@${p.user}`] = d.image; saveFaces(); }
  saveSns(); closeSheet(); readyVoice();
  tellNote(T`「${p.name}」さんを登録しました。録音中に、話に合う投稿があると、その言葉で会話に加わります。`);
}
function editSns(p) {
  const key = `@${p.user}`, auto = p.service !== "x", says = linesOf([p]).sort((a, b) => ease(b.text) - ease(a.text)).slice(0, 3).map((l) => el("p.sayso", {}, l.text)), info = el("p.small", { "aria-live": "polite" });
  const again = async () => { info.textContent = T`読み込んでいます…`; try { const r = await readSns(p.service, p.user); addPosts(p, r.posts); p.loaded = Date.now(); if (r.image) { faces[key] = r.image; saveFaces(); } saveSns(); showFav(); if (info.isConnected) editSns(p); } catch (e) { info.textContent = e.message; } };
  sheet(el("div.row", { style: "gap:14px; flex-wrap:nowrap" }, el("span", { style: "font-size:64px; line-height:0" }, face(p.name, key, WHITE)), el("div", { style: "min-width:0; overflow-wrap:anywhere" }, el("h2", {}, p.name), el("span.small", {}, T`${SERVICES[p.service].name}　${key}　投稿 ${p.posts.length}件`))),
    el("div.gap"), toggle(T`会話に入る`, !!p.join, (on) => { p.join = on; saveSns(); if (on) readyVoice(); showFav(); }), says.length ? [el("p.small", {}, T`たとえば、こう話します。`), ...says] : el("p.small", {}, T`話せる投稿がありません。投稿を足してください。`),
    el("div.row", { style: "margin:12px 0" }, el("span.small", {}, T`声`), Object.entries(VOICES).map(([k, v]) => btn(v, async () => { p.voice = k; saveSns(); editSns(p); const l = linesOf([p])[0]; try { await openAudio(); if (l?.lang === "en") await sayEn({ words: l.text, kind: k }).ended; else await play(await voicer.ask("talk", { text: "こんにちは。この声で会話に入ります。", kind: k })); quiet(); } catch (e) { say(T`声を作れませんでした（${e.message}）`); } }, p.voice === k ? "s" : "plain.s"))),
    el("div.row", {}, auto ? btn(T`投稿を読み直す`, again, "plain.s") : btn(T`投稿を足す`, () => addSns("x", { user: p.user, name: p.name }), "plain.s"), btn(T`アイコンを変える`, () => pickImage((im) => { if (im) { faces[key] = im; saveFaces(); showFav(); } editSns(p); }), "plain.s"), btn(T`ページを開く`, () => window.open(SERVICES[p.service].page(p.user), "_blank", "noopener"), "plain.s")), info,
    el("div.row.end", {}, btn(T`削除`, () => tell(T`「${p.name}」を外しますか？`, T`読み込んだ投稿とアイコンを、この端末から消します。`, [[T`やめる`, "plain", null], [T`削除`, "danger", () => { xPeople = xPeople.filter((o) => o !== p); delete faces[key]; saveSns(); saveFaces(); showFav(); }]]), "warn"), btn(T`閉じる`, closeSheet, "plain")));
}

// ───────────── 記録の書き出しと読み込み ─────────────
const b64 = (pcm) => { const u = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const unb64 = (s) => new Int16Array(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer);
function exportAll() {
  const s = new Date(), url = URL.createObjectURL(new Blob([JSON.stringify({ app: "oshaberi", v: 1, talks: talks.map((t) => ({ ...t, guests: undefined })), voices: Object.fromEntries(Object.entries(voices).map(([k, v]) => [k, v.pet && !v.house ? { ...v, cries: v.cries.map((c) => ({ ...c, pcm: b64(c.pcm) })) } : v])), x: xPeople, faces })], { type: "application/json" }));
  el("a", { href: url, download: T`ポチたま会話_${s.getFullYear()}${two(s.getMonth() + 1)}${two(s.getDate())}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function importAll() {
  const f = el("input", { type: "file", accept: ".json,application/json" });
  f.onchange = async () => {
    try {
      const d = JSON.parse(await f.files[0].text());
      if (d.app !== "oshaberi" || !Array.isArray(d.talks)) throw new Error(T`このアプリで書き出したファイルではありません`);
      const text = (v) => String(v ?? ""), num = (v, o) => (Number.isFinite(v) ? v : o), pic = (v) => typeof v === "string" && /^data:image\/(jpeg|png);base64,[\w+/=]+$/.test(v), have = new Set(talks.map((t) => t.id));
      const fresh = d.talks.filter((t) => t?.id && !have.has(t.id) && Array.isArray(t.messages) && t.messages.length).map((t) => ({ id: text(t.id), title: text(t.title), by: text(t.by), free: !!t.free, rap: null,
        messages: t.messages.map((m) => ({ name: text(m.name), text: text(m.text), time: num(m.time, 0), color: num(m.color, BLUE), sure: m.sure !== false, lang: text(m.lang) || "ja", liked: !!m.liked, before: text(m.before), ...(m.guest ? { guest: text(m.guest).slice(0, 6) } : {}), ...(PETS[m.pet] ? { kind: m.kind === "animal" ? "animal" : "cry", pet: m.pet, house: !!m.house } : m.kind ? { kind: "topic", service: SERVICES[m.service] ? m.service : "x", user: text(m.user), posted: text(m.posted), ...(m.fresh ? { fresh: true } : {}) } : {}) })) }));
      for (const t of fresh) { talks.push(t); saveTalk(t); }
      for (const [k, v] of Object.entries(d.voices ?? {})) if (!voices[k] && Array.isArray(v?.vec) && v.vec.length === 256 && v.vec.every(Number.isFinite)) {
        voices[k] = { vec: v.vec, color: num(v.color, BLUE) };
        if (PETS[v.pet]) { const cries = (Array.isArray(v.cries) ? v.cries : []).slice(0, MAX_CRIES).map((c) => ({ rate: Math.min(96000, Math.max(8000, num(c?.rate, 48000))), pcm: unb64(text(c?.pcm)), text: text(c?.text).slice(0, 20) || PETS[v.pet][2] })).filter((c) => c.pcm.length); if (cries.length) Object.assign(voices[k], { pet: v.pet, join: !!v.join, cries }); else delete voices[k]; }
        else if (v.color === MINE) setMine(k, true);
      }
      for (const p of d.x ?? []) {
        const service = p?.service ?? "x", user = text(p?.user);
        if (goodUser(service, user) && Array.isArray(p.posts) && !findSns(service, user)) xPeople.push({ service, user, name: text(p.name) || user, voice: Object.keys(VOICES).includes(p.voice) ? p.voice : "f", join: !!p.join, loaded: num(p.loaded, 0), posts: p.posts.slice(0, MAX_POSTS).map((q) => ({ text: text(q?.text), date: text(q?.date), at: num(q?.at, 0) })).filter((q) => q.text) });
      }
      for (const [k, v] of Object.entries(d.faces ?? {})) if (!faces[k] && pic(v)) faces[k] = v;
      saveVoices(); saveSns(); saveFaces(); byDate(); draw();
      say(T`${fresh.length}件の会話を読み込みました。`);
    } catch (e) { tell(T`読み込めませんでした`, e.message); }
  };
  f.click();
}

// ───────────── はじまり ─────────────
history.replaceState({ kind: "home" }, "");
if (config.house === 1) {                            // 前の版で入れた犬と猫の名前と、題名をそろえる
  for (const [old, to] of [["ワンちゃん", "ポチ"], ["ニャンちゃん", "たま"]]) {
    if (!voices[old]?.house || voices[to]) continue;
    voices = Object.fromEntries(Object.entries(voices).map(([k, v]) => [k === old ? to : k, v]));
    if (faces[old]) { faces[to] = faces[old]; delete faces[old]; saveFaces(); }
    for (const t of talks) { let hit = false; for (const m of t.messages) if (m.house && m.name === old) { m.name = to; hit = true; } if (hit) saveTalk(t); }
  }
  config.house = 2; saveConfig(); saveVoices();
}
for (const t of talks) if (t.by === "auto" && t.title === "おしゃべり") { t.title = "ポチたま会話"; saveTalk(t); }

buildDock(); draw();
setInterval(() => {
  if (S.recording && now() - S.mic.last > 4) { stopRecording(); tell(T`マイクの音が途切れました`, T`録音を止めました。画面を消したり、ほかのアプリに切り替えたりすると、録音は止まります。ここまでの会話は保存してあります。`); }
  watchPosts(); maybeCry(); sayNews(); maybeJoin(); refresh();      // 動物の返事は短いので、先に
}, 100);

// 速く動かすための設定（同時に複数を動かす許可）は、2回目に開いたときから効くので、はじめだけ自動で開き直す
let again = false;
if ("serviceWorker" in navigator) {
  const had = !!navigator.serviceWorker.controller, born = now();
  navigator.serviceWorker.addEventListener("controllerchange", () => {      // 開いた直後に新しい版が届いたら、開き直して切り替える
    if (had && now() - born < 20 && !S.recording && $("sheet").hidden && page.kind === "home") location.reload();
  });
  try {
    await navigator.serviceWorker.register("./sw.js");
    await Promise.race([navigator.serviceWorker.ready, sleep(5000)]);
    if (!self.crossOriginIsolated && !sessionStorage.getItem("again")) { sessionStorage.setItem("again", "1"); again = true; location.reload(); }
  } catch { /* 使えないブラウザでは、そのまま動かす */ }
}
if (!again) { AI.check().then(() => page.kind === "settings" && drawSettings()); check(); }
