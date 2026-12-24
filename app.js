// ポチたま会話 — 画面と、全体の流れ
// 声・文字・写真は、この端末のブラウザの中だけに残る。外へ送る処理はない（送るのは、利用者が「送る」を押したときだけ）。
import { COLORS, LANGS, AVOID } from "./data.js?v=7";
import { BLOCK, DEFAULT_TITLE, Guests, Loudness, Segmenter, callName, commonWords, glue, isCalled, isReply, isSmallFix, japanese, makeTitle, pickEmoji, plainPosts, postMark, rapWords, readXArchive, readXText, rms, showFix, spoken, to16k } from "./lib.js?v=7";

const VERSION = 7;
const HINT = "Grok、喫茶店、コーヒー、ケーキ、散歩、映画。";      // よく話す言葉。書いておくと正しく変換されやすい
const ENROLL_SEC = 6, ENROLL_LIMIT = 40, JOIN_PAUSE = 2, JOIN_EVERY = 45, TOPICS_IN_A_ROW = 3, RAP_VERSION = 2;
const MINE = 0, BLUE = 1, WHITE = 6;
const VOICES = { f: "女性", f2: "女性・低め", m: "男性", m2: "男性・高め" };
/** 動物: 名前、絵文字、鳴き声の文字、鳴きたくなる話 */
const PETS = { dog: ["犬", "🐶", "ワン！", /犬|いぬ|わんちゃん|ワンちゃん|ワンコ|わんこ|散歩|さんぽ|おやつ|ごはん|ご飯/], cat: ["猫", "🐱", "ニャー", /猫|ねこ|ネコ|にゃん|ニャン|おやつ|ごはん|ご飯|お魚|かつお/], bird: ["鳥", "🐦", "チュンチュン", /鳥|小鳥|インコ|空|朝/], other: ["ほかの動物", "🐾", "♪", /動物|おやつ|ごはん|ご飯/] };
const SIZES = { base: "標準", small: "くわしい" };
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
const TONE = { mic: ["#ff6b5e", "#e5392f"], stop: ["#ff6b5e", "#e5392f"], gear: ["#8b96a8", "#5f6b7e"], camera: ["#8b7bf5", "#6148df"], list: ["#ffb84d", "#ef8a17"], globe: ["#3cc7b4", "#0f9488"],
  post: ["#4a5160", "#14181f"], chat: ["#4fd07a", "#1fa850"], copy: ["#6ea8ff", "#2f66dd"], save: ["#ffb84d", "#ef8a17"], topic: ["#ff7fa8", "#e0457c"], photo: ["#4fd07a", "#1fa850"] };
const DRAW = {
  mic: '<rect x="39" y="19" width="22" height="39" rx="11"/><path d="M32.7 46a17.3 17.3 0 0 0 34.6 0M50 64v13M39 78h22" fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round"/>',
  stop: '<rect x="31" y="31" width="38" height="38" rx="8"/>',
  list: [30, 50, 70].map((y) => `<circle cx="27" cy="${y}" r="5.5"/><rect x="39" y="${y - 4.5}" width="39" height="9" rx="4.5"/>`).join(""),
  topic: '<path d="M29 28h16a13 13 0 0 1 13 13v10a13 13 0 0 1-13 13h-2L24 78V63a13 13 0 0 1-8-12V41a13 13 0 0 1 13-13z"/><path d="M67 38a11 11 0 0 1 0 16M75 30a22 22 0 0 1 0 32" fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round"/>',
  globe: '<g fill="none" stroke="#fff" stroke-width="5"><circle cx="50" cy="50" r="27"/><ellipse cx="50" cy="50" rx="11" ry="27"/><path d="M23 50h54"/></g>',
  camera: '<path fill-rule="evenodd" d="M40 26h20l5 8h6a9 9 0 0 1 9 9v23a9 9 0 0 1-9 9H29a9 9 0 0 1-9-9V43a9 9 0 0 1 9-9h6zM50 40.500a14 14 0 1 0 0 28 14 14 0 0 0 0-28z"/><circle cx="50" cy="54.500" r="8.500"/>',
  gear: `<path fill-rule="evenodd" d="${Array.from({ length: 8 }, (_, k) => { const a = (Math.PI * k) / 4, c = Math.cos(a), s = Math.sin(a), p = (r, t) => `${(50 + c * r - s * t).toFixed(1)} ${(50 + s * r + c * t).toFixed(1)}`; return `M${p(18, -8)}L${p(31, -5)}L${p(31, 5)}L${p(18, 8)}z`; }).join("")}"/><path fill-rule="evenodd" d="M50 27a23 23 0 1 0 0 46 23 23 0 0 0 0-46zm0 13.500a9.500 9.500 0 1 1 0 19 9.500 9.500 0 0 1 0-19z"/>`,
  post: '<path d="M18 50 82 20 47 57z"/><path d="M82 20 62 80 47 60z"/>',
  chat: '<path fill-rule="evenodd" d="M38 24h24a20 20 0 0 1 20 20v4a20 20 0 0 1-20 20H50L32 82V67a20 20 0 0 1-14-19v-4a20 20 0 0 1 20-20zM36 41.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9zm14 0a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9zm14 0a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9z"/>',
  copy: '<path d="M31 20h24a7 7 0 0 1 7 7v3H44a12 12 0 0 0-12 12v22h-1a7 7 0 0 1-7-7V27a7 7 0 0 1 7-7z"/><rect x="38" y="36" width="38" height="44" rx="7"/>',
  save: '<path d="M50 22v32M36 42l14 14 14-14M26 60v10a6 6 0 0 0 6 6h36a6 6 0 0 0 6-6V60" fill="none" stroke="#fff" stroke-width="6.500" stroke-linecap="round" stroke-linejoin="round"/>',
  photo: '<path fill-rule="evenodd" d="M27 24h46a9 9 0 0 1 9 9v34a9 9 0 0 1-9 9H27a9 9 0 0 1-9-9V33a9 9 0 0 1 9-9zm9 10.500a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM25 69h50V57l-9-10-10 13-11-10z"/>',
};
const LINES = { back: "M15 5l-7 7 7 7", trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" };
const iconSvg = (k) => svg(`<defs><linearGradient id="g-${k}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${TONE[k][0]}"/><stop offset="1" stop-color="${TONE[k][1]}"/></linearGradient></defs><rect width="100" height="100" fill="url(#g-${k})"/><g fill="#fff">${DRAW[k]}</g>`, 100);
const lineSvg = (k) => svg(`<path d="${LINES[k]}" fill="none" stroke="#161b24" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`);
const HEART = "M12 21S3 14.600 3 8.700A5 5 0 0 1 12 6a5 5 0 0 1 9 2.700C21 14.600 12 21 12 21z";
const heartSvg = () => svg(`<path d="${HEART}" fill="#e8365d"/>`);
const icon = (kind, label, onclick) => el("button.icon", { onclick }, iconSvg(kind), label);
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
const kvPut = (k, v) => store("kv", "readwrite", (s) => s.put(v, k)).catch((e) => say(`保存できませんでした（${e?.message ?? e}）`, [], 30));

const config = { lang: "", topicOn: false, topicWait: 30, used: [], avoid: AVOID, size: PHONE ? "base" : "small", ...(await kvGet("config", {})) };
if (!LANGS[config.lang]) config.lang = "";
if (!SIZES[config.size]) config.size = "base";
let voices = await kvGet("voices", {});              // 登録した声: 名前 → { vec: 声の特徴, color }。人の音声そのものは残さない。動物は { pet, cries: 鳴き声, join: 会話に入るか } も持つ
let xPeople = await kvGet("x", []);                  // 会話に入る X の人: { user, name, posts, voice }
let faces = await kvGet("faces", {});                // 顔アイコン（X の人は @ユーザー名）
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
const newTalk = () => ({ id: "", title: "", by: "auto", lang: config.lang, messages: [], rap: null });
const saidOf = (t) => t.messages.filter((m) => !m.kind);      // その場の人が話した発言（X の人の話題や、鳴き声は入れない）
const liveOf = (t) => t.messages.filter((m) => !m.kind || m.kind === "cry");      // その場で聞こえた声（本物の鳴き声も入れる）
const isPet = (m) => m.kind === "cry" || m.kind === "animal";      // cry: その場で鳴いた声、animal: アプリが鳴らした登録の声
const heading = (t) => t.title || DEFAULT_TITLE;
const two = (n) => String(n).padStart(2, "0");
const day = (ms) => { const t = new Date(ms); return `${t.getFullYear()}年${t.getMonth() + 1}月${t.getDate()}日（${"日月火水木金土"[t.getDay()]}）`; };
const clock = (ms, sec = true) => { const t = new Date(ms); return `${two(t.getHours())}:${two(t.getMinutes())}${sec ? ":" + two(t.getSeconds()) : ""}`; };
const whenOf = (t) => { const ms = t.messages[0]?.time ?? Date.now(); return `${day(ms)} ${clock(ms, false)}`; };
const sounds = new WeakMap(), withSound = [];        // 聞き直し用の音。端末には残さない
const gone = new WeakSet();
const guestBook = new WeakMap();                     // フリーモードで聞いた、登録していない人の声
const guestsOf = (t) => { if (!guestBook.has(t)) guestBook.set(t, new Guests(t.guests ?? [])); return guestBook.get(t); };
const guestColor = (id) => [3, 5, 2, 4, 1][(id.charCodeAt(0) - 65 + (+id.slice(1) || 0)) % 5];
const TALKING = 1.4 * 16000;                         // これより短い発言は、返事かもしれないとみて聞き取る

function saveTalk(t) {
  if (gone.has(t) || !liveOf(t).length) return;
  if (!t.id) t.id = `${t.messages[0].time}-${Math.random().toString(36).slice(2, 7)}`;
  if (t.by === "auto") t.title = saidOf(t).length ? makeTitle(saidOf(t)) : `${liveOf(t)[0].name}の声`;
  store("talks", "readwrite", (s) => s.put(JSON.parse(JSON.stringify(t)))).catch((e) => say(`会話を保存できませんでした（${e?.message ?? e}）`, [], 30));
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
      if (data.error) p[1](new Error(data.error)); else p[0](data.value);
    };
    this.w.onerror = (e) => { const err = new Error(e.message || "読み込めませんでした。通信を確かめてください"); for (const p of this.wait.values()) p[1](err); this.stop(); };
  }
  ask(job, data = {}, move = []) { this.start(); return new Promise((ok, ng) => { this.wait.set(++this.n, [ok, ng]); const q = [{ id: this.n, job, ...data }, move]; if (this.queue) this.queue.push(q); else this.w.postMessage(...q); }); }
  stop() { this.w?.terminate(); this.w = null; for (const p of this.wait.values()) p[1](new Error("止めました")); this.wait.clear(); }
}
const engine = new Helper("./engine.js?v=7", (p) => { S.progress = p.progress; if (p.net) S.fetching = true; refresh(); prepareBar(); });
const voicer = new Helper("./voice.js?v=7", (p) => { if (p.progress < 1) say(`声の部品を受け取っています… ${Math.round(p.progress * 100)}%（はじめの1回だけ）`, [], 60); });

/** いまの状態 */
const S = { mode: "check", progress: 0, fetching: false, recording: null, mic: null, pending: 0, waitingTr: 0, levels: [0, 0, 0, 0, 0], silentSince: null, hearing: false,
  lastTalk: 0, lastVoice: 0, lastJoin: 0, unanswered: [], topicsInARow: 0, lastCry: 0, nextCry: 0, petHeard: [], chorus: false, choosing: false, prepared: null, composing: false, rapping: null, news: ["", [], 0], untitled: null };
let page = { kind: "home" };

const sizeText = (n) => `約${Math.round(n / 1e6)}MB`;
async function check() {
  if (localStorage.getItem("heavy") && config.size === "small") {      // 前に「くわしい」を開いている途中で、ページごと止まってしまった
    localStorage.removeItem("heavy"); config.size = "base"; saveConfig();
    say("この端末には「くわしい」が重いようなので、「標準」に戻しました。", [], 20);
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
      if (threads === 1 || /受け取れません|壊れて|大きさが合いません|fetch/i.test(e.message)) throw e;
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
    if (S.silentSince && now() - S.silentSince > 3) return ["マイクの音がまったく入っていません。マイクの使用許可と、ミュートを確かめてください。", []];
    return [(S.recording.free ? "録音中（フリー）" : "録音中（★お気に入り）") + (S.pending ? `　文字にしています（残り ${S.pending}）` : S.waitingTr ? `　翻訳しています（残り ${S.waitingTr}）` : ""), []];
  }
  if (S.mode === "loading") return [`準備しています… ${Math.round(S.progress * 100)}%`, []];
  if (S.pending) return [`文字にしています（残り ${S.pending}）`, []];
  if (canRap()) return ["", [["ラップ解説", startRap]]];
  if (S.mode === "ready") return ["「録音」を押すと、会話の記録が始まります。", []];
  return ["", []];
}

const dock = {};
function buildDock() {
  dock.bars = el("span.bars", {}, ...Array.from({ length: 5 }, () => el("i")));
  dock.text = el("span", { "aria-live": "polite" });
  dock.acts = el("span.row");
  dock.rec = icon("mic", "録音", () => (S.recording ? stopRecording() : startRecording()));
  dock.stop = icon("stop", "停止", stopRecording);
  dock.list = icon("list", "一覧", () => go({ kind: "home" }));
  dock.topic = icon("topic", "話題", toggleTopics);
  dock.lang = icon("globe", "翻訳", chooseLang);
  dock.shot = icon("camera", "スクショ", () => screenshot(false));
  dock.set = icon("gear", "設定", () => go({ kind: "settings" }));
  dock.pets = el("div.pets", { role: "group", "aria-label": "会話に入る動物" });
  $("dock").append(dock.pets, el("div.say", {}, dock.bars, dock.text, dock.acts), el("div.icons", {}, dock.rec, dock.stop, dock.list, dock.topic, dock.lang, dock.shot, dock.set));
}
/** 会話の画面に並ぶ、犬や猫のボタン。押すと会話に入り、もう一度押すと抜ける */
function drawPets() {
  dock.pets.hidden = page.kind !== "talk";
  if (dock.pets.hidden) return;
  const list = Object.entries(voices).filter(([, v]) => v.pet).sort(([, a], [, b]) => (b.house ? 1 : 0) - (a.house ? 1 : 0));
  const t = page.talk;
  dock.pets.replaceChildren(el("button.petb.freeb", { "aria-pressed": !!t.free, onclick: () => toggleFree(t) }, `🎙 フリー${t.free ? "中" : ""}`), ...list.map(([name, v]) => el("button.petb", { "aria-pressed": !!v.join, onclick: () => togglePet(name) }, `${PETS[v.pet][1]} ${name}${v.join ? " ✓" : ""}`)));
}
/** フリーモード（登録に関係なく、聞こえた会話を全部残す）と、★お気に入りだけを残すモードを切り替える */
function toggleFree(t) {
  t.free = !t.free; config.free = t.free; saveConfig(); saveTalk(t); drawPets();
  if (t.free) { engine.ask("tagger").catch(() => {}); say("フリーモードにしました。聞こえた会話を、全部文字にします。", [], 6); }
  else say(enrolled() ? "★お気に入りの声だけを、文字にします。" : "★お気に入りの声だけを残すモードです。まだ登録がありません。発言を長押しすると登録できます。", [], 8);
}
function togglePet(name) {
  const v = voices[name];
  v.join = !v.join; saveVoices(); drawPets();
  if (!v.join) { S.petHeard = []; say(`${name}が会話から抜けました。`, [], 5); return; }
  say(`${name}が入りました。「はい」などの返事に答えます。`, [], 8);
  if (!S.hearing) petCry([name, v], true);
}
const label = (b, text) => { if (b.lastChild.data !== text) b.lastChild.data = text; };
let shownActs = null;
function refresh() {
  if (!dock.text) return;
  const [text, acts] = status(), rec = !!S.recording;
  if (dock.text.textContent !== text) dock.text.textContent = text;
  if (acts !== shownActs && !(acts.length === shownActs?.length && acts.every((a, i) => a[0] === shownActs[i][0] && a[1] === shownActs[i][1]))) {
    dock.acts.replaceChildren(...acts.map(([t, f]) => btn(t, f, t === "ラップ解説" ? "s" : "plain.s")));
  }
  shownActs = acts;
  dock.bars.hidden = !rec;
  if (rec) [...dock.bars.children].forEach((b, i) => { b.style.height = `${Math.min(24, 4 + 130 * S.levels[i])}px`; });
  dock.rec.hidden = rec; dock.stop.hidden = !rec;
  dock.rec.disabled = S.mode === "loading" || S.mode === "check";
  dock.list.disabled = page.kind === "home";
  dock.set.disabled = page.kind === "settings" || rec;
  dock.shot.disabled = page.kind !== "talk" || !page.talk.messages.length;
  label(dock.topic, config.topicOn && xPeople.some((p) => p.posts.length) ? "話題 オン" : "話題");
  const lang = page.kind === "talk" ? page.talk.lang : config.lang;
  label(dock.lang, lang ? LANGS[lang][0] : "翻訳");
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
  sheet(el("h2", {}, title), el("div.gap"), box, el("div.row.end", {}, btn("やめる", closeSheet, "plain"), btn("決定", ok)));
  box.focus();
}

// ───────────── 画面の切り替え ─────────────
function go(to, push = true) {
  if (S.rapping) stopRap();
  closeSheet();
  page = to;
  if (push) history.pushState({ kind: to.kind, id: to.talk?.id }, "");
  draw();
}
addEventListener("popstate", (e) => {
  const s = e.state ?? { kind: "home" }, talk = s.kind === "talk" && (talks.find((t) => t.id === s.id) ?? S.recording);
  go(talk ? { kind: "talk", talk } : { kind: s.kind === "settings" ? "settings" : "home" }, false);
});
function draw() {
  ({ home: drawHome, talk: drawTalk, settings: drawSettings })[page.kind]();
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
  $("head").replaceChildren(el("img", { src: "icon-192.png", alt: "" }), el("div.names", {}, el("h1", {}, "ポチたま会話")));
  const box = [];
  if (S.mode === "need" || S.mode === "loading" || S.mode === "failed") box.push(prepareBox());
  if (S.recording && !talks.includes(S.recording)) box.push(talkCard(S.recording));
  byDate();
  for (const t of talks.slice(0, page.count ?? 60)) box.push(talkCard(t));
  if (talks.length > (page.count ?? 60)) box.push(el("div.row.mid", {}, btn(`もっと見る（残り ${talks.length - (page.count ?? 60)}）`, () => { page.count = (page.count ?? 60) + 60; drawHome(); }, "plain")));
  if (!talks.length && !S.recording) box.push(el("div.empty", {}, el("p", {}, "まだ記録はありません。"), el("p", {}, "話した会話が、題名と日時つきで", el("br"), "ここに並びます。")));
  $("main").replaceChildren(...box);
}
function prepareBox() {
  if (S.mode === "loading") return el("div.box", {}, el("h2", {}, "準備しています"), el("div.bar", {}, el("i", { id: "bar", style: `width:${S.progress * 100}%` })), el("p.small", {}, S.fetching ? "声を聞き取る部品を受け取っています。次からは、すぐに始まります。" : "声を聞き取る部品を開いています。"));
  const failed = S.mode === "failed";
  return el("div.box", {}, el("h2", {}, failed ? "準備できませんでした" : "はじめの準備"),
    el("p.small", { style: "margin:6px 0 14px" }, failed ? `${S.error}` : `声を文字にする部品（${sizeText(S.bytes)}）を、この端末に入れます。はじめの1回だけです。Wi-Fi につないでから始めてください。`),
    el("div.row", {}, btn(failed ? "もう一度" : "準備する", prepare), failed && config.size === "small" && btn("「標準」で試す", () => setSize("base"), "plain")));
}
function prepareBar() { const b = $("bar"); if (b) b.style.width = `${S.progress * 100}%`; else if (S.mode === "loading" && page.kind === "home") drawHome(); }
function talkCard(t) {
  const likes = t.messages.filter((m) => m.liked).length, who = [...new Map(t.messages.filter((m) => m.kind !== "topic").map((m) => [m.name, m])).values()].slice(0, 4);
  return el("button.talk", { onclick: () => go({ kind: "talk", talk: t }) },
    el("div", {}, el("h2", {}, heading(t)), el("span.small", {}, t === S.recording ? "録音中　" : "", `${whenOf(t).replace(`${new Date().getFullYear()}年`, "")}　${t.messages.length}件${t.free ? "　🎙フリー" : ""}`), likes ? el("span.hearts", {}, `♥ ${likes}`) : null),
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
  $("head").replaceChildren(round("back", "戻る", () => go({ kind: "home" })),
    el("button.names", { onclick: () => askText("題名を変える", heading(t), (v) => { t.title = v; t.by = "me"; saveTalk(t); drawHead(t); }, false) }, el("h1", {}, heading(t)), el("span.small", {}, whenOf(t))),
    t.messages.length ? round("trash", "この会話を削除", () => removeTalk(t)) : null || "");
  rows.clear();
  const list = [];
  let d = "";
  for (const m of t.messages) { const now = day(m.time); if (now !== d) list.push(el("div.day", {}, (d = now))); list.push(row(t, m)); }
  $("main").replaceChildren(...(list.length ? list : [el("div.empty", {}, el("p", {}, "話した言葉が、ここに並びます"), el("p.small", {}, "1回タッチで間違い直し、2回でいいね", el("br"), "長押しで、その声を★お気に入りに登録"))]));
  atEnd = true; stick();
}
const drawHead = (t) => { if (page.kind === "talk" && page.talk === t) $("head").querySelector("h1").textContent = heading(t); else if (page.kind === "home") drawHome(); };
function removeTalk(t) {
  if (t === S.recording) { say("録音を止めてから削除してください。"); return; }
  tell("この会話を削除しますか？", `「${heading(t)}」を消します。元には戻せません。`, [["やめる", "plain", null], ["削除", "danger", async () => {
    gone.add(t); talks = talks.filter((o) => o !== t);
    if (t.id) await store("talks", "readwrite", (s) => s.delete(t.id)).catch(() => {});
    go({ kind: "home" }); say("削除しました。");
  }]]);
}

const footOf = (m) => (m.kind === "topic" ? `X の投稿　${m.posted ?? ""}` : m.kind === "animal" ? (m.house ? "アプリの声" : "登録した声") : "");
const faceKey = (m) => (m.kind === "topic" ? `@${m.user}` : m.name);
/** ★はお気に入り（登録した声）、付いていないのはフリーモードで聞いた声 */
const whoOf = (m) => (m.kind === "topic" ? `${m.name}  @${m.user}` : m.guest || m.house ? m.name : `★ ${m.name}${m.sure ? "" : "（推定）"}`);
function row(t, m) {
  const c = color(m.color), mine = m.color === MINE && !m.kind, emo = isPet(m) ? PETS[m.pet][1] : m.kind ? "" : pickEmoji(japanese(m));
  const bub = el("div.bub", { style: `background:${m.guest ? "#fff" : c[0]}; --c:${c[1]}`, tabIndex: 0, role: "button" }, el("p", { lang: m.lang }, m.text));
  if (m.tr) bub.append(el("p.tr", { lang: m.trLang, style: `color:${c[2]}; border-color:${c[1]}55` }, m.tr));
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
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("このブラウザではマイクを使えません。Chrome か Safari の新しいものでお試しください。");
  await openAudio();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 } }); }
  catch (e) {
    throw new Error({ NotAllowedError: "マイクの使用が許可されていません。ブラウザの設定で、このページのマイクを許可してください。", NotFoundError: "マイクが見つかりません。接続を確かめてください。",
      NotReadableError: "マイクを開けませんでした。ほかのアプリが使っていないか確かめてください。" }[e.name] ?? `マイクを開けませんでした（${e.message}）`);
  }
  session("play-and-record");
  let from, node, came = false, closed = false;
  const mic = { rate: 0, last: now(), close() { if (closed) return; closed = true; if (node) node.port.onmessage = null; from?.disconnect(); stream.getTracks().forEach((t) => { t.onended = null; t.stop(); }); session("playback"); } };
  const connect = async () => {
    const c = await openAudio();
    if (!withMic.has(c)) { await c.audioWorklet.addModule("./mic.js?v=7"); withMic.add(c); }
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
    if (!came) throw new Error("マイクから音が届きません。ほかのアプリがマイクを使っていないか確かめてください。");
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
  sheet(el("h2", {}, "どちらで録音しますか？"),
    card("🎙 フリーモード", "登録はいりません。聞こえた会話を、全部文字にします。", () => { closeSheet(); startRecording(true); }, ".free"),
    card("★ お気に入り", people.length ? `登録した声だけを文字にします（${people.slice(0, 3).join("、")}${people.length > 3 ? ` ほか${people.length - 3}` : ""}）。` : "登録した声だけを文字にします。まだ登録がないので、先に登録します。", () => { closeSheet(); if (people.length) startRecording(false); else { go({ kind: "settings" }); addVoice(); } }),
    el("div.row.end", {}, btn("やめる", closeSheet, "plain")));
}
async function startRecording(free = null) {
  if (S.recording || S.rapping) return;
  if (S.mode !== "ready") { if (page.kind !== "home") go({ kind: "home" }); say(S.mode === "need" ? "先に「準備する」を押してください。" : "準備が終わるまでお待ちください。"); return; }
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
      const done = petSound() ? seg.s.skip(block.length) : busy() ? (seg.s.speaking ? seg.s.flush() : null) : seg.s.feed(block, level);
      S.hearing = seg.s.speaking;
      if (S.hearing) S.lastVoice = now();
      if (done) recognize(talk, done);
    }, () => { stopRecording(); tell("マイクが使えなくなりました", "録音を止めました。ここまでの会話は保存してあります。"); });
    S.mic = mic; S.seg = seg;
  } catch (e) { refresh(); tell("録音を始められません", e.message); return; }
  S.recording = talk; S.silentSince = null; S.untitled = null;
  S.lastTalk = S.lastVoice = now(); S.lastJoin = -1e9; S.unanswered = []; S.topicsInARow = 0; S.prepared = null;
  S.lastCry = S.lastTalk - 20; S.nextCry = S.lastTalk + 20 + Math.random() * 30; S.petHeard = [];
  if (!talk.messages.length) talk.lang = config.lang;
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
      for (const z of zones) if (!gone.has(talk)) addCry(talk, z, start, audio.slice(z.a, z.b));
      for (const [f, t] of rest) {
        const part = audio.slice(f, t);
        for (const q of free ? await listenFree(talk, part, people) : await engine.ask("split", { audio: part, people })) {
          const a = q.a + f, b = q.b + f, clip = audio.slice(a, b), short = clip.length < TALKING, lang = await whichLang(talk, q.name, clip);
          let text = await engine.ask("write", { audio: clip, lang, prompt: lang === "ja" ? hint(short) : "" });
          if (/^(笑|w+|ｗ+)$/.test(text)) text = "（笑）";
          // とても短い音は、「はい」「うん」のような返事のときだけ残す（物音を発言にしない）
          if (!text || gone.has(talk) || (voiced < 0.2 && !(isReply(text) && (free || (await engine.ask("hum", { audio: clip })) > 0.045)))) continue;
          addMessage(talk, { name: q.name, text, time: start + a / 16, color: q.guest ? guestColor(q.guest) : voices[q.name]?.color ?? BLUE, sure: q.sure, lang, tr: "", trLang: "", liked: false, before: "", ...(q.guest ? { guest: q.guest } : {}) }, clip);
        }
      }
      if (free) joinGuests(talk);
    } catch (e) { say(`文字にできなかった発言があります（${e.message}）`); }
    S.pending--;
    titleWhenDone(); refresh();
  });
}
/** フリーモード: 人の声らしければ、話し手ごとに分ける。登録していない人は「Aさん」「Bさん」と呼び分ける */
async function listenFree(talk, audio, people) {
  const g = await engine.ask("talking", { audio });
  if (audio.length < 1.5 * 16000 ? g.voice < 0.05 && g.hum < 0.045 : g.voice < 0.15 && !(g.hum > 0.3 && g.voice + g.other === 0)) return [];
  const book = guestsOf(talk), parts = await engine.ask("splitFree", { audio, people, guests: book.vecs() }), ids = book.place(parts);
  return parts.map((q, i) => (ids[i][0] === "@" ? { ...q, name: ids[i].slice(1) } : { ...q, name: `${ids[i]}さん`, guest: ids[i], sure: true }));
}
/** 聞くうちに同じ人だと分かった声をまとめ、声の特徴を会話と一緒に残す */
function joinGuests(talk) {
  const book = guestsOf(talk), to = book.merge();
  talk.guests = book.list.map((g) => ({ id: g.id, n: Math.round(g.n * 10) / 10, sum: g.sum.map((v) => Math.round(v * 1e4) / 1e4) }));
  let hit = false;
  for (const m of talk.messages) if (m.guest && !m.pet && to[m.guest]) { m.guest = to[m.guest]; m.name = `${m.guest}さん`; m.color = guestColor(m.guest); hit = true; }
  saveTalk(talk);
  if (hit && page.kind === "talk" && page.talk === talk) redraw(talk);
}
/** その場で鳴いた声。登録した動物なら、声の近いほうの名前にする */
function addCry(talk, z, start, clip) {
  const near = Object.entries(voices).filter(([, v]) => v.pet === z.kind && !v.house).map(([n, v]) => [n, v, v.vec.reduce((s, e, i) => s + e * z.vec[i], 0)]).sort((p, q) => q[2] - p[2])[0];
  if (!near && !talk.free) return;
  addMessage(talk, { name: near?.[0] ?? PETS[z.kind][0], text: z.text, time: start + z.a / 16, color: near?.[1].color ?? { dog: 2, cat: 4, bird: 5 }[z.kind] ?? 3, sure: true, lang: "ja", tr: "", trLang: "", liked: false, before: "", kind: "cry", pet: z.kind, ...(near ? {} : { guest: z.kind }) }, clip);
}
const hint = (short = false) => { const names = [...xPeople.map((p) => callName(p.name)), ...Object.entries(voices).filter(([, v]) => !v.house || v.join).map(([n]) => n)].filter((n) => n !== "わたし"); return HINT + (names.length ? names.join("、") + "。" : "") + (short ? "はい。うん。いいえ。ううん。ええ。違う。へえ。" : ""); };
/** 日本語か、翻訳の相手の言葉か。同じ人がこれまで話した言葉を、少しだけ優先する */
async function whichLang(talk, name, audio) {
  if (!talk.lang) return "ja";
  const said = talk.messages.filter((m) => m.name === name).slice(-10).map((m) => m.lang);
  return engine.ask("which", { audio, langs: Object.fromEntries(["ja", talk.lang].map((k) => [k, 1 + said.filter((l) => l === k).length])) });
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
  S.topicsInARow = 0; S.unanswered = [...S.unanswered, m].slice(-4); S.petHeard = [...S.petHeard, { m, at: now() }].slice(-4);
  saveTalk(talk); added(talk, m); translate(talk, m);
}

// ───────────── 文章のわかる AI（ブラウザに入っているもの。端末の中だけで動く） ─────────────
const AI = {
  state: "none",                                     // none: 使えない / empty: まだ入っていない / ready
  opts: { expectedInputs: [{ type: "text", languages: ["ja"] }], expectedOutputs: [{ type: "text", languages: ["ja"] }] },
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
    const order = "あなたは音声認識の校正係です。会話の1つの発言に、同じ読みの漢字の取り違え（例: 空腹→空服、橋→箸）や聞き間違いがないかを、前後の会話から判断して直してください。言い回し・口調・意味は変えず、言葉を足したり削ったりしないでください。間違いがなければ、そのまま返してください。答えは JSON で、キー \"text\" に直した発言だけを入れてください。";
    return this.ask(order, ["【前の会話】", ...(before.length ? before : ["（なし）"]), "", "【後の会話】", ...(after.length ? after : ["（なし）"]), "", ...(heard && heard !== text ? ["【同じ音声をもう一度聞き取った結果（参考）】", heard, ""] : []), "【直す発言】", text].join("\n"), { text: "string" }).then((r) => r.text);
  },
  title(lines) {
    const order = "友だちどうしの会話に、思い出として見返しやすい題名を1つ付けてください。日本語で15文字以内、何の話だったかが分かる言葉にします。かぎかっこや句点は付けません。答えは JSON で、キー \"title\" に入れてください。";
    return this.ask(order, lines.join("\n").slice(-3000), { title: "string" }).then((r) => r.title.replace(/^[「」『』。 ]+|[「」『』。 ]+$/g, ""));
  },
  async pickTopic(lines, posts) {
    const order = "友だちどうしのおしゃべりが途切れました。次の投稿の中から、会話の流れに合うもの、なければ気軽に話せるものを1つ選び、番号を pick に入れてください。仕事・お金・政治・病気・人の悪口・個人の事情にかかわる投稿は選びません。選べるものがなければ pick は 0 にします。question には、その投稿をきっかけに場の人へ投げかける、20文字以内のやさしい質問を日本語で入れてください。投稿にないことは書きません。答えは JSON で返してください。";
    const r = await this.ask(order, ["【これまでの会話】", ...(lines.length ? lines : ["（まだありません）"]), "", "【投稿】", ...posts.map((p, i) => `${i + 1}. ${p.slice(0, 200)}`)].join("\n"), { pick: "integer", question: "string" });
    return [r.pick > 0 && r.pick <= posts.length ? r.pick - 1 : -1, r.question.slice(0, 40)];
  },
  async rap(lines) {
    const order = "友だちどうしの会話を、ラップ調で短く説明する歌詞を日本語で作ってください。フレーズは4つ（l1〜l4）で、ゆっくり語る口調にします。どれもひらがなにして8〜10音。言葉の切れ目に半角の空白を1つ入れ、4つとも最後の2音をそろえて韻を踏みます（例: はじまった、わらった、わかった）。n1〜n4 には、そのフレーズが説明している発言の番号を、会話の順に入れます。会話にないことは書きません。mood は、ふだんのおしゃべりなら fun。言い合いやけんかなら fight にして、スポーツの実況のように明るく歌い、どちらの味方もせず、悪口は書かず、最後は仲直りを応援します。暴力・いじめ・病気・死・別れなど、ふざけてはいけない内容なら grave にします。答えは JSON で返してください。";
    const g = await this.ask(order, lines.map((t, i) => `${i + 1}. ${t.slice(0, 120)}`).join("\n"), { mood: "string", l1: "string", n1: "integer", l2: "string", n2: "integer", l3: "string", n3: "integer", l4: "string", n4: "integer" });
    const found = [1, 2, 3, 4].map((i) => [g[`l${i}`].replace(/^[。、]+|[。、]+$/g, ""), Math.min(Math.max(g[`n${i}`] || 1, 1), lines.length) - 1]);
    if (!["fun", "fight", "grave"].includes(g.mood) || !found.every(([t]) => t.length >= 4 && t.length <= 24)) throw new Error("歌詞の形が合いませんでした");
    return { mood: g.mood, lines: found };
  },
};

// ───────────── 翻訳（ブラウザに入っている翻訳の機能。端末の中だけで動く） ─────────────
const canTranslate = "Translator" in self, trans = new Map();
const bcp = (c) => (c === "zh" ? "zh-Hans" : c === "zh-TW" ? "zh-Hant" : c);
function translator(src, dst) {
  const key = `${src}>${dst}`;
  if (!trans.has(key)) trans.set(key, self.Translator.create({ sourceLanguage: bcp(src), targetLanguage: bcp(dst), monitor: (m) => m.addEventListener("downloadprogress", (e) => { if (e.loaded < 1) say(`翻訳の部品を受け取っています… ${Math.round(e.loaded * 100)}%`, [], 60); }) })
    .catch((e) => { trans.delete(key); throw e; }));
  return trans.get(key);
}
function chooseLang() {
  const t = page.kind === "talk" ? page.talk : null, cur = t ? t.lang : config.lang;
  sheet(el("h2", {}, "翻訳する言葉"), el("p.small", {}, "日本語と、選んだ言葉を互いに訳して、発言の下に出します。"),
    el("div.langs", {}, btn("翻訳しない", () => setLang(""), cur ? "plain.s" : "s"), Object.entries(LANGS).map(([k, v]) => btn(`${v[0]} ${v[1]}`, () => setLang(k), cur === k ? "s" : "plain.s"))),
    el("div.row.end", {}, btn("閉じる", closeSheet, "plain")));
}
async function setLang(code) {
  const t = page.kind === "talk" ? page.talk : null;
  config.lang = code; saveConfig();
  if (t) { t.lang = code; saveTalk(t); }
  closeSheet();
  if (!code) { say("翻訳しない設定にしました。"); return; }
  const name = LANGS[code][0];
  if (!canTranslate) { say(`${name}も聞き取ります。翻訳の表示は、パソコンの新しい Chrome か Edge で開くと使えます。`, [], 20); return; }
  say(`日本語と${name}を、互いに翻訳します。`);
  try { await Promise.all([translator("ja", code), translator(code, "ja")]); }      // 初回の受け取りは、ボタンを押した直後にしか始められない
  catch (e) { say(e.name === "NotSupportedError" ? `このブラウザでは、日本語と${name}の翻訳が使えません。` : `翻訳を準備できませんでした（${e.message}）`, [], 20); return; }
  say(`日本語と${name}を、互いに翻訳します。`);
  if (t) for (const m of t.messages.toReversed()) translate(t, m);
}
const WAITING = "翻訳しています…";
async function translate(t, m) {
  const dst = m.lang === "ja" ? t.lang : "ja";
  if (m.kind || !t.lang || !canTranslate || (m.tr && m.trLang === dst && m.tr !== WAITING)) return;
  const text = m.text;
  S.waitingTr++;
  m.tr = WAITING; m.trLang = dst; changed(t, m);
  try {
    const got = await (await translator(m.lang, dst)).translate(text);
    if (m.text === text && m.trLang === dst) m.tr = got;      // 待つ間に直されたり、言葉が変わったりしていないか
  } catch (e) {
    if (m.tr === WAITING) m.tr = m.trLang = "";
    if (e.name === "NotAllowedError") say("翻訳の部品を受け取ります。", [["始める", () => setLang(t.lang)]], 60);
    else say(`翻訳できませんでした（${e.message}）`);
  }
  S.waitingTr--;
  saveTalk(t); changed(t, m); refresh();
}

/** 録音が終わり、文字起こしも済んだら、AI に題名を付けてもらう */
async function titleWhenDone() {
  const t = S.untitled;
  if (!t || S.pending) return;
  S.untitled = null;
  const said = saidOf(t);
  if (t.by === "me" || said.length < 3 || AI.state !== "ready") return;
  try { const v = await AI.title(said.map((m) => japanese(m) || m.text)); if (v && v.length <= 30 && t.by !== "me") { t.title = v; t.by = "ai"; saveTalk(t); drawHead(t); } } catch { /* 言葉から付けた題名のまま */ }
}

// ───────────── 長押しで、★お気に入りに登録 ─────────────
function favorite(t, m) {
  if (S.rapping || m.kind === "topic" || m.kind === "animal") return;
  if (!m.guest) { say(`「${m.name}」は、★お気に入りに登録してあります。`, [], 6); return; }
  const clip = sounds.get(m), mine = Object.values(voices).some((v) => v.color === MINE);
  if (m.kind === "cry") {                            // フリーモードで鳴いた、本物の動物
    if (!clip) { tell("登録できません", "鳴き声の音が残っていません。録音したすぐあとの会話から登録できます。"); return; }
    const raw = Float32Array.from(clip, (v) => v / 32767);
    engine.ask("cry", { audio: raw, kind: m.pet }).then((r) => nameVoice({ pet: m.pet, vec: r.vec, cries: [{ rate: 16000, pcm: keepCry(raw, 16000), text: m.text }], on: true, talk: t, guest: m.guest, was: m.name }), (e) => say(`登録できませんでした（${e.message}）`));
    return;
  }
  const g = guestsOf(t).list.find((v) => v.id === m.guest);
  if (!g) { tell("登録できません", "声の特徴が残っていません。この端末で録音した会話から登録できます。"); return; }
  nameVoice({ vec: guestsOf(t).vec(m.guest), on: !mine, talk: t, guest: m.guest, was: m.name, short: g.n < 4, clip });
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
  if (m.kind) { window.open(`https://x.com/${encodeURIComponent(m.user)}`, "_blank", "noopener"); return; }      // X の人の話題なら、その人の X を開く
  if (fixing.has(m)) return;
  const byHand = ["手で直す", () => edit(t, m)], clip = S.mode === "ready" ? sounds.get(m) : null, useAI = AI.state === "ready" && m.lang === "ja";
  if (!clip && !useAI) { edit(t, m); return; }       // 手がかりがないので、手で直してもらう
  const said = saidOf(t), i = said.indexOf(m), before = said.slice(Math.max(0, i - 6), i), after = said.slice(i + 1, i + 5), near = (ms) => ms.map((o) => `${o.name}: ${o.text}`);
  const same = [...after, ...before].filter((o) => o.lang === m.lang).map((o) => o.text).join("").slice(-160), old = m.text;      // 直前の会話が最後に来る順
  let text = old, error = null;
  fixing.add(m);
  rows.get(m)?.querySelector(".bub").classList.add("fixing");
  say("前後の会話から確かめています…", [], 60);
  try {
    if (clip) {
      const heard = await engine.ask("write", { audio: Float32Array.from(clip, (v) => v / 32767), lang: m.lang, prompt: same || HINT });
      if (heard.length >= old.length / 2 && heard.length <= old.length * 2) text = heard;
    }
    if (useAI) { const v = await AI.correct(old, text, near(before), near(after)); if (isSmallFix(old, v) || isSmallFix(text, v)) text = v; }
  } catch (e) { error = e; }
  fixing.delete(m);
  changed(t, m);
  if (m.text !== old || gone.has(t)) return;         // 待つ間に手で直された
  const plain = (s) => s.replace(/[\s。、，．,.!?！？]/g, "");
  if (plain(text) === plain(old)) { say(error ? `確かめられませんでした（${error.message}）` : "前後の会話から確かめました。直すところは見つかりませんでした。", [byHand]); return; }
  rewrite(t, m, text);
  say(`直しました: ${showFix(old, text)}`, [["元に戻す", () => { rewrite(t, m, old); say("元に戻しました。", [byHand]); }], byHand]);
}
function rewrite(t, m, text) {
  m.before ||= m.text; m.text = text;
  if (m.before === text) m.before = "";
  const again = m.tr && canTranslate;
  if (again) m.tr = m.trLang = "";
  saveTalk(t); changed(t, m); drawHead(t);
  if (again) translate(t, m);
}
const edit = (t, m) => { quiet(); askText("発言を直す", m.text, (v) => rewrite(t, m, v)); };
function like(t, m) { m.liked = !m.liked; saveTalk(t); changed(t, m, m.liked); }

// ───────────── アプリの声 ─────────────
let sound = null, soundEnds = -1, soundIsPet = false;
const petSound = () => soundIsPet && (!!sound || now() < soundEnds + 0.25);
const busy = () => !!sound || now() < soundEnds + (soundIsPet ? 0.25 : 0.5);      // 話している間と、部屋の響きが消えるまでの少しの間
async function play({ audio, rate, speed = 1, pet = false }) {
  if (!S.recording && $("sheet").querySelector(".bars") === null) session("playback");
  const ctx = await openAudio(), b = ctx.createBuffer(1, audio.length, rate), s = ctx.createBufferSource();
  stopSound();
  b.copyToChannel(audio, 0);
  s.buffer = b; s.playbackRate.value = speed; s.connect(ctx.destination);
  const delay = 0.05, at = ctx.currentTime + delay;
  sound = s; soundIsPet = pet;
  s.start(at);
  return { ended: new Promise((r) => { s.onended = () => { if (sound === s) { sound = null; soundEnds = now(); } r(); } }), time: () => ctx.currentTime - at - (ctx.outputLatency || ctx.baseLatency || 0) };
}
function stopSound() { const s = sound; sound = null; if (s) { soundEnds = now(); try { s.stop(); } catch { /* もう止まっている */ } } }

// ───────────── 会話に入る X の人 ─────────────
const nameOf = (p) => callName(p.name);
/** 話せる投稿。まだ話していないものを選び、ひととおり話したら最初から */
function postsOf(person) {
  const good = xPeople.filter((p) => !person || p === person).flatMap((p) => p.posts.filter((q) => spoken(q.text).length >= 6 && !config.avoid.some((w) => q.text.includes(w))).map((q) => [p, q]));
  const fresh = good.filter(([, q]) => !config.used.includes(postMark(q)));
  return fresh.length ? fresh : good;
}
function toggleTopics() {
  if (!xPeople.some((p) => p.posts.length)) { tell("会話に入る X の人", "X の人を登録しておくと、その人の投稿の内容を、声に出して会話に入れます。", [["あとで", "plain", null], ["登録する", "", () => { if (S.recording) { say("録音を止めてから登録してください。"); return; } go({ kind: "settings" }); addX(); }]]); return; }
  setTopics(!config.topicOn);
  if (config.topicOn) say(`${xPeople.filter((p) => p.posts.length).map(nameOf).join("、")}さんが声で会話に入ります。名前を呼ぶと、すぐに話します。`, [["今すぐ", () => startTopic({ forced: true })]]);
  else say("X の人は話しません。");
}
function setTopics(on) { config.topicOn = on; saveConfig(); if (!on) { S.prepared = null; stopSound(); } else voicer.ask("load").then(quiet, (e) => say(`声を準備できませんでした（${e.message}）`, [], 20)); refresh(); }

/** 録音中に、X の人が会話に入る頃合いかを調べる。話している人をさえぎらない */
function maybeTopic() {
  if (busy() || S.hearing || S.pending || !S.recording || !config.topicOn || S.rapping) return;
  const t = now(), calm = t - S.lastVoice;
  if (S.prepared) { if (t > S.prepared.until) S.prepared = null; else if (calm > 0.8) enter(); return; }
  if (S.choosing) return;
  const fresh = S.unanswered;
  if (fresh.length && calm > 0.8) {
    const called = xPeople.find((p) => p.posts.length && fresh.some((m) => m.text.includes(nameOf(p))));
    if (called) { startTopic({ person: called }); return; }      // 名前を呼ばれた
  }
  if (fresh.length && calm > JOIN_PAUSE) {
    S.unanswered = [];
    if (t - S.lastJoin > JOIN_EVERY && fresh.some((m) => postsOf().some(([, q]) => commonWords(japanese(m), q.text).length))) { startTopic({ match: true }); return; }      // いまの話に合う投稿がある
  }
  if (S.topicsInARow < TOPICS_IN_A_ROW && t - Math.max(S.lastTalk, S.lastJoin, S.lastVoice) > config.topicWait) startTopic({});      // 会話が止まった
}

/** 投稿を1つ選んで声を作り、頃合いを見て話す */
async function startTopic({ forced = false, person = null, match = false }) {
  if (forced) { stopSound(); S.prepared = null; }
  if ((busy() && !forced) || S.choosing || S.rapping || S.composing) return;
  let pool = postsOf(person);
  const talk = S.recording ?? (page.kind === "talk" ? page.talk : null);
  S.unanswered = []; S.lastJoin = now();
  if (!pool.length) { say("話せる投稿がありません。「設定」で X の人の投稿を足してください。"); return; }
  const lately = talk ? saidOf(talk).slice(-4).map((m) => japanese(m) || m.text) : [], near = ([, q]) => lately.reduce((s, t, k) => s + commonWords(t, q.text).length * (k + 1), 0);
  pool = pool.map((v) => [near(v), Math.random(), v]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  if (match) pool = pool.filter((v) => v[0]);
  pool = pool.slice(0, 8).map((v) => v[2]);
  if (!pool.length) return;
  const asked = now();
  S.choosing = true;
  if (forced) say("声を用意しています…", [], 60);
  try {
    let i = 0, question = "";
    if (AI.state === "ready") try {
      [i, question] = await AI.pickTopic(talk ? saidOf(talk).slice(-8).map((m) => `${m.name}: ${japanese(m) || m.text}`) : [], pool.map(([, q]) => q.text));
      if (i < 0 && !forced && !person) return;       // いまの会話に合う投稿がなかった
      i = Math.max(0, i);
    } catch { i = 0; }
    const [who, post] = pool[i], words = spoken(post.text).replace(/(?<![。！？!?…])$/, "。");
    question ||= /[？?]$/.test(words) ? "" : "みんなは、どう？";
    const voice = await voicer.ask("talk", { text: `${nameOf(who)}さんの、Xから。${words}${question}`, kind: who.voice });
    if (!forced && !person && S.lastTalk > asked) return;      // 声を作っている間に、話が先へ進んだ
    S.prepared = { talk, who, post, question, voice, until: now() + 20 };
    if (forced) enter();
  } catch (e) { say(`声を作れませんでした（${e.message}）`, [], 30); }
  finally { S.choosing = false; }
}
/** 用意した声を出し、同時に会話にも載せる */
async function enter() {
  const { talk, who, post, question, voice } = S.prepared;
  S.prepared = null;
  let p;
  try { p = await play(voice); } catch (e) { say(`声を出せませんでした（${e.message}）`, [], 30); return; }
  config.used = [...config.used, postMark(post)].slice(-500); saveConfig();
  S.topicsInARow++;
  say(`${nameOf(who)}さんが話しています`, [["止める", stopSound]], 90);
  if (talk && !gone.has(talk) && liveOf(talk).length) {
    const m = { name: who.name, text: post.text, time: Date.now(), color: WHITE, sure: true, lang: "ja", tr: question, trLang: "ja", liked: false, before: "", kind: "topic", user: who.user, posted: post.date };
    talk.messages.push(m); saveTalk(talk); added(talk, m);
  }
  await p.ended;
  S.lastJoin = S.lastVoice = now(); quiet();
}

// ───────────── ラップ解説 ─────────────
const canRap = () => page.kind === "talk" && saidOf(page.talk).length >= 2 && !S.recording && !S.pending && !S.composing && !S.rapping && !S.choosing && !sound;
async function startRap() {
  if (!canRap()) return;
  const t = page.talk, said = saidOf(t);
  S.composing = true;
  openAudio().catch(() => {});                       // 音を出す許可は、ボタンを押した直後にもらう
  say("ラップを作っています…", [], 90);
  try {
    let rap = t.rap?.v === RAP_VERSION && t.rap.count === said.length ? t.rap : null;
    if (!rap && AI.state === "ready") try {
      const some = said.slice(-60), off = said.length - some.length, r = await AI.rap(some.map((m) => `${m.name}: ${japanese(m) || m.text}`));
      rap = { mood: r.mood, lines: r.mood === "grave" ? [] : r.lines.map(([s, i]) => [s, i + off]) };
    } catch { /* うまく作れなければ、決まった形の歌詞にする */ }
    rap ??= rapWords(said);
    if (rap.mood === "grave") { say("大切な話のようなので、今回はラップをお休みします。"); return; }
    const song = await voicer.ask("rap", { lines: rap.lines.map(([s]) => s), fight: rap.mood === "fight" });
    t.rap = { v: RAP_VERSION, mood: rap.mood, count: said.length, lines: rap.lines }; saveTalk(t);
    quiet();
    if (page.kind === "talk" && page.talk === t && !S.recording) await playRap(t, rap, said, song);
  } catch (e) { say(`ラップを作れませんでした（${e.message}）`, [], 20); }
  finally { S.composing = false; refresh(); }
}
async function playRap(t, rap, said, song) {
  const words = rap.lines.map(([s]) => el("b", {}, s)), key = {};
  const p = await play(song);
  S.rapping = key;
  sheet(el("div.lyrics", {}, el("span.small", {}, rap.mood === "fight" ? "けんか実況ラップ" : "ラップ解説"), words), el("div.row.mid", {}, btn("止める", stopRap, "plain.s")));
  let shown = -1;
  const step = () => {
    if (S.rapping !== key) return;
    const at = p.time(), i = song.cues.filter((c) => at >= c - 0.12).length - 1;      // 歌い出しの少し前に、動き始める
    if (i >= 0) {
      const e = rows.get(said[rap.lines[i][1]]);
      if (i !== shown) {
        shown = i;
        words.forEach((w, k) => w.classList.toggle("on", k === i));
        document.querySelectorAll(".m.sing").forEach((o) => o !== e && o.classList.remove("sing", "big"));
        e?.classList.add("sing");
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
    it.emo = isPet(m) ? PETS[m.pet][1] : m.kind ? "" : pickEmoji(japanese(m));
    font(26);
    const max = W - 16 - 72 - 34 - (it.emo ? Math.max(48, g.measureText(it.emo).width + 7) : 48);      // 絵文字の場所を空けておく
    it.text = wrap(m.text, fs, max); it.tr = m.tr && m.tr !== WAITING ? wrap(m.tr, 21, max) : [];
    font(fs); it.w = Math.max(...it.text.map((s) => g.measureText(s).width)); font(21); it.w = Math.max(it.w, ...it.tr.map((s) => g.measureText(s).width)); font(15);
    if (footOf(m)) it.w = Math.max(it.w, g.measureText(footOf(m)).width);
    it.nameY = y + 14; it.y = y + 28; it.h = 22 + it.text.length * 35 + (it.tr.length ? 13 + it.tr.length * 31 : 0) + (footOf(m) ? 24 : 0);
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
    if (it.tr.length) { g.strokeStyle = c[1] + "55"; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 17, ty - 11); g.lineTo(x + w - 17, ty - 11); g.stroke(); ty += 10; g.fillStyle = c[2]; font(21); for (const s of it.tr) { g.fillText(s, x + 17, ty); ty += 31; } }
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
  if (!blob) { say("画像を作れませんでした。"); return; }
  const s = new Date(), file = new File([blob], `ポチたま会話_${s.getFullYear()}${two(s.getMonth() + 1)}${two(s.getDate())}_${two(s.getHours())}${two(s.getMinutes())}${two(s.getSeconds())}.png`, { type: "image/png" });
  const url = URL.createObjectURL(blob), note = el("p.small", {}, cut ? "新しいほうの150件を画像にしました。送り先を選んでください。" : "送り先を選んでください。"), text = `${heading(t)}（${day(t.messages[0].time)}）`;
  const save = () => el("a", { href: url, download: file.name }).click();
  const copy = async () => { try { await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); return true; } catch { return false; } };
  const share = async () => { try { await navigator.share({ files: [file], text }); } catch (e) { if (e.name !== "AbortError") note.textContent = "送れませんでした。「保存」してから、X や LINE で画像を選んでください。"; } };
  const toX = async () => { const w = window.open(`https://x.com/intent/tweet?text=${encodeURIComponent(heading(t))}`, "_blank", "noopener"), ok = await copy(); if (!ok) save(); note.textContent = ok ? "画像をコピーしました。開いた X の画面で貼り付け（Ctrl+V）てください。" : "画像を保存しました。開いた X の画面で選んでください。"; return w; };
  const toLine = async () => { const ok = await copy(); if (!ok) save(); note.textContent = ok ? "画像をコピーしました。LINE のトークで貼り付け（Ctrl+V）てください。" : "画像を保存しました。LINE のトークで選んでください。"; };
  const direct = PHONE && navigator.canShare?.({ files: [file] });
  sheet(el("div.shot", {}, el("img", { src: url, alt: "できた画像" }), el("div", {}, el("h2", {}, "画像ができました"), note)),
    el("div.icons", {}, direct ? icon("post", "X・LINE", share) : [icon("post", "X に送る", toX), icon("chat", "LINE", toLine)], icon("copy", "コピー", async () => { note.textContent = (await copy()) ? "画像をコピーしました。" : "このブラウザではコピーできません。「保存」を使ってください。"; }), icon("save", "保存", save)),
    el("div.row.mid", { style: "margin-top:14px" }, btn(all ? "見えているところだけ" : "会話をぜんぶ", () => { closeSheet(); if (all) requestAnimationFrame(() => screenshot(false)); else screenshot(true); }, "plain.s"), btn("閉じる", closeSheet, "plain.s")));
  onSheetClose = () => setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// ───────────── 設定 ─────────────
let note = "";
function person(name, key, n, sub, onclick) { return el("button.person", { onclick }, face(name, key, n), el("b", {}, name), sub ? el("span.small", {}, sub) : ""); }
const plusMark = () => svg('<path d="M12 5v14M5 12h14" stroke="#2f66dd" stroke-width="1.8" stroke-linecap="round"/>', 24, 'style="width:.62em; height:.62em"');
const plus = (onclick) => el("button.person", { onclick }, el("span.face.add", {}, plusMark()), el("b", {}, "追加"));
function drawSettings() {
  $("head").replaceChildren(round("back", "戻る", () => history.back()), el("div.names", {}, el("h1", {}, "設定")));
  const wait = [[15, "15秒"], [30, "30秒"], [60, "1分"], [180, "3分"]];
  const set = (...k) => el("section.set", {}, ...k);
  const box = [
    set(el("h2", {}, "★ お気に入り"), el("p.small", { id: "note" }, note || "「追加」から、すぐ録音して登録できます。犬や猫の声も登録できます。フリーモードの会話では、発言を長押ししても登録できます。"),
      el("div.people", {}, Object.entries(voices).sort(([, a], [, b]) => (a.house ? 1 : 0) - (b.house ? 1 : 0)).map(([n, v]) => person(n, n, v.color, v.pet ? `${PETS[v.pet][0]}${v.join ? "・参加" : ""}` : v.color === MINE ? "自分" : "", () => (v.pet ? editPet(n) : editPerson(n)))), plus(() => addVoice()), el("button.person", { onclick: () => addVoice("dog") }, el("span.face.add", {}, el("span", { style: "font-size:.5em; margin:0" }, "🐾")), el("b", {}, "動物")))),
    set(el("h2", {}, "会話に入る X の人"), el("p.small", {}, "その場にいなくても、投稿の内容を声に出して会話に入ります。話に合う投稿があるとき、名前を呼ばれたとき、会話が止まったときに話します。"),
      el("div.people", {}, xPeople.map((p) => person(p.name, `@${p.user}`, WHITE, `投稿 ${p.posts.length}件`, () => editX(p))), plus(() => addX())),
      xPeople.length ? [toggle("声で会話に入る", config.topicOn, setTopics), el("div.row", { style: "margin:8px 0 12px" }, el("span.small", {}, "会話が止まったら"), wait.map(([s, t]) => btn(t, () => { config.topicWait = s; saveConfig(); drawSettings(); }, config.topicWait === s ? "s" : "plain.s"))),
        el("div.row", {}, btn("試しに聞く", () => startTopic({ forced: true }), "plain.s"), btn("話題にしない言葉", () => askText("話題にしない言葉（この言葉を含む投稿は話しません）", config.avoid.join("、"), (v) => { config.avoid = v.split(/[、,\s]+/).filter(Boolean); saveConfig(); }), "plain.s"))] : ""),
    set(el("h2", {}, "聞き取り"), el("p.small", {}, "「くわしい」は漢字の間違いが減りますが、部品が大きく（約282MB）、文字になるまでに時間がかかります。パソコン向きです。"),
      el("div.row", { style: "margin-top:10px" }, Object.entries(SIZES).map(([k, v]) => btn(v, () => setSize(k), config.size === k ? "s" : "plain.s"))),
      el("p.small", { style: "margin-top:8px" }, { ready: "使えます。", loading: "準備しています…", need: "まだ準備していません。", failed: `準備できませんでした。${S.error ?? ""}`, check: "" }[S.mode]), S.mode === "need" || S.mode === "failed" ? btn("準備する", () => { prepare(); go({ kind: "home" }); }, "s") : ""),
    set(el("h2", {}, "翻訳と修正の AI"), el("p.small", {}, canTranslate ? "翻訳: このブラウザで使えます。" : "翻訳: このブラウザでは使えません。パソコンの新しい Chrome か Edge で開くと使えます。"),
      el("p.small", {}, { ready: "文章の AI: 使えます。前後の会話からの直し、題名、ラップの歌詞に使います。", empty: "文章の AI: 準備すると、漢字の直し・題名・歌詞が良くなります。Chrome が約4GBの部品を受け取ります（空き容量が22GB以上必要です）。",
        none: "文章の AI: この端末では使えません。なくても、直し・題名・ラップは動きます。" }[AI.state]), AI.state === "empty" ? btn("準備する", async () => { try { say("AI の部品を受け取っています…", [], 600); await AI.pull((v) => say(`AI の部品を受け取っています… ${Math.round(v * 100)}%`, [], 600)); say("AI が使えるようになりました。"); } catch (e) { say(`AI を準備できませんでした（${e.message}）`, [], 20); } drawSettings(); }, "s") : ""),
    set(el("h2", {}, "記録の持ち運び"), el("p.small", {}, "記録は、このブラウザの中だけにあります。機種を変えるときや、念のための控えに使います。書き出したファイルには、会話と声の特徴が入っています。"),
      el("div.row", { style: "margin-top:10px" }, btn("書き出す", exportAll, "plain.s"), btn("読み込む", importAll, "plain.s"))),
    set(el("h2", {}, "このアプリについて"), el("p.small", {}, "声の聞き取り・話した人の判別・声づくりは、すべてこの端末の中で行います。会話の音や文字を、外へ送りません。"),
      el("p.small", { style: "margin-top:8px" }, "使っているもの: ポチの声（plingativator さんの「dogbarks.wav」、CC BY 3.0、低く加工）、たまの声（CC0）、Whisper（MIT）、WeSpeaker の話者モデル（CC BY 4.0、VoxCeleb で学習）、CED-Tiny（鳴き声の聞き分け、Apache 2.0）、ONNX Runtime Web（MIT）、Open JTalk・hts_engine_API（修正 BSD）、声「Mei」「nitech_jp_atr503_m001」（CC BY 3.0）。くわしくは ", el("a", { href: "LICENSES.txt", target: "_blank", rel: "noopener" }, "LICENSES"), `。　（版 ${VERSION}）`)),
  ];
  const top = $("main").scrollTop, was = $("main").dataset.page === "settings";
  $("main").replaceChildren(...box); $("main").dataset.page = page.kind;
  $("main").scrollTop = was ? top : 0;
}
async function setSize(k) {
  if (k === config.size && S.mode !== "failed") return;
  if (S.recording || S.pending) { say("録音と文字起こしが終わってから変えてください。"); return; }
  config.size = k; saveConfig(); engine.stop(); S.mode = "check"; draw();
  await check();
  if (S.mode === "need") { go({ kind: "home" }); }
}
const freeColor = (name) => {                        // 青は Grok に取っておき、ほかの人には最後に回す
  if (/^(grok|グロック)$/i.test(name)) return BLUE;
  const used = Object.values(voices).filter((v) => !v.house).map((v) => v.color), n = (c) => used.filter((u) => u === c).length;
  return [2, 3, 4, 5, BLUE].reduce((a, b) => (n(b) < n(a) ? b : a));
};
const saveVoices = () => kvPut("voices", voices), saveFaces = () => kvPut("faces", faces), saveX = () => kvPut("x", xPeople);
/** 自分は1人だけ。前の「自分」は左側に移す */
function setMine(name, mine) {
  if (mine) for (const [n, v] of Object.entries(voices)) if (v.color === MINE && n !== name) v.color = freeColor(n);
  voices[name].color = mine ? MINE : voices[name].color === MINE ? freeColor(name) : voices[name].color;
}

/** 声の登録のはじめ。「声を登録」を押すと、すぐ録音が始まる（名前は録れたあとで入れる） */
function addVoice(pet = "") {
  if (S.recording) { say("録音を止めてから登録してください。"); return; }
  if (S.mode !== "ready") { tell("先に準備をしてください", "一覧の画面の「準備する」を押すと、声を登録できるようになります。", [["OK", "", () => go({ kind: "home" })]]); return; }
  const pick = (k, text) => el(`button.pick${pet === k || (k === "dog" && text === "🐾 動物" && pet) ? ".on" : ""}`, { onclick: () => addVoice(k) }, text);
  sheet(el("h2", {}, "★ だれの声をお気に入りにしますか？"), el("div.picks", {}, pick("", "🙂 人"), pick("dog", "🐾 動物")),
    pet && el("div.picks.sub", {}, Object.entries(PETS).map(([k, [name, mark]]) => pick(k, `${mark} ${k === "other" ? "ほか" : name}`))),
    el("p.small", { style: "margin:12px 0" }, pet ? "押すと、すぐ録音が始まります。鳴くと自動で拾います。撮ってある動画からも選べます。名前は、そのあとで入れます。" : `押すと、すぐ録音が始まります。${ENROLL_SEC}秒ほど話してください。名前は、そのあとで入れます。`),
    el("button.b.wide", { onclick: () => (pet ? enrollPet({ pet }) : enroll({})) }, "声を登録"),
    el("div.row.end", {}, pet ? btn("動画・音声から", () => petFromFile({ pet }), "plain") : "", btn("やめる", closeSheet, "plain")));
}

/** 話し声だけを集め、十分にたまったら名前を入れてもらう。d.name があれば録り直し */
async function enroll(d) {
  const again = !!d.name, n = again ? voices[d.name].color : BLUE, ring = el("div.ring", {}, again ? face(d.name, d.name, n) : el("span.face", { style: `background:${color(BLUE)[1]}` }, el("span", {}, "🎤")));
  const words = el("h2", { style: "text-align:center" }, "どうぞ話してください"), under = el("p.small", { style: "text-align:center" }, `声が${ENROLL_SEC}秒ぶん集まると、自動で次に進みます`);
  const paint = (p) => { ring.style.background = `conic-gradient(${color(n)[1]} ${Math.min(1, p) * 360}deg, #e3e8f0 0)`; };
  let mic = null, over = false;
  paint(0);
  sheet(ring, words, under, el("div.row.mid", { style: "margin-top:14px" }, btn("やめる", () => { closeSheet(); tellNote("登録をやめました。"); }, "plain")));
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
        else if (now() - began > ENROLL_LIMIT) ng(new Error("声があまり聞こえませんでした。マイクに近づいて、もう一度お試しください。"));
      }, () => ng(new Error("マイクが使えなくなりました。"))).then((m) => { mic = m; if (over) m.close(); }, ng);
    });
    if (over) return;
    onSheetClose = null; mic.close();
    words.textContent = "声を覚えています…"; under.textContent = "";
    d.vec = await engine.ask("voice", { audio: to16k(glue(kept), mic.rate) });
    if (again) { voices[d.name].vec = d.vec; await saveVoices(); closeSheet(); tellNote(`★「${d.name}」の声を録り直しました。`); return; }
    const twin = Object.entries(voices).filter(([, v]) => !v.pet).map(([k, v]) => [k, v.vec.reduce((s, e, i) => s + e * d.vec[i], 0)]).sort((x, y) => y[1] - x[1])[0];
    d.twin = twin?.[1] > 0.6 ? twin[0] : ""; d.on = !Object.values(voices).some((v) => v.color === MINE);
    nameVoice(d);
  } catch (e) {
    mic?.close();
    if (over) return;
    onSheetClose = null;
    tell("登録できませんでした", e.message, [["やめる", "plain", null], ["もう一度", "", () => enroll(d)]]);
  }
}

/** 録れたあとに、名前とアイコンを決める */
function nameVoice(d) {
  const [kind, mark] = PETS[d.pet] ?? [], name = el("input", { type: "text", value: d.name ?? "", placeholder: d.pet ? { dog: "例: チロ", cat: "例: ミケ", bird: "例: ピーちゃん" }[d.pet] ?? "名前" : d.on ? "例: わたし" : "例: Grok", maxLength: 20, "aria-label": "名前" });
  const sw = toggle(d.pet ? "会話に入る" : "自分（右側に緑で表示）", d.on, (on) => { d.on = on; }), warn = el("p.small", { style: "color:#c02347" });
  const pic = el("button.person", { onclick: () => { d.name = name.value; pickImage((im) => { d.image = im ?? d.image; nameVoice(d); }); } });
  pic.append(d.image ? el("span.face", { style: `background-image:url(${d.image})` }) : el("span.face.add", { style: "background:var(--field)" }, d.pet ? el("span", { style: "font-size:.5em; margin:0" }, mark) : plusMark()), el("span.small", {}, "アイコン"));
  const done = () => {
    const n = name.value.trim();
    if (!n) { warn.textContent = "名前を入れてください。"; name.focus(); return; }
    if (voices[n]) { warn.textContent = "同じ名前がすでにあります。別の名前にしてください。"; return; }
    voices[n] = d.pet ? { pet: d.pet, vec: d.vec, cries: d.cries, join: d.on, color: freeColor(n) } : { vec: d.vec, color: freeColor(n) };
    if (!d.pet) setMine(n, d.on);
    if (d.image) { faces[n] = d.image; saveFaces(); }
    saveVoices(); navigator.storage?.persist?.().catch(() => {});
    if (d.pet) engine.ask("tagger").catch(() => {});
    closeSheet();
    if (d.guest) adopt(d.talk, d.guest, n);
    tellNote(`★「${n}」をお気に入りに登録しました。${d.pet && d.on ? "録音中に、返事に声で答えたり、たまに鳴いたりします。" : "続けて追加できます。"}`);
  };
  name.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) done(); };
  const others = d.guest && !d.pet ? Object.entries(voices).filter(([, v]) => !v.pet).map(([n]) => n) : [];
  sheet(el("h2", {}, d.guest ? "★ お気に入りに登録" : d.pet ? `${kind}の声が録れました` : "声が録れました"), el("p.small", {}, d.guest ? `「${d.was}」の声に、名前を付けます。この会話の「${d.was}」の発言も、その名前に変わります。${d.short ? "まだ声が短いので、聞き分けを間違えるかもしれません。あとで「設定」から録り直せます。" : ""}` : d.twin ? `「${d.twin}」と声が似ています。同じ人なら「やめる」を押してください。` : "名前を入れて、★お気に入りに登録します。"),
    d.clip && !S.recording ? el("div.row", { style: "margin-top:10px" }, btn("▶ この声を聞く", () => play({ audio: Float32Array.from(d.clip, (v) => v / 32767), rate: 16000 }).catch(() => {}), "plain.s")) : "",
    el("div.row", { style: "flex-wrap:nowrap; align-items:flex-start; margin-top:12px" }, pic, el("div", { style: "flex:1; min-width:0" }, name, warn)), sw,
    others.length ? el("div.row", { style: "margin-top:8px" }, el("span.small", {}, "登録してある人なら"), others.map((n) => btn(`★ ${n}`, () => {      // 別の人として聞こえていただけなら、その人の声に足す
      const v = voices[n], sum = v.vec.map((e, i) => e * 0.6 + d.vec[i] * 0.4), len = Math.hypot(...sum) || 1;
      v.vec = sum.map((e) => e / len); saveVoices(); closeSheet(); adopt(d.talk, d.guest, n); say(`「${d.was}」を「${n}」にしました。`);
    }, "plain.s"))) : "",
    el("div.row.end", {}, btn("やめる", () => { closeSheet(); tellNote("登録をやめました。"); }, "plain"), btn("★ 登録", done)));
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
const playCry = async (c, speed = 1) => play({ audio: Float32Array.from(c.pcm, (v) => v / 32767), rate: c.rate, speed, pet: true });

/** 拾った鳴き声の一覧。聞いて確かめ、使うものを選ぶ */
function cryList(d, items, after) {
  const box = el("div.cries"), ok = btn("決定", () => after());
  const draw = () => {
    box.replaceChildren(...items.map((c, i) => el("div.cry", {}, el("button.round", { "aria-label": `${i + 1}つめを聞く`, onclick: () => playCry(c).catch(() => {}) }, svg('<path d="M8 5v14l11-7z" fill="#2f66dd"/>')),
      el("div", {}, el("b", {}, c.known || c.use ? c.text : "この音"), c.known ? "" : el("span.small", {}, `${PETS[d.pet][0]}の声に聞こえませんでした`)), toggle("使う", c.use, (on) => { c.use = on; draw(); }))));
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
  if (d.name) { Object.assign(voices[d.name], { cries: d.cries, vec: d.vec }); await saveVoices(); closeSheet(); tellNote(`★「${d.name}」の声を録り直しました。`); return; }
  d.on = true; nameVoice(d);
};
async function hearCry(d, u) {
  const r = await engine.ask("cry", { audio: u.audio, kind: d.pet });
  return { ...r, rate: u.rate, pcm: keepCry(u.raw, u.rate), use: r.known };
}

/** 鳴くのを待って、鳴き声を拾う */
async function enrollPet(d) {
  const items = [], bars = el("span.bars", {}, ...Array.from({ length: 5 }, () => el("i"))), levels = [0, 0, 0, 0, 0];
  const title = el("h2", { style: "text-align:center" }, `${PETS[d.pet][1]} 鳴くのを待っています`), under = el("p.small", { style: "text-align:center", "aria-live": "polite" }, "鳴いたら自動で拾います。いくつか録ると、いろいろ鳴きます。");
  let mic = null, over = false;
  const stop = () => { over = true; mic?.close(); };
  const list = cryList(d, items, () => { onSheetClose = null; stop(); finishPet(d, items); });
  sheet(title, el("div.row.mid", { style: "margin:8px 0" }, bars), under, list.box,
    el("div.row.end", {}, btn("動画から", () => { onSheetClose = null; stop(); petFromFile(d); }, "plain"), btn("やめる", () => { closeSheet(); tellNote("登録をやめました。"); }, "plain"), list.ok));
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
          under.textContent = c.known ? `「${c.text}」を拾いました。続けて拾うか、「決定」を押してください。` : "音を拾いました。これが鳴き声なら「使う」にしてください。";
          list.draw(); $("sheet").scrollTop = 1e6;
        }).catch((e) => { waiting--; under.textContent = e.message; });
      }
      if (now() - began > 300) { stop(); under.textContent = "5分たったので、録音を止めました。"; }
    }, () => { stop(); under.textContent = "マイクが使えなくなりました。"; });
    if (over) mic.close();
  } catch (e) { if (!over) { onSheetClose = null; tell("登録できませんでした", e.message, [["やめる", "plain", null], ["もう一度", "", () => enrollPet(d)]]); } }
}
/** 撮ってある動画や音声から、鳴き声を拾う */
function petFromFile(d) {
  const f = el("input", { type: "file", accept: "video/*,audio/*" });
  f.onchange = async () => {
    const file = f.files[0];
    if (!file) return;
    const wait = el("p.small", {}, "鳴き声を探しています…");
    sheet(el("h2", {}, `${PETS[d.pet][1]} 動画・音声から`), wait);
    let left = false;
    onSheetClose = () => { left = true; };
    try {
      if (file.size > 400e6) throw new Error("大きすぎます。短く切り取った動画を選んでください。");
      const ctx = await openAudio(), b = await ctx.decodeAudioData(await file.arrayBuffer()).catch(() => { throw new Error("この動画からは音を取り出せませんでした。別の動画か、音声のファイルを選んでください。"); });
      const x = b.getChannelData(0), size = Math.round(b.sampleRate * BLOCK), seg = new Segmenter(b.sampleRate, { min: 0.09, silence: 0.45, max: 4 }), found = [];
      for (let i = 0; i + size <= Math.min(x.length, b.sampleRate * 180); i += size) { const u = seg.feed(x.slice(i, i + size)); if (u) found.push(u); }
      if (seg.speaking) { const u = seg.flush(); if (u) found.push(u); }
      const items = [];
      for (const [i, u] of found.slice(0, 40).entries()) { if (left) return; wait.textContent = `鳴き声を探しています…（${i + 1} / ${Math.min(40, found.length)}）`; items.push(await hearCry(d, u)); }
      if (left) return;
      const good = items.sort((p, q) => q.score - p.score).filter((c, i) => c.known || i < 3).slice(0, MAX_CRIES);
      if (!good.length) throw new Error("音が見つかりませんでした。");
      onSheetClose = null;
      const list = cryList(d, good, () => finishPet(d, good));
      sheet(el("h2", {}, good.some((c) => c.known) ? `${PETS[d.pet][1]} 鳴き声が見つかりました` : "この音でしょうか？"), el("p.small", {}, "聞いて確かめて、使うものを選んでください。"), list.box,
        el("div.row.end", {}, btn("ほかの動画", () => petFromFile(d), "plain"), btn("やめる", closeSheet, "plain"), list.ok));
    } catch (e) { if (!left) { onSheetClose = null; tell("登録できませんでした", e.message, [["やめる", "plain", null], ["選び直す", "", () => petFromFile(d)]]); } }
  };
  f.click();
}

/** 会話に入る動物が、鳴く頃合いかを調べる。返事に答えるほか、名前を呼ばれたとき、散歩やおやつの話のとき、あとはたまに */
function maybeCry() {
  if (!S.recording || S.chorus || busy() || S.hearing || S.rapping || S.choosing || S.prepared) return;
  const t = now(), pets = joined(), calm = t - S.lastVoice;
  S.petHeard = pets.length ? S.petHeard.filter((h) => t - h.at < 8) : [];
  if (!pets.length || calm < 0.25) return;
  const fresh = S.petHeard.map((h) => h.m);
  if (fresh.some((m) => isReply(m.text))) { S.petHeard = []; chorus(pets); return; }      // 返事には、みんなで答える
  if (calm < 0.7) return;
  S.petHeard = [];
  const called = pets.find(([n]) => fresh.some((m) => isCalled(n, m.text)));
  if (called && t - S.lastCry > 4) { petCry(called); return; }
  const near = t - S.lastCry > 25 && pets.find(([, v]) => fresh.some((m) => PETS[v.pet][3].test(japanese(m))));
  if (near) { petCry(near); return; }
  if (t > S.nextCry && S.lastTalk > S.lastCry && liveOf(S.recording).length) petCry(pets[Math.floor(Math.random() * pets.length)]);
}
/** 会話に入っている動物が、順に鳴く。だれかが話し始めたら、そこでやめる */
async function chorus(pets) {
  S.chorus = true;
  try { for (const p of pets.slice(0, 4)) { if (!S.recording || S.hearing) break; await petCry(p, true); await sleep(120); } }
  finally { S.chorus = false; }
}
async function petCry([name, v], short = false) {
  const all = criesOf(v), some = short ? all.filter((c) => c.short) : all, pool = some.length ? some : all, c = pool[Math.floor(Math.random() * pool.length)], talk = S.recording;
  if (!c) return;
  S.lastCry = now(); S.nextCry = S.lastCry + 40 + Math.random() * 80;
  let p;
  try { p = await playCry(c, 0.97 + Math.random() * 0.06); } catch (e) { say(`声を出せませんでした（${e.message}）`); return; }
  if (talk && !gone.has(talk) && liveOf(talk).length) {
    const m = { name, text: c.text, time: Date.now(), color: v.color, sure: true, lang: "ja", tr: "", trLang: "", liked: false, before: "", kind: "animal", pet: v.pet, house: !!v.house };
    talk.messages.push(m); saveTalk(talk); added(talk, m);
  }
  await p.ended;
}
function tellNote(text) { note = text; if (page.kind === "settings") drawSettings(); else say(text); }

function editPerson(name) {
  const v = voices[name];
  sheet(el("div.row", { style: "gap:14px" }, el("span", { style: "font-size:64px; line-height:0" }, face(name, name, v.color)), el("h2", {}, name)),
    el("div.gap"), toggle("自分（右側に緑で表示）", v.color === MINE, (on) => { setMine(name, on); saveVoices(); drawSettings(); }),
    el("div.row", { style: "margin-top:10px" }, btn("アイコンを変える", () => pickImage((im) => { if (im) { faces[name] = im; saveFaces(); drawSettings(); } editPerson(name); }), "plain.s"),
      btn("名前を変える", () => askText("名前を変える", name, (to) => renamePerson(name, to.slice(0, 20)), false), "plain.s"), btn("声を録り直す", () => enroll({ name }), "plain.s")),
    el("div.row.end", {}, btn("削除", () => tell(`「${name}」を削除しますか？`, "登録した声とアイコンを消します。これまでの会話の記録は残ります。", [["やめる", "plain", null], ["削除", "danger", () => { delete voices[name]; delete faces[name]; saveVoices(); saveFaces(); tellNote(`「${name}」を削除しました。`); }]]), "warn"), btn("閉じる", closeSheet, "plain")));
}
function editPet(name) {
  const v = voices[name];
  sheet(el("div.row", { style: "gap:14px" }, el("span", { style: "font-size:64px; line-height:0" }, face(name, name, v.color)), el("div", {}, el("h2", {}, name), el("span.small", {}, PETS[v.pet][0]))), el("div.gap"),
    toggle("会話に入る", !!v.join, (on) => { v.join = on; saveVoices(); drawSettings(); }), el("p.small", {}, "録音中に、だれかが「はい」「いいえ」などの返事をすると、声で答えます。名前を呼ばれたとき、散歩やおやつの話のとき、あとはたまにも鳴きます。会話の画面のボタンでも切り替えられます。"),
    el("div.row", { style: "margin-top:10px" }, criesOf(v).map((c) => btn(`▶ ${c.text}`, () => playCry(c).catch(() => {}), "plain.s"))),
    el("div.row", { style: "margin-top:10px" }, btn("アイコンを変える", () => pickImage((im) => { if (im) { faces[name] = im; saveFaces(); drawSettings(); } editPet(name); }), "plain.s"),
      btn("名前を変える", () => askText("名前を変える", name, (to) => renamePerson(name, to.slice(0, 20)), false), "plain.s"), v.house ? "" : btn("声を録り直す", () => enrollPet({ pet: v.pet, name }), "plain.s")),
    el("div.row.end", {}, v.house ? "" : btn("削除", () => tell(`「${name}」を削除しますか？`, "登録した声とアイコンを消します。これまでの会話の記録は残ります。", [["やめる", "plain", null], ["削除", "danger", () => { delete voices[name]; delete faces[name]; saveVoices(); saveFaces(); tellNote(`「${name}」を削除しました。`); }]]), "warn"), btn("閉じる", closeSheet, "plain")));
}
/** 名前を変える。これまでの記録の名前もそろえる */
function renamePerson(old, to) {
  if (voices[to]) { tell("同じ名前の人がいます", `「${to}」はすでに登録されています。`); return; }
  voices = Object.fromEntries(Object.entries(voices).map(([k, v]) => [k === old ? to : k, v]));
  if (faces[old]) { faces[to] = faces[old]; delete faces[old]; saveFaces(); }
  for (const t of talks) { let hit = false; for (const m of t.messages) if (m.kind !== "topic" && !m.guest && m.name === old) { m.name = to; hit = true; } if (hit) saveTalk(t); }
  saveVoices(); drawSettings();
}

/** 写真を選んで、顔アイコンにするところを決める。done には画像（やめたら null）を渡す */
function pickImage(done) {
  const read = async (blob) => { const url = URL.createObjectURL(blob), im = await loadImage(url); if (im) crop(im, done, url); else tell("写真を開けませんでした", "JPEG か PNG の写真を選んでください。", [["OK", "", () => done(null)]]); };
  sheet(el("h2", { style: "text-align:center" }, "アイコンを選ぶ"), el("div.gap"), el("div.icons", {},
    icon("photo", "写真から", () => { const f = el("input", { type: "file", accept: "image/*" }); f.onchange = () => f.files[0] && read(f.files[0]); f.click(); }),
    icon("copy", "貼り付け", async () => {
      try { for (const i of await navigator.clipboard.read()) { const k = i.types.find((t) => t.startsWith("image/")); if (k) { read(await i.getType(k)); return; } } } catch { /* 許可されなかった */ }
      tell("画像がコピーされていません", "写真や、X のアイコンの画像をコピーしてから、もう一度押してください。", [["OK", "", () => pickImage(done)]]);
    })), el("div.row.mid", { style: "margin-top:14px" }, btn("やめる", () => { closeSheet(); done(null); }, "plain.s")));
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
  sheet(el("h2", { style: "text-align:center" }, "アイコンにするところ"), el("p.small", { style: "text-align:center" }, "写真を動かして、丸の中に合わせます"), box,
    el("div.row.mid", {}, btn("－", () => zoom(1 / 1.2), "plain.s"), btn("＋", () => zoom(1.2), "plain.s")),
    el("div.row.end", {}, btn("やめる", () => { closeSheet(); done(null); }, "plain"), btn("決定", () => {
      const c = document.createElement("canvas"); c.width = c.height = 192;
      c.getContext("2d").drawImage(im, -x / z, -y / z, D / z, D / z, 0, 0, 192, 192);
      closeSheet(); URL.revokeObjectURL(url); done(c.toDataURL("image/jpeg", 0.88));
    })));
}

/** X の画面で自分がコピーした内容や、手で入れた文から、名前・投稿・アイコンを読み取る（X への自動アクセスはしない） */
function addX(d = { user: "", name: "", posts: [], image: null }) {
  const user = el("input", { type: "text", value: d.user && `@${d.user}`, placeholder: "@ユーザー名", autocapitalize: "none", spellcheck: false, "aria-label": "X のユーザー名" });
  const name = el("input", { type: "text", value: d.name, placeholder: "名前", maxLength: 50, "aria-label": "名前" });
  const text = el("textarea", { placeholder: "ここに、X の投稿を貼り付けます（1行に1つ、または空の行で区切る）", "aria-label": "投稿" }), info = el("p.small", { "aria-live": "polite" });
  const show = (s = "") => { info.textContent = s || (d.posts.length ? `投稿を ${d.posts.length}件 読み取りました。` : ""); };
  const id = () => user.value.trim().replace(/^.*x\.com\//, "").replace(/^@/, "").split(/[/?]/)[0];
  const take = (p) => {                              // 読み取った内容を足す。別の人の内容なら、そちらに入れ替える
    if (d.user && p.user && p.user.toLowerCase() !== d.user.toLowerCase()) { d.posts = []; d.image = null; }
    d.user = p.user || d.user; d.name = p.name || d.name;
    const have = new Set(d.posts.map((q) => q.text));
    d.posts = [...d.posts, ...p.posts.filter((q) => !have.has(q.text))].slice(0, 300);
    if (d.user) user.value = `@${d.user}`; if (d.name) name.value = d.name;
  };
  const read = () => {
    const v = text.value.trim();
    if (!v) return;
    const p = readXText(v);
    if (p) { take(p); text.value = ""; } else { const more = plainPosts(v); take({ user: "", name: "", posts: more }); if (more.length) text.value = ""; }
    show(d.posts.length ? "" : "投稿を見つけられませんでした。");
  };
  text.onpaste = () => setTimeout(read, 30);
  const keep = () => { d.name = name.value.trim(); if (/^\w{1,15}$/.test(id())) d.user = id(); };
  const again = () => addX(d);
  const pic = el("button.person", { onclick: () => { keep(); pickImage((im) => { d.image = im ?? d.image; again(); }); } });
  pic.append(d.image ? el("span.face", { style: `background-image:url(${d.image})` }) : el("span.face.add", { style: "background:var(--field)" }, plusMark()), el("span.small", {}, "アイコン"));
  sheet(el("h2", {}, "X の人を追加"),
    el("div.row", { style: "flex-wrap:nowrap; align-items:flex-start; margin-top:12px" }, pic, el("div", { style: "flex:1; min-width:0; display:grid; gap:8px" }, user, name)),
    el("div.row", { style: "margin:10px 0" }, btn("X で開く", () => { const u = id(); window.open(u ? `https://x.com/${encodeURIComponent(u)}` : "https://x.com/explore", "_blank", "noopener"); }, "plain.s"),
      btn("自分のデータから", () => { const f = el("input", { type: "file", accept: ".zip,application/zip" }); f.onchange = async () => { if (!f.files[0]) return; show("読み取っています…"); try { const p = await readXArchive(f.files[0]); take(p); show(); if (p.image) crop(await loadImage(URL.createObjectURL(p.image)), (im) => { d.image = im ?? d.image; again(); }, ""); } catch (e) { show(`読み取れませんでした（${e.message}）。X の「設定」→「データのアーカイブをダウンロード」で受け取った zip を選んでください。`); } }; f.click(); }, "plain.s")),
    text, el("p.small", { style: "margin-top:6px" }, PHONE ? "X で投稿を長押しして「コピー」し、ここに貼り付けてください。直接書いてもかまいません。" : "X のプロフィール画面で Ctrl+A、Ctrl+C を押し、ここに貼り付けると、名前と投稿をまとめて読み取ります。"), info,
    el("div.row.end", {}, btn("やめる", closeSheet, "plain"), btn("決定", () => {
      read(); keep();
      if (!d.user) { show("@ユーザー名を入れてください（半角の英数字）。"); user.focus(); return; }
      if (!d.posts.length) { show("投稿を1つ以上、貼り付けるか書いてください。"); text.focus(); return; }
      const old = xPeople.find((p) => p.user.toLowerCase() === d.user.toLowerCase()), used = (k) => xPeople.filter((p) => p.voice === k).length;
      if (old) { const have = new Set(old.posts.map((q) => q.text)); old.name = d.name || old.name; old.posts = [...d.posts.filter((q) => !have.has(q.text)), ...old.posts].slice(0, 300); }
      else xPeople.push({ user: d.user, name: d.name || d.user, posts: d.posts, voice: Object.keys(VOICES).reduce((a, b) => (used(b) < used(a) ? b : a)) });      // 人ごとに違う声にする
      if (d.image) { faces[`@${old?.user ?? d.user}`] = d.image; saveFaces(); }
      saveX(); closeSheet();
      if (!config.topicOn) setTopics(true);
      drawSettings();
    })));
  show();
}
function editX(p) {
  const key = `@${p.user}`, list = p.posts.slice(0, 3).map((q) => el("p.small", {}, `・${spoken(q.text).slice(0, 34)}`));
  sheet(el("div.row", { style: "gap:14px; flex-wrap:nowrap" }, el("span", { style: "font-size:64px; line-height:0" }, face(p.name, key, WHITE)), el("div", { style: "min-width:0" }, el("h2", {}, p.name), el("span.small", {}, `${key}　投稿 ${p.posts.length}件`))),
    el("div.gap"), list, el("div.row", { style: "margin:12px 0" }, el("span.small", {}, "声"), Object.entries(VOICES).map(([k, v]) => btn(v, async () => { p.voice = k; saveX(); editX(p); try { await openAudio(); await play(await voicer.ask("talk", { text: "こんにちは。この声で会話に入ります。", kind: k })); quiet(); } catch (e) { say(`声を作れませんでした（${e.message}）`); } }, p.voice === k ? "s" : "plain.s"))),
    el("div.row", {}, btn("投稿を足す", () => addX({ user: p.user, name: p.name, posts: [], image: null }), "plain.s"), btn("アイコンを変える", () => pickImage((im) => { if (im) { faces[key] = im; saveFaces(); drawSettings(); } editX(p); }), "plain.s")),
    el("div.row.end", {}, btn("削除", () => tell(`「${p.name}」を外しますか？`, "読み込んだ投稿とアイコンを、この端末から消します。", [["やめる", "plain", null], ["削除", "danger", () => { xPeople = xPeople.filter((o) => o !== p); delete faces[key]; saveX(); saveFaces(); drawSettings(); }]]), "warn"), btn("閉じる", closeSheet, "plain")));
}

// ───────────── 記録の書き出しと読み込み ─────────────
const b64 = (pcm) => { const u = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const unb64 = (s) => new Int16Array(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer);
function exportAll() {
  const s = new Date(), url = URL.createObjectURL(new Blob([JSON.stringify({ app: "oshaberi", v: 1, talks: talks.map((t) => ({ ...t, guests: undefined })), voices: Object.fromEntries(Object.entries(voices).map(([k, v]) => [k, v.pet && !v.house ? { ...v, cries: v.cries.map((c) => ({ ...c, pcm: b64(c.pcm) })) } : v])), x: xPeople, faces })], { type: "application/json" }));
  el("a", { href: url, download: `ポチたま会話_${s.getFullYear()}${two(s.getMonth() + 1)}${two(s.getDate())}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function importAll() {
  const f = el("input", { type: "file", accept: ".json,application/json" });
  f.onchange = async () => {
    try {
      const d = JSON.parse(await f.files[0].text());
      if (d.app !== "oshaberi" || !Array.isArray(d.talks)) throw new Error("このアプリで書き出したファイルではありません");
      const text = (v) => String(v ?? ""), num = (v, o) => (Number.isFinite(v) ? v : o), pic = (v) => typeof v === "string" && /^data:image\/(jpeg|png);base64,[\w+/=]+$/.test(v), have = new Set(talks.map((t) => t.id));
      const fresh = d.talks.filter((t) => t?.id && !have.has(t.id) && Array.isArray(t.messages) && t.messages.length).map((t) => ({ id: text(t.id), title: text(t.title), by: text(t.by), lang: LANGS[t.lang] ? t.lang : "", free: !!t.free, rap: null,
        messages: t.messages.map((m) => ({ name: text(m.name), text: text(m.text), time: num(m.time, 0), color: num(m.color, BLUE), sure: m.sure !== false, lang: text(m.lang) || "ja", tr: text(m.tr), trLang: text(m.trLang), liked: !!m.liked, before: text(m.before), ...(m.guest ? { guest: text(m.guest).slice(0, 6) } : {}), ...(PETS[m.pet] ? { kind: m.kind === "animal" ? "animal" : "cry", pet: m.pet, house: !!m.house } : m.kind ? { kind: "topic", user: text(m.user), posted: text(m.posted) } : {}) })) }));
      for (const t of fresh) { talks.push(t); saveTalk(t); }
      for (const [k, v] of Object.entries(d.voices ?? {})) if (!voices[k] && Array.isArray(v?.vec) && v.vec.length === 256 && v.vec.every(Number.isFinite)) {
        voices[k] = { vec: v.vec, color: num(v.color, BLUE) };
        if (PETS[v.pet]) { const cries = (Array.isArray(v.cries) ? v.cries : []).slice(0, MAX_CRIES).map((c) => ({ rate: Math.min(96000, Math.max(8000, num(c?.rate, 48000))), pcm: unb64(text(c?.pcm)), text: text(c?.text).slice(0, 20) || PETS[v.pet][2] })).filter((c) => c.pcm.length); if (cries.length) Object.assign(voices[k], { pet: v.pet, join: !!v.join, cries }); else delete voices[k]; }
        else if (v.color === MINE) setMine(k, true);
      }
      for (const p of d.x ?? []) if (/^\w{1,15}$/.test(p?.user) && Array.isArray(p.posts) && !xPeople.some((o) => o.user === p.user)) xPeople.push({ user: p.user, name: text(p.name) || p.user, voice: VOICES[p.voice] ? p.voice : "f", posts: p.posts.map((q) => ({ text: text(q?.text), date: text(q?.date) })).filter((q) => q.text) });
      for (const [k, v] of Object.entries(d.faces ?? {})) if (!faces[k] && pic(v)) faces[k] = v;
      saveVoices(); saveX(); saveFaces(); byDate(); draw();
      say(`${fresh.length}件の会話を読み込みました。`);
    } catch (e) { tell("読み込めませんでした", e.message); }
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
for (const t of talks) if (t.by === "auto" && t.title === "おしゃべり") { t.title = DEFAULT_TITLE; saveTalk(t); }
buildDock(); draw();
setInterval(() => {
  if (S.recording && now() - S.mic.last > 4) { stopRecording(); tell("マイクの音が途切れました", "録音を止めました。画面を消したり、ほかのアプリに切り替えたりすると、録音は止まります。ここまでの会話は保存してあります。"); }
  maybeTopic(); maybeCry(); refresh();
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
