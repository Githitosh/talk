// ポチたま会話 — 声を文字にする部分（画面とは別に動く）
// 音はこの端末の中だけで処理し、どこにも送らない。
//   文字起こし: Whisper（OpenAI、MIT）  話者の判別: WeSpeaker ResNet34-LM（CC BY 4.0）
import * as ort from "./ort/ort.wasm.min.mjs";
import { FFT, getFile, isKept, sizeOf } from "./files.js?v=7";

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
  runs = smooth(runs, SR);
  const cuts = [0, ...runs.slice(1).map((r) => quietest(x, r[1] * HOP)), n], parts = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [a, b] = [cuts[i], cuts[i + 1]], inside = s.filter((_, j) => a <= starts[j] + WIN / 2 && starts[j] + WIN / 2 < b);
    if (b - a >= SR / 4 && inside.length) parts.push([a, b, inside]);
  }
  return name(parts);
}

/** フリーモード: 登録に関係なく、発言を話し手ごとに分ける。
 *  people は登録した声、guests はこの会話で聞いた声（どちらも 名前 → 声の特徴）。
 *  結果の name は people か guests の名前。はじめて聞く声なら空で、fresh が同じなら同じ人 */
async function splitFree(x, people, guests) {
  const n = x.length, known = { ...people, ...guests }, names = Object.keys(known);
  const strict = (k) => (k in people ? KNOWN : 0.38);
  const nearest = (v) => names.map((k) => [k, dot(v, known[k])]).sort((a, b) => b[1] - a[1])[0] ?? ["", -1];
  if (n < 2 * SR) {
    let clip = x;
    if (n < WIN) { clip = new Float32Array(WIN); for (let i = 0; i < WIN; i++) clip[i] = x[i % n]; }      // 短い声は、くり返して長さをそろえる
    const vec = (await embed([clip]))[0], [k, s] = nearest(vec);
    return [{ a: 0, b: n, name: s >= (n >= SR ? strict(k) - 0.05 : KNOWN_SHORT) ? k : "", fresh: 0, vec, near: k, sim: s, sure: s > 0.35 }];
  }
  const starts = windows(n), vecs = await embed(starts.map((i) => x.subarray(i, i + WIN)));
  // どの声にも似ていない窓を集め、似たものどうしを1人とみなす
  let groups = vecs.flatMap((v, i) => (nearest(v)[1] < strict(nearest(v)[0]) ? [[i]] : []));
  const like = (p, q) => { let s = 0; for (const i of p) for (const j of q) s += dot(vecs[i], vecs[j]); return s / (p.length * q.length); };
  for (;;) {
    let best = 0.42, at = null;
    for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) { const s = like(groups[i], groups[j]); if (s > best) { best = s; at = [i, j]; } }
    if (!at) break;
    groups[at[0]] = [...groups[at[0]], ...groups[at[1]]]; groups.splice(at[1], 1);
  }
  const enough = groups.filter((g) => g.length >= 2);
  groups = enough.length ? enough : names.length ? [] : groups.sort((a, b) => b.length - a.length).slice(0, 1);
  const cols = [...names.map((k) => known[k]), ...groups.map((g) => unit(avg(g.map((i) => vecs[i]))))];
  const s = vecs.map((v) => cols.map((c) => dot(v, c)));
  let runs = [];
  for (let c = 0; c < Math.ceil(n / HOP); c++) {
    const mid = Math.min((c + 0.5) * HOP, n - 1), m = avg(starts.flatMap((i, j) => (i <= mid && mid < i + WIN ? [s[j]] : [])));
    runs.push([m.indexOf(Math.max(...m)), c, c + 1]);
  }
  runs = smooth(runs, SR);
  const cuts = [0, ...runs.slice(1).map((r) => quietest(x, r[1] * HOP)), n];
  return runs.flatMap(([id], i) => {
    const [a, b] = [cuts[i], cuts[i + 1]], inside = vecs.filter((_, j) => a <= starts[j] + WIN / 2 && starts[j] + WIN / 2 < b);
    if (b - a < SR / 4) return [];
    const vec = inside.length ? unit(avg(inside)) : cols[id], sim = dot(vec, cols[id]);
    return [{ a, b, name: names[id] ?? "", fresh: id - names.length, vec, near: nearest(vec)[0], sim, sure: sim > 0.35 }];
  });
}
/** 短すぎる区間を、長いほうの隣に含める */
function smooth(runs, least) {
  runs = join(runs);
  const len = (r) => r[2] - r[1];
  while (runs.length > 1) {
    const i = runs.reduce((a, r, k) => (len(r) < len(runs[a]) ? k : a), 0);
    if (len(runs[i]) * HOP >= least) break;
    runs[i][0] = [runs[i - 1], runs[i + 1]].filter(Boolean).reduce((a, b) => (len(b) > len(a) ? b : a))[0];
    runs = join(runs);
  }
  return runs;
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

// ───────────── 鳴き声の聞き分け（CED-Tiny、Apache License 2.0） ─────────────
// AudioSet の音の番号。犬・猫・鳥・ほかの動物と、比べるための話し声
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const SOUNDS = { dog: [...range(74, 80), 122], cat: range(81, 85), bird: [...range(98, 107), ...range(111, 120)], other: [72, 73, ...range(86, 97), 108, 109, 110, ...range(123, 136)] };
const NEED = { dog: 0.12, cat: 0.12, bird: 0.3, other: 0.4 }, HUMAN = range(0, 15);
let tagger = null;
const getTagger = () => (tagger ??= getFile("tagger", () => {}).then((b) => ort.InferenceSession.create(b, { executionProviders: ["wasm"], graphOptimizationLevel: "all" })).catch((e) => { tagger = null; throw e; }));
const tagF = (() => {
  const mel = (f) => 1127 * Math.log(1 + f / 700), lo = mel(20), step = (mel(8000) - lo) / 65;
  return range(0, 63).map((m) => { const l = lo + m * step, c = l + step, r = c + step; return range(0, 255).flatMap((k) => { const f = mel((k * SR) / 512); return f > l && f < r ? [[k, f <= c ? (f - l) / (c - l) : (r - f) / (r - c)]] : []; }); });
})();
const hann512 = Float64Array.from({ length: 512 }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 511));

/** 527種類の音について、聞こえた度合い（0〜1）を返す。短い声は、くり返して5秒にそろえると当たりやすい */
async function tag(x) {
  const p = await tagOnce(x, 0.25), v = Math.max(most(p, SOUNDS.dog), most(p, SOUNDS.cat));
  if (x.length > 2.5 * SR || v < 0.02 || v > 0.3) return p;
  for (const gap of [0.4, 0.55]) { const q = await tagOnce(x, gap); for (let i = 0; i < p.length; i++) p[i] = Math.max(p[i], q[i]); }      // きわどいときは、間を変えて聞き直す
  return p;
}
async function tagOnce(x, gap) {
  if (x.length < 5 * SR) {
    const unit = x.length + Math.round(gap * SR), y = new Float32Array(5 * SR);
    for (let i = 0; i < y.length; i++) y[i] = x[i % unit] ?? 0;
    x = y;
  }
  const n = Math.min(x.length, 10 * SR), T2 = Math.floor((n + 80) / 160), out = new Float32Array(64 * T2), f = new Float64Array(512);
  let top = -Infinity;
  for (let t = 0; t < T2; t++) {
    for (let i = 0; i < 512; i++) { let j = t * 160 - 176 + i; if (j < 0) j = -j - 1; if (j >= n) j = 2 * n - 1 - j; f[i] = x[j] * hann512[i]; }
    fft512.power(f);
    for (let m = 0; m < 64; m++) { let e = 0; for (const [k, w] of tagF[m]) e += w * (fft512.re[k] ** 2 + fft512.im[k] ** 2); const v = 10 * Math.log10(Math.max(e, 1e-10)); out[m * T2 + t] = v; if (v > top) top = v; }
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.max(out[i], top - 120);
  return (await (await getTagger()).run({ feats: T("float32", out, [1, 64, T2]) })).prob.data;
}
const most = (p, ids) => ids.reduce((a, i) => Math.max(a, p[i]), 0);

/** 鳴き声の、ひと声ずつの山を数える */
function bursts(x) {
  const step = 320, e = [];
  for (let i = 0; i + step <= x.length; i += step) e.push(rms(x.subarray(i, i + step)));
  const top = Math.max(...e, 1e-6);
  let n = 0, low = 3;
  for (const v of e) { if (v > 0.4 * top) { if (low >= 3) n++; low = 0; } else if (v < 0.2 * top) low++; }
  return Math.max(1, n);
}
/** 聞こえた声を文字にする */
function cryText(kind, p, x) {
  const n = Math.min(3, bursts(x)), is = (...ids) => most(p, ids), top = most(p, SOUNDS[kind]);
  if (kind === "dog") return is(77) > 0.2 && is(77) > is(75) ? "アオーン" : is(79) > 0.2 && is(79) > is(75) ? "ウゥー…" : is(80) > 0.2 && is(80) > is(75) ? "クゥーン…" : "ワン".repeat(n) + "！";
  if (kind === "cat") return is(82) > 0.2 && is(82) > is(83) ? "ゴロゴロ…" : is(84) > 0.2 && is(84) > is(83) ? "シャーッ！" : n > 1 ? "ニャー、ニャー" : "ニャー";
  const say = kind === "bird" ? [[[101], "コケコッコー"], [[117, 118], "カァー"], [[119, 120], "ホー、ホー"], [[115, 116], "ポッポー"], [[104, 105, 106, 107], "ガァガァ"], [[98, 99, 100], "コッコッ"]]
    : [[[90, 91], "モー"], [[93, 94], "ブーブー"], [[95, 96, 97], "メェー"], [[87, 89], "ヒヒーン"], [[132, 133], "ケロケロ"], [[123, 124], "チュー"], [[126, 127], "リーン、リーン"], [[110, 109], "ガオー"]];
  return say.map(([ids, t]) => [is(...ids), t]).filter(([v]) => v > 0.2 && v >= top * 0.6).sort((a, b) => b[0] - a[0])[0]?.[1] ?? (kind === "bird" ? "チュンチュン" : "♪");
}
/** 人が話している音らしいか（フリーモードで、物音や音楽を発言にしないため） */
async function talking(x) {
  const p = await tagOnce(x, 0.25).catch(() => null);      // 部品がまだ届いていないときは、声のふるえだけで見る
  if (!p) return { voice: 0, other: 0, hum: hum(x) };
  const voice = most(p, range(0, 36));      // 話し声・笑い声・歌など、人の声
  let other = 0;
  for (let i = 37; i < p.length; i++) if (p[i] > other) other = p[i];
  return { voice, other, hum: hum(x) };
}
/** 声帯が鳴っているような、規則正しいふるえが続く長さ（秒） */
function hum(x) {
  const size = 640, step = 160, e = [];
  for (let i = 0; i + size <= x.length; i += step) e.push(rms(x.subarray(i, i + size)));
  const top = Math.max(...e, 1e-6);
  let run = 0, best = 0;
  e.forEach((v, k) => {
    let hit = false;
    if (v > 0.2 * top) {
      const f = x.subarray(k * step, k * step + size), h = size / 2;
      for (let lag = 40; lag <= 213 && !hit; lag++) {      // 75〜400Hz
        let s = 0, a = 0, b = 0;
        for (let i = 0; i < h; i++) { s += f[i] * f[i + lag]; a += f[i] ** 2; b += f[i + lag] ** 2; }
        hit = s > 0.8 * Math.sqrt(a * b);
      }
    }
    run = hit ? run + 1 : 0;
    if (run > best) best = run;
  });
  return (best * step) / SR;
}
const voicePrint = async (x) => { const y = new Float32Array(Math.max(WIN, x.length)); for (let i = 0; i < y.length; i++) y[i] = x[i % x.length]; return (await embed([y.subarray(0, WIN)]))[0]; };

/** 登録のとき: その動物の声に聞こえるか */
async function cry({ audio, kind }) {
  const p = await tag(audio), v = most(p, SOUNDS[kind]);
  return { known: v > NEED[kind] / 2 && v > most(p, HUMAN) / 2, score: v, text: cryText(kind, p, audio), vec: await voicePrint(audio) };
}
/** 録音のとき: 発言の中から、登録した動物の声のところを探す */
async function cries({ audio, kinds, people }) {
  const judge = async (x) => {
    const p = await tag(x), best = Object.keys(SOUNDS).filter((k) => k !== "other").reduce((a, k) => (most(p, SOUNDS[k]) > most(p, SOUNDS[a]) ? k : a), "dog");
    const kind = most(p, SOUNDS[best]) > NEED[best] ? best : most(p, SOUNDS.other) > NEED.other ? "other" : null;
    return { p, kind: kind && kinds.includes(kind) && most(p, SOUNDS[kind]) > most(p, HUMAN) ? kind : null, near: Math.max(...kinds.map((k) => most(p, SOUNDS[k]))) };
  };
  const whole = await judge(audio), n = audio.length;
  let zones = [];
  if (n <= 2.5 * SR) { if (whole.kind) zones = [[0, n, whole.kind]]; }
  else if (whole.near > 0.05) {                       // 話し声と鳴き声が続いているときは、少しずつ聞いて分ける
    const win = 1.5 * SR, hop = 0.75 * SR;
    for (let a = 0; a + win / 2 < n; a += hop) {
      const b = Math.min(n, a + win), { kind } = await judge(audio.subarray(a, b)), last = zones[zones.length - 1];
      if (!kind) continue;
      if (last && last[2] === kind && a <= last[1]) last[1] = b; else zones.push([last ? Math.max(a, last[1]) : a, b, kind]);
    }
    zones = zones.map(([a, b, k]) => [a ? quietest(audio, a) : 0, b < n ? quietest(audio, b) : n, k]).filter(([a, b]) => b - a > SR / 8);
  }
  const out = [];
  for (const [a, b, kind] of zones) {
    const x = audio.subarray(a, b), vec = await voicePrint(x);
    if ((kind === "bird" || kind === "other") && Object.values(people).some((v) => dot(v, vec) > KNOWN)) continue;      // 「うん」などを、鳥の声と取り違えない
    out.push({ a, b, kind, vec, text: cryText(kind, await tag(x), x) });
  }
  return out;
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
  splitFree: ({ audio, people, guests }) => splitFree(audio, people, guests),
  talking: ({ audio }) => talking(audio),
  hum: ({ audio }) => hum(audio),
  write: ({ audio, lang, prompt }) => transcribe(audio, lang, prompt),
  which: ({ audio, langs }) => which(audio, langs),
  cry, cries,
  tagger: async () => { await getTagger(); },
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
