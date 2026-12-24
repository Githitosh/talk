// おしゃべりの記録 — 声を文字にする部分（画面とは別に動く）
// 音はこの端末の中だけで処理し、どこにも送らない。
//   文字起こし: Whisper（OpenAI、MIT）  話者の判別: WeSpeaker ResNet34-LM（CC BY 4.0）
import * as ort from "./ort/ort.wasm.min.mjs";
import { FFT, getFile, isKept, sizeOf } from "./files.js";

const SR = 16000;

// ───────────── Whisper に渡す音の絵（log-mel） ─────────────
const melF = (() => {                               // 低い音は等間隔、高い音は対数の目盛り
  const step = 200 / 3, log = Math.log(6.4) / 27;
  const hz = (m) => (m < 15 ? m * step : 1000 * Math.exp(log * (m - 15)));
  const top = 15 + Math.log(8000 / 1000) / log, rows = [];
  const p = Array.from({ length: 82 }, (_, i) => hz((top * i) / 81));
  for (let m = 0; m < 80; m++) {
    const row = [];
    for (let k = 0; k <= 200; k++) {
      const f = k * 40, w = Math.min((f - p[m]) / (p[m + 1] - p[m]), (p[m + 2] - f) / (p[m + 2] - p[m + 1]));
      if (w > 0) row.push([k, (w * 2) / (p[m + 2] - p[m])]);
    }
    rows.push(row);
  }
  return rows;
})();
const fft400 = new FFT(400), hann = Float64Array.from({ length: 400 }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 400));

function whisperMel(x, frames) {
  const at = (i) => (i < 0 ? x[Math.min(-i, x.length - 1)] : i < x.length ? x[i] : 0);
  const mel = new Float32Array(80 * frames), f = new Float64Array(400), pw = new Float64Array(201);
  let top = -Infinity;
  for (let t = 0; t < frames; t++) {
    const s = t * 160 - 200;
    if (s < x.length) {
      for (let i = 0; i < 400; i++) f[i] = at(s + i) * hann[i];
      fft400.power(f);
      for (let k = 0; k <= 200; k++) pw[k] = fft400.re[k] ** 2 + fft400.im[k] ** 2;
    } else pw.fill(0);
    for (let m = 0; m < 80; m++) {
      let e = 0;
      for (const [k, w] of melF[m]) e += w * pw[k];
      const v = Math.log10(Math.max(e, 1e-10));
      mel[m * frames + t] = v;
      if (v > top) top = v;
    }
  }
  for (let i = 0; i < mel.length; i++) mel[i] = (Math.max(mel[i], top - 8) + 4) / 4;
  return mel;
}

// ───────────── 話者モデルに渡す音の絵（Kaldi 方式の fbank） ─────────────
const fbF = (() => {
  const mel = (f) => 1127 * Math.log(1 + f / 700), lo = mel(20), step = (mel(8000) - lo) / 81, rows = [];
  for (let m = 0; m < 80; m++) {
    const l = lo + m * step, c = l + step, r = c + step, row = [];
    for (let k = 0; k < 256; k++) {
      const v = mel((k * SR) / 512);
      if (v > l && v < r) row.push([k, v <= c ? (v - l) / (c - l) : (r - v) / (r - c)]);
    }
    rows.push(row);
  }
  return rows;
})();
const fft512 = new FFT(512), hamming = Float64Array.from({ length: 400 }, (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / 399));

function fbank(x) {
  const T = 1 + Math.floor((x.length - 400) / 160), out = new Float32Array(T * 80), f = new Float64Array(512), mean = new Float64Array(80);
  for (let t = 0; t < T; t++) {
    let dc = 0;
    for (let i = 0; i < 400; i++) dc += x[t * 160 + i];
    dc /= 400;
    f.fill(0);
    for (let i = 399; i >= 0; i--) {
      const v = x[t * 160 + i] - dc, w = i ? x[t * 160 + i - 1] - dc : v;
      f[i] = (v - 0.97 * w) * 32768 * hamming[i];
    }
    fft512.power(f);
    for (let m = 0; m < 80; m++) {
      let e = 0;
      for (const [k, w] of fbF[m]) e += w * (fft512.re[k] ** 2 + fft512.im[k] ** 2);
      const v = Math.log(Math.max(e, 1.1920929e-7));
      out[t * 80 + m] = v; mean[m] += v / T;
    }
  }
  for (let t = 0; t < T; t++) for (let m = 0; m < 80; m++) out[t * 80 + m] -= mean[m];
  return [out, T];
}

// ───────────── 語彙 ─────────────
let words = [], rank = new Map();
function readVocab(bytes) {
  for (const line of new TextDecoder().decode(bytes).split("\n")) {
    const i = line.lastIndexOf(" ");
    if (i < 0) continue;
    let s = "";
    try { s = atob(line.slice(0, i)); } catch { /* 空の語 */ }
    words[+line.slice(i + 1)] = s;
    if (s) rank.set(s, +line.slice(i + 1));
  }
}
const bytesOf = (s) => String.fromCharCode(...new TextEncoder().encode(s));
const textOf = (ids) => new TextDecoder().decode(Uint8Array.from(ids.map((i) => words[i] ?? "").join(""), (c) => c.charCodeAt(0)));
function encode(text) {
  const out = [];
  for (const [w] of text.matchAll(/'(?:s|t|re|ve|m|ll|d)| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu)) {
    const p = [...bytesOf(w)];
    for (;;) {
      let best = Infinity, at = -1;
      for (let i = 0; i + 1 < p.length; i++) {
        const r = rank.get(p[i] + p[i + 1]);
        if (r < best) { best = r; at = i; }
      }
      if (at < 0) break;
      p.splice(at, 2, p[at] + p[at + 1]);
    }
    for (const t of p) out.push(rank.get(t));
  }
  return out;
}

// ───────────── 文字起こし（Whisper） ─────────────
const SOT = 50258, EOT = 50257, PREV = 50361, NOSPEECH = 50362, NOTIME = 50363, TRANSCRIBE = 50359;
const LANG = { ja: 50266, en: 50259, zh: 50260, ko: 50264, fr: 50265, de: 50261, es: 50262, it: 50274, pt: 50267, ru: 50263, vi: 50278, th: 50289, id: 50275 };
const MUTE = new Set([1, 2, 7, 8, 9, 10, 14, 25, 26, 27, 28, 29, 31, 58, 59, 60, 61, 62, 63, 90, 91, 92, 93]);        // かっこや記号の羅列
let enc, dec, spk, dims;
const T = (type, data, shape) => new ort.Tensor(type, data, shape);

/** 音を聞いて、書き取りの手がかりを作る。secs は見わたす長さ（短いほど速い） */
async function listen(x, secs) {
  const frames = Math.min(3000, 2 * Math.round(secs * 50));
  const r = await enc.run({ mel: T("float32", whisperMel(x, frames), [1, 80, frames]) });
  return [r.n_layer_cross_k, r.n_layer_cross_v];
}

function softmaxAt(l, off, n, id) {
  let top = -Infinity, sum = 0;
  for (let i = 0; i < n; i++) if (l[off + i] > top) top = l[off + i];
  for (let i = 0; i < n; i++) sum += Math.exp(l[off + i] - top);
  return Math.exp(l[off + id] - top) / sum;
}

async function write(ears, lang, prompt, limit) {
  const [L, , , D] = ears[0].dims, V = 51865;
  const head = [...(prompt ? [PREV, ...encode(" " + prompt).slice(-90)] : []), SOT, LANG[lang] ?? LANG.ja, TRANSCRIBE, NOTIME];
  const sot = head.length - 4, ctx = Math.min(448, head.length + limit + 1);
  let k = T("float32", new Float32Array(L * ctx * D), [L, 1, ctx, D]), v = T("float32", new Float32Array(L * ctx * D), [L, 1, ctx, D]);
  let cur = head, off = 0, noSpeech = 0, score = 0, looped = false;
  const out = [];
  while (out.length < limit) {
    const r = await dec.run({
      tokens: T("int64", BigInt64Array.from(cur, BigInt), [1, cur.length]), in_n_layer_self_k_cache: k, in_n_layer_self_v_cache: v,
      n_layer_cross_k: ears[0], n_layer_cross_v: ears[1], offset: T("int64", BigInt64Array.of(BigInt(off)), [1]),
    });
    k = r.out_n_layer_self_k_cache; v = r.out_n_layer_self_v_cache;
    const l = r.logits.data, at = (cur.length - 1) * V;
    if (!out.length) noSpeech = softmaxAt(l, sot * V, V, NOSPEECH);
    off += cur.length;
    let best = -1, top = -Infinity;
    for (let i = 0; i <= EOT; i++) if (l[at + i] > top && !MUTE.has(i) && (out.length || (i !== EOT && i !== 220))) { top = l[at + i]; best = i; }
    score += Math.log(softmaxAt(l, at, EOT + 1, best));
    if (best === EOT) break;
    out.push(best);
    if (loops(out)) { looped = true; break; }
    cur = [best];
  }
  return { ids: out, noSpeech, score: score / (out.length + 1), looped };
}

/** 同じ言葉をくり返し続けていないか（Whisper が雑音などで陥りやすい） */
function loops(a) {
  for (let n = 1; n <= 12; n++) {
    const need = n < 3 ? 6 : 4;
    if (a.length < n * need) continue;
    let same = true;
    for (let i = 0; same && i < n * (need - 1); i++) same = a[a.length - 1 - i] === a[a.length - 1 - i - n];
    if (same) return n * need;
  }
  return 0;
}

// 無音や雑音に対して Whisper が出しやすい決まり文句
const PHANTOM = /^(ご(視聴|清聴)(いただき)?ありがとうございま(した|す)|チャンネル登録(を)?(よろしく)?お願い(いた)?します|字幕.*|次回(の動画)?(でも|で)?お会いしましょう|thank(s|you)(somuch|verymuch)?forwatching|.*(点赞|點贊).*(订阅|訂閱).*|시청해주셔서감사합니다|sous-titres.*|untertitel.*|subt[ií]tulos.*)$/i;

async function transcribe(x, lang, prompt) {
  lang = lang.split("-")[0];
  const len = x.length / SR, limit = Math.min(200, 24 + Math.round(len * 12));
  let r = await write(await listen(x, Math.max(len + PAD, 10)), lang, prompt, limit);
  if (r.looped || r.score < -1.1) {                 // うまく聞き取れていないようなら、手がかりを外して聞き直す
    const again = await write(await listen(x, 30), lang, "", limit);
    if (!again.looped && (r.looped || again.score > r.score)) r = again;
    else if (r.looped) r.ids.length -= loops(r.ids) - Math.round(loops(r.ids) / 4);
  }
  const text = textOf(r.ids).replaceAll("\ufffd", "").trim();
  if (r.noSpeech > 0.65 && r.score < -0.4) return "";
  if ((r.noSpeech > 0.2 || r.score < -0.5) && PHANTOM.test(text.replace(/[\s。、！!.]/g, ""))) return "";
  return text;
}
const PAD = 2;

/** langs（言葉 → 話されやすさの重み）のうち、どの言葉で話しているかを聞き分ける */
async function which(x, langs) {
  const ears = await listen(x, Math.max(x.length / SR + PAD, 10)), [L, , , D] = ears[0].dims;
  const empty = () => T("float32", new Float32Array(L * 2 * D), [L, 1, 2, D]);
  const r = await dec.run({ tokens: T("int64", BigInt64Array.of(BigInt(SOT)), [1, 1]), in_n_layer_self_k_cache: empty(), in_n_layer_self_v_cache: empty(),
    n_layer_cross_k: ears[0], n_layer_cross_v: ears[1], offset: T("int64", BigInt64Array.of(0n), [1]) });
  const l = r.logits.data, p = (k) => l[LANG[k.split("-")[0]]] + Math.log(langs[k]);
  return Object.keys(langs).reduce((a, b) => (p(b) > p(a) ? b : a));
}

// ───────────── 話者の判別（WeSpeaker） ─────────────
const WIN = 1.5 * SR, HOP = 0.5 * SR, KNOWN = 0.4, KNOWN_SHORT = 0.25, MIN_LEVEL = 0.004;
const rms = (x) => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / (x.length || 1)); };
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const unit = (v) => { const n = Math.sqrt(dot(v, v)) || 1e-9; return v.map((e) => e / n); };
const avg = (list) => list[0].map((_, i) => list.reduce((s, v) => s + v[i], 0) / list.length);

/** 同じ長さの音の一覧を、長さ1にそろえた声の特徴に変える */
async function embed(clips) {
  const out = [];
  for (let i = 0; i < clips.length; i += 8) {
    const f = clips.slice(i, i + 8).map(fbank), n = f[0][1], all = new Float32Array(f.length * n * 80);
    f.forEach(([d], j) => all.set(d, j * n * 80));
    const e = (await spk.run({ feats: T("float32", all, [f.length, n, 80]) })).embs.data;
    f.forEach((_, j) => out.push(unit(Array.from(e.subarray(j * 256, j * 256 + 256)))));
  }
  return out;
}
function windows(n) {
  const s = [];
  for (let i = 0; i + WIN <= n; i += HOP) s.push(i);
  if (s[s.length - 1] + WIN < n) s.push(n - WIN);
  return s;
}

async function voiceOf(x) {
  let clips = x.length > WIN ? windows(x.length).map((s) => x.subarray(s, s + WIN)) : [];
  clips = clips.filter((c) => rms(c) > MIN_LEVEL);
  if (clips.length < 4) throw new Error("声が小さいか、短すぎました。マイクに近づいて、もう一度登録してください。");
  return unit(avg(await embed(clips)));
}

function join(runs) {
  const out = [];
  for (const r of runs) {
    const last = out[out.length - 1];
    if (last && last[0] === r[0]) last[2] = r[2]; else out.push([...r]);
  }
  return out;
}

/** 発言を話者ごとに分ける。登録していない人の声は、結果に入れない */
async function split(x, people) {
  const n = x.length, names = Object.keys(people);
  if (!names.length) return [];
  const sims = (e) => names.map((k) => dot(e, people[k]));
  const name = (parts) => parts.flatMap(([a, b, list]) => {
    const mean = avg(list), best = mean.indexOf(Math.max(...mean));
    if (mean[best] < (b - a >= WIN ? KNOWN : KNOWN_SHORT)) return [];
    const second = Math.max(0, ...mean.filter((_, i) => i !== best));
    return [{ a, b, name: names[best], sure: mean[best] > 0.35 && mean[best] - second > 0.08 }];
  });
  if (n < 2 * SR) {
    let clip = x;
    if (n < SR / 2) { clip = new Float32Array(SR / 2); for (let i = 0; i < clip.length; i++) clip[i] = x[i % n]; }
    return name([[0, n, [sims((await embed([clip]))[0])]]]);
  }
  const starts = windows(n), s = (await embed(starts.map((i) => x.subarray(i, i + WIN)))).map(sims);
  // 0.5秒ごとの升目について、そこを含む窓の点数を平均して話者を決める（最後の列は「知らない声」）
  let runs = [];
  for (let c = 0; c < Math.ceil(n / HOP); c++) {
    const mid = Math.min((c + 0.5) * HOP, n - 1), m = avg(starts.flatMap((i, j) => (i <= mid && mid < i + WIN ? [[...s[j], 0.3]] : [])));
    runs.push([m.indexOf(Math.max(...m)), c, c + 1]);
  }
  runs = join(runs);
  const len = (r) => r[2] - r[1];
  while (runs.length > 1) {                         // 短すぎる区間は、長いほうの隣に含める
    const i = runs.reduce((a, r, k) => (len(r) < len(runs[a]) ? k : a), 0);
    if (len(runs[i]) * HOP >= SR) break;
    const near = [runs[i - 1], runs[i + 1]].filter(Boolean).reduce((a, b) => (len(b) > len(a) ? b : a));
    runs[i][0] = near[0];
    runs = join(runs);
  }
  const cuts = [0, ...runs.slice(1).map((r) => quietest(x, r[1] * HOP)), n], parts = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [a, b] = [cuts[i], cuts[i + 1]], inside = s.filter((_, j) => a <= starts[j] + WIN / 2 && starts[j] + WIN / 2 < b);
    if (b - a >= SR / 4 && inside.length) parts.push([a, b, inside]);
  }
  return name(parts);
}

/** 言葉の途中で切らないよう、前後0.6秒で一番静かなところを探す */
function quietest(x, around) {
  const step = SR / 50, a = Math.max(0, around - 0.6 * SR), b = Math.min(x.length, around + 0.6 * SR);
  let best = a, low = Infinity;
  for (let s = a; s < Math.max(a + 1, b - 4 * step); s += step) {
    const v = rms(x.subarray(s, s + 4 * step));
    if (v < low) { low = v; best = s; }
  }
  return best + 2 * step;
}

// ───────────── 画面とのやりとり ─────────────
const need = (size) => ["speaker", "vocab", `${size}-enc`, `${size}-dec`];

async function load({ size, threads }) {
  const total = sizeOf(need(size));
  let done = 0, net = 0, last = 0;
  const progress = (n, fresh) => {
    done += n; net += fresh;
    if (performance.now() - last > 150 || done === total) { last = performance.now(); postMessage({ progress: done / total, net }); }
  };
  ort.env.wasm.wasmPaths = new URL("./ort/", import.meta.url).href;
  ort.env.wasm.numThreads = threads;
  ort.env.logLevel = "error";
  const open = async (f) => ort.InferenceSession.create(await getFile(f, progress), { executionProviders: ["wasm"], graphOptimizationLevel: "all", enableMemPattern: false });
  await Promise.all([enc, dec, spk].map((s) => s?.release()));
  enc = dec = spk = null;
  readVocab(await getFile("vocab", progress));
  spk = await open("speaker");
  enc = await open(`${size}-enc`);
  dec = await open(`${size}-dec`);
  await transcribe(new Float32Array(SR), "ja", "");             // 1回動かして、最初の発言を待たせないようにする
}

const jobs = {
  load,
  size: ({ size }) => sizeOf(need(size)),
  kept: ({ size }) => isKept(need(size)),
  voice: ({ audio }) => voiceOf(audio),
  split: ({ audio, people }) => split(audio, people),
  write: ({ audio, lang, prompt }) => transcribe(audio, lang, prompt),
  which: ({ audio, langs }) => which(audio, langs),
};
let line = Promise.resolve();                       // 1つずつ順に片付ける
onmessage = ({ data }) => {
  const run = async () => {
    try { postMessage({ id: data.id, value: await jobs[data.job](data) }); }
    catch (e) { postMessage({ id: data.id, error: String(e?.message ?? e) }); }
  };
  if (data.job === "size" || data.job === "kept") run(); else line = line.then(run);
};
postMessage({ hello: true });
