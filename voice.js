// おしゃべりの記録 — 声とラップを作る部分（画面とは別に動く）
// 文を声にするのは Open JTalk と hts_engine_API（修正 BSD）。声は「Mei」と「nitech_jp_atr503_m001」（CC BY 3.0）。
// ビートは計算だけで作り、録音された素材や、ほかの曲は使わない。
import open from "./jtalk/jtalk.mjs";
import { FFT, getFile, isKept, sizeOf } from "./files.js?v=2";

const RATE = 44100, STEP = 220, VOICE_HZ = 118;          // ラップの声の高さの基準（一般的な男性の高さ）
const PARTS = ["jt-sys", "jt-matrix", "jt-char", "jt-unk", "voice-f", "voice-m"];
let jt = null;

async function gunzip(bytes) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}

let ready = null;
function load() {
  return (ready ??= (async () => {
    const total = sizeOf(PARTS);
    let done = 0, last = 0;
    const progress = (n) => { done += n; if (performance.now() - last > 150 || done === total) { last = performance.now(); postMessage({ progress: done / total }); } };
    const m = await open({ locateFile: (f) => new URL(`./jtalk/${f}`, import.meta.url).href });
    m.FS.mkdir("/dic");
    const put = async (part, path) => { const d = await gunzip(await getFile(part, progress)); m.FS.writeFile(path, d, { canOwn: true }); };
    await put("jt-sys", "/dic/sys.dic"); await put("jt-matrix", "/dic/matrix.bin");
    await put("jt-char", "/dic/char.bin"); await put("jt-unk", "/dic/unk.dic");
    await put("voice-f", "/f.htsvoice"); await put("voice-m", "/m.htsvoice");
    const err = m.ccall("voice_open", "number", ["string", "string", "string"], ["/dic", "/f.htsvoice", "/m.htsvoice"]);
    if (err) throw new Error(`声の準備ができませんでした（${err}）`);
    for (const f of ["/dic/sys.dic", "/dic/matrix.bin", "/dic/char.bin", "/dic/unk.dic", "/f.htsvoice", "/m.htsvoice"]) m.FS.unlink(f);
    jt = m;
  })().catch((e) => { ready = null; throw e; }));
}

/** 文を声にする。who は 0: 女性 / 1: 男性 */
async function speak(text, who) {
  await load();
  const n = jt.ccall("voice_say", "number", ["number", "string", "number", "number"], [who, text, 1, 0]);
  const at = jt._voice_data() >> 2, x = Float64Array.from(jt.HEAPF32.subarray(at, at + n));
  return resample(x, jt._voice_rate(who), RATE);
}

// ───────────── 音の計算 ─────────────
const peak = (x) => { let m = 0; for (const v of x) { const a = Math.abs(v); if (a > m) m = a; } return m; };
const hanning = (n) => Float64Array.from({ length: n }, (_, i) => (n < 2 ? 1 : 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1))));
const median = (a) => { const s = [...a].sort((p, q) => p - q), h = s.length >> 1; return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : 0; };

/** 音の速さ（サンプリング周波数）を変える。長さの比だけを変えれば、口の響きの大きさも変えられる */
function resample(x, from, to) {
  if (from === to) return x;
  const n = Math.ceil((x.length * to) / from), out = new Float64Array(n), cut = Math.min(1, to / from), half = 16 / cut;
  for (let i = 0; i < n; i++) {
    const c = (i * from) / to, a = Math.max(0, Math.ceil(c - half)), b = Math.min(x.length - 1, Math.floor(c + half));
    let s = 0;
    for (let k = a; k <= b; k++) {
      const d = k - c, p = Math.PI * d * cut;
      s += x[k] * (p ? Math.sin(p) / p : 1) * (0.5 + 0.5 * Math.cos((Math.PI * d) / half));
    }
    out[i] = s * cut;
  }
  return out;
}

function trim(x) {                                  // 前後の無音を落とす
  const th = 0.02 * Math.max(1e-6, peak(x));
  let a = 0, b = x.length;
  while (a < b && Math.abs(x[a]) <= th) a++;
  while (b > a && Math.abs(x[b - 1]) <= th) b--;
  return x.slice(a, b);
}

/** 約5ミリ秒ごとの声の高さ（Hz）。声帯の鳴っていない子音などは 0 */
function pitchTrack(x) {
  const size = 1764, lo = Math.floor(RATE / 420), hi = Math.floor(RATE / 70), N = 4096, fft = new FFT(N), w = hanning(size);
  const top = peak(x) || 1, out = [], f = new Float64Array(N), sp = new Float64Array(N), ac = new Float64Array(hi + 1);
  for (let i = 0; i < x.length; i += STEP) {
    let mean = 0, power = 0;
    for (let k = 0; k < size; k++) { const j = i + k - size / 2; f[k] = j >= 0 && j < x.length ? x[j] : 0; mean += f[k] / size; }
    for (let k = 0; k < size; k++) { f[k] = (f[k] - mean) * w[k]; power += f[k] * f[k]; }
    if (power < size * (0.02 * top) ** 2) { out.push(0); continue; }
    fft.power(f);
    for (let k = 0; k < N; k++) sp[k] = fft.re[k] ** 2 + fft.im[k] ** 2;
    fft.power(sp);
    let lag = lo;
    for (let k = 0; k <= hi; k++) { ac[k] = fft.re[k] / N / power / (1 - (0.6 * (hi + 1)) / size * (k / hi)); if (k > lo && ac[k] > ac[lag]) lag = k; }
    for (let k = lo + 1; k < lag; k++) if (ac[k] > 0.88 * ac[lag] && ac[k] >= ac[k - 1] && ac[k] >= ac[k + 1]) { lag = k; break; }      // 1オクターブ低く取り違えないように
    out.push(ac[lag] > 0.42 ? RATE / lag : 0);
  }
  for (let i = 2; i < out.length - 2; i++) out[i] = out[i] ? median(out.slice(i - 2, i + 3)) : 0;      // 1か所だけ飛んだ値をならす
  return out;
}

/** 音の出だし（母音が立ち上がるところ）の位置を探す */
function syllables(x) {
  const n = 1024, fft = new FFT(n), w = hanning(n), spec = [], f = new Float64Array(n);
  for (let i = 0; i < Math.max(1, x.length - n); i += STEP) {
    for (let k = 0; k < n; k++) f[k] = (x[i + k] ?? 0) * w[k];
    fft.power(f);
    spec.push(Float64Array.from({ length: 86 }, (_, k) => Math.log1p(60 * Math.hypot(fft.re[k + 4], fft.im[k + 4]))));
  }
  if (spec.length < 8) return [];
  let rise = [];
  for (let i = 3; i < spec.length; i++) { let s = 0; for (let k = 0; k < 86; k++) s += Math.max(0, spec[i][k] - spec[i - 3][k]); rise.push(s); }
  const g = hanning(7), gs = g.reduce((a, b) => a + b);
  rise = rise.map((_, i) => g.reduce((s, v, k) => s + v * (rise[i + 3 - k] ?? 0), 0) / gs);
  let peaks = [];
  for (let i = 1; i < rise.length - 1; i++) if (rise[i] > rise[i - 1] && rise[i] >= rise[i + 1]) peaks.push(i);
  const keep = [];                                  // 近すぎる山は、高いほうを残す
  for (const p of [...peaks].sort((a, b) => rise[b] - rise[a])) if (keep.every((q) => Math.abs(p - q) >= 16)) keep.push(p);
  const need = 0.12 * (Math.max(...rise) || 1);
  peaks = keep.sort((a, b) => a - b).filter((p) => {
    let l = rise[p], r = rise[p];
    for (let i = p - 1; i >= 0 && rise[i] <= rise[p]; i--) l = Math.min(l, rise[i]);
    for (let i = p + 1; i < rise.length && rise[i] <= rise[p]; i++) r = Math.min(r, rise[i]);
    return rise[p] - Math.max(l, r) >= need;
  });
  return peaks.map((p) => Math.floor((p + 1.5) * STEP + n / 2));
}

/** 言葉の1音1音の出だしを16分音符にそろえる、時刻の対応表 [できあがり, もとの声] を作る */
function onGrid(x, size, grid) {
  const scale = size / x.length, table = [[0, 0]];
  for (const s of syllables(x)) {
    const goal = Math.floor(Math.round((s * scale) / grid) * grid), [t0, s0] = table[table.length - 1], l0 = size - goal, l1 = x.length - s;
    if (!(goal > t0 && s > s0 && l0 > 0 && l1 > 0)) continue;
    const a = (goal - t0) / ((s - s0) * scale), b = l0 / (l1 * scale);
    if (a > 0.55 && a < 1.8 && b > 0.5 && b < 2) table.push([goal, s]);
  }
  return [...table, [size, x.length]];
}

/** 声を1周期ずつ切り出して並べ直し、長さと高さを別々に変える（PSOLA という方法） */
function revoice(x, table, base, flat, lift) {
  const f0 = pitchTrack(x), voiced = f0.filter((v) => v > 0), middle = voiced.length ? median(voiced) : base;
  const at = (s) => f0[Math.min(f0.length - 1, Math.max(0, Math.floor(s / STEP)))], marks = [];
  for (let s = 0; s < x.length;) {                  // もとの声の、1周期ごとの山の位置
    const f = at(s);
    if (f) {
      const p = Math.floor(RATE / f), q = Math.floor(p / 4), b = Math.min(x.length, s + q + 1);
      let a = Math.max(0, s - q);
      if (marks.length) a = Math.max(a, marks[marks.length - 1][0] + Math.floor(p / 2));
      if (b > a) { let m = a; for (let i = a; i < b; i++) if (x[i] > x[m]) m = i; s = m; }
      marks.push([s, p, true]); s += p;
    } else { marks.push([s, STEP, false]); s += STEP; }
  }
  const size = table[table.length - 1][0], out = new Float64Array(size + 2000);
  const win = new Map(), hann = (n) => win.get(n) ?? win.set(n, hanning(n)).get(n);
  let seg = 0, k = 0;
  for (let t = 0; t < size;) {
    while (seg < table.length - 2 && t >= table[seg + 1][0]) seg++;
    const [t0, s0] = table[seg], [t1, s1] = table[seg + 1], src = s0 + ((t - t0) / (t1 - t0)) * (s1 - s0);
    while (k + 1 < marks.length && Math.abs(marks[k + 1][0] - src) <= Math.abs(marks[k][0] - src)) k++;
    while (k > 0 && Math.abs(marks[k - 1][0] - src) < Math.abs(marks[k][0] - src)) k--;
    const [m, p, sound] = marks[k], a = Math.max(0, m - p), b = Math.min(x.length, m + p), w = hann(2 * p), i = Math.floor(t) - (m - a);
    if (i >= 0) for (let j = a; j < b && i + j - a < out.length; j++) out[i + j - a] += x[j] * w[j - (m - p)];
    if (sound) {
      const semi = Math.max(-7, Math.min(7, 12 * Math.log2(Math.max(at(m), 60) / middle))) * flat + lift(t / size);
      t += RATE / (base * 2 ** (semi / 12));
    } else t += STEP;
  }
  return out.slice(0, size);
}

// ───────────── ビート ─────────────
function makeBeat(beats, beat, fight) {
  let seed = 7;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const normal = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const out = new Float64Array(Math.floor((beats + 1.4) * beat * RATE)), TAU = 2 * Math.PI;
  const make = (sec, f) => Float64Array.from({ length: Math.floor(sec * RATE) }, (_, i) => f(i / RATE));
  const add = (at, s, gain) => { const i = Math.floor(at * beat * RATE); for (let k = 0; k < s.length && i + k < out.length; k++) out[i + k] += gain * s[k]; };
  const pluck = (hz, sec) => {                      // 弦をはじいた音（短い雑音を、弦の長さで繰り返しならす）
    const size = Math.floor(RATE / hz), m = Math.floor(sec * RATE), s = new Float64Array(m), raw = Array.from({ length: size }, () => rnd() * 2 - 1);
    let ring = raw.map((_, i) => { let v = 0; for (let k = -2; k <= 2; k++) v += (raw[i + k] ?? 0) / 5; return v; });
    for (let i = 0; i < m; i += size) { for (let k = 0; k < size && i + k < m; k++) s[i + k] = ring[k]; ring = ring.map((v, k) => 0.4975 * (v + ring[(k - 1 + size) % size])); }
    for (let k = 0; k < 400; k++) s[m - 400 + k] *= 1 - k / 399;
    return s;
  };
  const kick = make(0.3, (t) => Math.sin(TAU * (46 * t + 7 * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 12));
  let p1 = 0, p2 = 0, p3 = 0;
  const snare = make(0.18, (t) => { const v = normal(), d = v - p1; p1 = v; return (0.55 * d + 0.4 * Math.sin(TAU * 185 * t)) * Math.exp(-t * 24); });
  const hat = make(0.05, (t) => { const v = normal(), d = v - p2, e = d - p3; p2 = v; p3 = d; return e * Math.exp(-t * 95); });
  const chords = [[[110, 164.8, 196, 261.6], 55], [[146.8, 174.6, 220, 261.6], 73.4]];      // Am7 と Dm7
  const late = 0.06;                                // 裏の音をわずかに遅らせて、ゆったりした乗りにする
  for (let bar = 0; bar < beats; bar += 4) {
    const [notes, low] = chords[(bar / 4) % 2];
    for (const at of fight ? [0, 0.75, 2, 2.5] : [0, 2.5]) add(bar + at, kick, 0.8);
    for (const at of [1, 3]) add(bar + at, snare, fight ? 0.42 : 0.3);
    for (let q = 0; q < (fight ? 16 : 8); q++) add(bar + q * (fight ? 0.25 : 0.5) + (q % 2 ? late : 0), hat, q % 2 ? 0.05 : 0.08);
    for (const [at, pick] of [[0, [0, 1, 2, 3]], [1.5, [1, 2, 3]], [2.5, [0, 2, 3]], [3.5, [2, 3]]]) pick.forEach((n, j) => add(bar + at + j * 0.03, pluck(notes[n], beat * 1.3), 0.2));
    for (const at of [0, 2.5]) add(bar + at, make(beat * 1.1, (t) => Math.tanh(1.4 * Math.sin(TAU * low * t)) * Math.min(1, t * 200) * Math.exp(-t * 2.6)), 0.3);
  }
  add(beats, kick, 0.9);
  if (fight) add(beats, make(1.5, (t) => [523, 784, 1318, 1760].reduce((s, f) => s + Math.sin(TAU * f * t), 0) * Math.exp(-t * 3)), 0.1);      // 最後はゴング
  else [110, 164.8, 196, 261.6, 329.6].forEach((n, j) => add(beats + j * 0.05, pluck(n, 1.6), 0.24));
  return out;
}

/** 歌詞を声にしてビートに乗せる */
async function makeRap({ lines, fight }) {
  const beat = 60 / 80, intro = 1, slot = 2, grid = (beat / 4) * RATE;       // 前奏1拍、1フレーズ2拍、1音は16分音符が目安
  const clips = [];
  for (const l of lines) clips.push(await speak(l, 1));
  const track = makeBeat(intro + slot * lines.length, beat, fight), song = new Float64Array(track.length), cues = [];
  clips.forEach((raw, i) => {
    const start = (intro + slot * i) * beat;
    cues.push(start);
    const x = trim(raw), top = peak(x);
    if (x.length < 4000) return;
    for (let k = 0; k < x.length; k++) x[k] /= top;
    const size = Math.floor(Math.min(Math.round((x.length * 1.12) / grid) * grid, (4 * slot - 0.5) * grid)), end = i % 2 ? -1 : 1.5;      // 語尾を、上げる・下げるの交互にする
    const lift = (p) => (fight ? 2 : 1) * (0.8 - p) + (p > 0.72 ? end : 0);
    const c = revoice(x, onGrid(x, Math.max(size, Math.floor(4 * grid)), grid), VOICE_HZ * (fight ? 1.12 : 1), 0.55, lift);
    const m = Math.max(1e-6, peak(c)), fade = Math.min(c.length >> 1, 260);
    for (let k = 0; k < c.length; k++) c[k] = Math.tanh((1.7 * c[k]) / m) * 0.66 * Math.min(1, k / (fade - 1), (c.length - 1 - k) / (fade - 1));
    const a = Math.floor(start * RATE), tail = Math.floor(c.length * 0.62), e = a + Math.floor(tail + 3 * grid);
    for (let k = 0; k < c.length && a + k < song.length; k++) song[a + k] += c[k];
    for (let k = tail; k < c.length && e + k - tail < song.length; k++) song[e + k - tail] += c[k] * 0.1;      // 韻を踏む語尾にだけ、小さなやまびこを付ける
  });
  const fade = Math.floor(0.5 * beat * RATE), audio = new Float32Array(track.length);
  for (let k = 0; k < audio.length; k++) audio[k] = Math.tanh(0.55 * track[k] * Math.min(1, (audio.length - 1 - k) / (fade - 1)) + 1.1 * song[k]) * 0.85;
  return { audio, rate: RATE, cues, beat };
}

// ───────────── 会話に入る人の声 ─────────────
const KINDS = { f: [0, 0], f2: [0, -3], m: [1, 0], m2: [1, 3] };

/** 部屋で聞き取りやすいように、低い音を抑えて高い音を少し足す */
function equalize(x, points) {
  let N = 2;
  while (N < x.length) N *= 2;
  const fft = new FFT(N), pad = new Float64Array(N);
  pad.set(x);
  fft.power(pad);
  const re = fft.re.slice(), im = fft.im.slice(), gain = (f) => {
    const l = Math.log(Math.max(f, 1));
    if (l <= Math.log(points[0][0])) return points[0][1];
    for (let i = 1; i < points.length; i++) { const a = Math.log(points[i - 1][0]), b = Math.log(points[i][0]); if (l <= b) return points[i - 1][1] + ((l - a) / (b - a)) * (points[i][1] - points[i - 1][1]); }
    return points[points.length - 1][1];
  };
  // 実数の列の逆変換を、同じ計算を2回使って求める
  for (let k = 0; k < N; k++) { const g = 10 ** (gain((Math.min(k, N - k) * RATE) / N) / 20); re[k] *= g; im[k] *= g; }
  fft.power(re); const a = fft.re.slice();
  fft.power(im);
  return Float64Array.from(x, (_, i) => (a[i] + fft.im[i]) / N);
}

async function talkVoice({ text, kind }) {
  const [who, tone] = KINDS[kind] ?? KINDS.f;
  let x = trim(await speak(text, who));
  if (x.length < 2000) throw new Error("声を作れませんでした。");
  if (tone) {
    const v = pitchTrack(x).filter((f) => f > 0);
    x = revoice(x, [[0, 0], [x.length, x.length]], (v.length ? median(v) : who ? 118 : 215) * 2 ** (tone / 12), 1, () => 0);
  }
  x = equalize(x, [[70, -24], [110, 0], [900, 0], [2800, 4], [6000, 2], [12000, 0]]);
  const n = Math.floor(0.03 * RATE), sum = new Float64Array(x.length + n + 1);      // 小さい音を持ち上げて、大きさをそろえる
  for (let i = 0; i < x.length + n; i++) { const j = i - (n >> 1), v = j >= 0 && j < x.length ? x[j] : 0; sum[i + 1] = sum[i] + v * v; }
  const env = Float64Array.from(x, (_, i) => Math.sqrt(Math.max(0, sum[i + n] - sum[i]) / n)), top = peak(env) || 1;
  x = x.map((v, i) => (env[i] > 0.012 * top ? v * Math.max(env[i] / top, 0.06) ** -0.45 : 0));
  const m = peak(x); x = x.map((v) => Math.tanh((2 * v) / m));
  const m2 = 0.95 / peak(x), bell = Math.floor(0.42 * RATE), audio = new Float32Array(bell + x.length + Math.floor(0.1 * RATE));
  for (let i = 0; i < bell; i++) for (const [f, d] of [[880, 0], [1174.7, 0.11]]) { const t = Math.max(i / RATE - d, 0); audio[i] += 0.22 * Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 13) * Math.min(1, t * 400); }
  for (let i = 0; i < x.length; i++) audio[bell + i] = x[i] * m2 * Math.min(1, (x.length - 1 - i) / 299);
  return { audio, rate: RATE };
}

const jobs = { load, rap: makeRap, talk: talkVoice, kept: () => isKept(PARTS), size: () => sizeOf(PARTS) };
let line = Promise.resolve();
onmessage = ({ data }) => {
  line = line.then(async () => {
    try { const value = await jobs[data.job](data); postMessage({ id: data.id, value }, value?.audio ? [value.audio.buffer] : []); }
    catch (e) { postMessage({ id: data.id, error: String(e?.message ?? e) }); }
  });
};
postMessage({ hello: true });
