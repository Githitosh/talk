// ポチたま会話 — 声とラップを作る部分（画面とは別に動く）
// 文を声にするのは Open JTalk と hts_engine_API（修正 BSD）。声は「Mei」と「nitech_jp_atr503_m001」（CC BY 3.0）。
// ビートは計算だけで作り、録音された素材や、ほかの曲は使わない。
import open from "./jtalk/jtalk.mjs";
import { FFT, getFile, isKept, sizeOf } from "./files.js?v=16";

const RATE = 44100, STEP = 220, VOICE_HZ = 118, TEMPO = 100;      // ラップの声の高さの基準（一般的な男性の高さ）と、1分の拍の数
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

// ───────────── ラップの流れ ─────────────
const VOWEL = /^([aiueoAIUEON]|cl)$/, BAR = 15;           // 1文は16分音符15個ぶん（1小節から、息つぎの1つを引いた長さ）
/** 文を、16分音符の流れに乗せた声にする。長さと高さを決めてから声を作るので、音のつなぎ目がない。head: 最初の母音までの秒数 */
async function flow(text, tick, { hz, end, push }) {
  await load();
  const told = jt.ccall("voice_plan", "string", ["number", "string"], [1, text.replace(/[\s　、。,.!！?？…「」]+/g, "")]);
  const F = jt.ccall("voice_frame", "number", ["number"], [1]), ph = told.split(";").filter(Boolean).map((s) => { const [p, n, at] = s.split(" "); return { p, n: +n, at: +at }; });
  const beats = [];                                 // 1音（拍）ごとに、子音と母音をまとめる
  let head = [];
  for (let i = 1; i < ph.length - 1; i++) { head.push(i); if (VOWEL.test(ph[i].p)) { beats.push({ con: head.slice(0, -1), vow: i, first: ph[i].at === 1 }); head = []; } }
  if (beats.length < 2) return null;
  const n = beats.length, len = beats.map(() => 1), ends = beats.flatMap((_, i) => (i === n - 1 || beats[i + 1].first ? [i] : []));
  let spare = BAR - n;
  const slot = (i) => len.slice(0, i).reduce((a, b) => a + b, 0);
  for (const e of ends) if (e < n - 1 && spare > 0 && slot(e + 1) % 2) { len[e]++; spare--; }      // 言葉の頭を、8分音符の位置にそろえる
  if (spare > 0) { len[n - 1]++; spare--; }
  for (const e of ends) if (e < n - 1 && spare > 2) { len[e] += 2; spare -= 2; }
  const unit = Math.min(1, (BAR + 0.5) / slot(n)) * tick, natural = [];
  let t = 0;
  for (const b of beats) { for (const i of b.con) t += ph[i].n * F; natural.push(t); t += ph[b.vow].n * F; }
  // 母音の頭を、拍の位置7割・ふだんの話し方3割で決める（機械的にそろえすぎない）
  const starts = beats.flatMap((b, i) => (b.first || !i ? [i] : [])), on = beats.map((_, i) => {
    const s = starts.filter((k) => k <= i).at(-1), z = starts.find((k) => k > i) ?? n, g = slot(i) * unit, a = slot(s) * unit, b = slot(z) * unit;
    return 0.7 * g + 0.3 * (a + ((natural[i] - natural[s]) / ((natural[z] ?? t) - natural[s])) * (b - a));
  });
  const lead = 0.1, frames = new Int32Array(ph.length).fill(5), lift = new Float32Array(ph.length), con = beats.map((b, i) => b.con.reduce((s, k) => s + Math.max(5 * F, Math.min(ph[k].n * F, (0.55 * ((on[i] - (on[i - 1] ?? on[i] - tick)) || tick)) / b.con.length)), 0));
  const open = lead + con[0], stop = on[n - 1] + len[n - 1] * unit * 0.92;
  let at = Math.round(lead / F);
  frames[0] = at;
  beats.forEach((b, i) => {
    const goal = Math.round((open + on[i]) / F), each = Math.max(5, Math.floor((goal - at) / Math.max(1, b.con.length)));
    b.con.forEach((k, j) => { frames[k] = j === b.con.length - 1 ? Math.max(5, goal - at) : each; at += frames[k]; });
    const next = i < n - 1 ? open + on[i + 1] - con[i + 1] : open + stop;
    frames[b.vow] = Math.max(5, Math.round(next / F) - at); at += frames[b.vow];
    const p = i / (n - 1), up = (slot(i) % 4 === 0 ? push : 0) + 1.6 * (0.5 - p) + (i === n - 1 ? end : i === n - 2 ? end * 0.4 : 0);
    for (const k of [...b.con, b.vow]) lift[k] = up;
  });
  frames[ph.length - 1] = Math.round(0.12 / F);
  const a = jt._malloc(ph.length * 8), size = (jt.HEAPF32.set(new Float32Array(frames.buffer), a >> 2), jt.HEAPF32.set(lift, (a >> 2) + ph.length), jt.ccall("voice_flow", "number", ["number", "number", "number", "number", "number"], [1, a, a + ph.length * 4, hz, 0.8]));
  jt._free(a);
  if (!size) return null;
  const from = jt._voice_data() >> 2;
  return { x: resample(Float64Array.from(jt.HEAPF32.subarray(from, from + size)), jt._voice_rate(1), RATE), head: open, moras: n };
}

/** 声の大きさのむらをならす */
function even(x, power, floor = 0) {
  const n = Math.floor(0.03 * RATE), sum = new Float64Array(x.length + n + 1);
  for (let i = 0; i < x.length + n; i++) { const j = i - (n >> 1), v = j >= 0 && j < x.length ? x[j] : 0; sum[i + 1] = sum[i] + v * v; }
  const env = Float64Array.from(x, (_, i) => Math.sqrt(Math.max(0, sum[i + n] - sum[i]) / n)), top = peak(env) || 1;
  return x.map((v, i) => (env[i] > 0.012 * top ? v * Math.max(env[i] / top, 0.06) ** -power : v * floor));
}

// ───────────── ビート ─────────────
/** beats 拍ぶんの伴奏。hush の間は太鼓を減らして、動物の声に拍をまかせる */
function makeBeat(beats, beat, fight, first, hush) {
  let seed = 7;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const normal = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const out = new Float64Array(Math.floor((beats + 2.4) * beat * RATE)), TAU = 2 * Math.PI;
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
  const pad = (notes, sec) => make(sec, (t) => notes.reduce((s, f) => s + Math.sin(TAU * f * t) + 0.35 * Math.sin(TAU * 2.003 * f * t), 0) * Math.min(1, t * 6) * Math.min(1, (sec - t) * 6));      // うしろで伸びる、やわらかい音
  const chords = [[[110, 164.8, 196, 261.6], 55], [[146.8, 174.6, 220, 261.6], 73.4]];      // Am7 と Dm7
  const late = 0.04;                                // 裏の音をわずかに遅らせて、ゆったりした乗りにする
  for (let q = 0; q < first * 2; q++) add(q / 2, hat, 0.06);
  for (let bar = first, n = 0; bar < beats; bar += 4, n++) {
    const [notes, low] = chords[n % 2], quiet = bar >= hush[0] && bar < hush[1];
    if (!quiet) for (const at of fight ? [0, 0.75, 2, 2.5] : [0, 1.75, 2.5]) add(bar + at, kick, at === 1.75 ? 0.45 : 0.75); else add(bar, kick, 0.6);
    if (!quiet) for (const at of [1, 3]) add(bar + at, snare, fight ? 0.38 : 0.26);
    for (let q = 0; q < 16; q++) if (fight || q % 2 === 0 || !quiet) add(bar + q * 0.25 + (q % 2 ? late : 0), hat, (q % 4 === 2 ? 0.075 : q % 2 ? 0.028 : 0.05) * (quiet ? 0.7 : 1));
    add(bar, pad(notes.slice(1), 4 * beat), 0.028);
    for (const [at, pick] of quiet ? [[0, [0, 1, 2, 3]]] : [[0, [0, 1, 2, 3]], [1.5, [1, 2, 3]], [2.5, [0, 2, 3]], [3.5, [2, 3]]]) pick.forEach((m, j) => add(bar + at + j * 0.035, pluck(notes[m], beat * 1.7), 0.16));
    for (const at of quiet ? [0] : [0, 2.5]) add(bar + at, make(beat * 1.4, (t) => Math.tanh(1.3 * Math.sin(TAU * low * t)) * Math.min(1, t * 120) * Math.exp(-t * 2.4)), 0.28);
  }
  add(beats, kick, 0.8);
  if (fight) add(beats, make(1.4, (t) => [523, 784, 1318, 1760].reduce((s, f) => s + Math.sin(TAU * f * t), 0) * Math.exp(-t * 3)), 0.09);      // 最後はゴング
  else [110, 164.8, 196, 261.6, 329.6].forEach((n, j) => add(beats + j * 0.06, pluck(n, 1.4), 0.2));
  return out;
}

/** 歌詞を声にして、ビートに乗せる。文1・文2・鳴き声・文3・文4 の順。cries は { cat, dog }（{ audio, rate }） */
async function makeRap({ lines, fight, cries }) {
  const beat = 60 / TEMPO, first = 2, order = [0, 1, null, 2, 3], total = first + 4 * order.length, tick = beat / 4;
  const track = makeBeat(total, beat, fight, first, [first + 8, first + 12]), voice = new Float64Array(track.length), pets = new Float64Array(track.length), cues = [];
  const put = (to, x, at, gain) => { const a = Math.round(at * RATE); for (let k = Math.max(0, -a); k < x.length && a + k < to.length; k++) to[a + k] += gain * x[k]; };
  for (const [i, l] of order.entries()) {
    const at = (first + 4 * i) * beat;
    cues.push(at);
    if (l === null) continue;
    const r = await flow(lines[l], tick, { hz: VOICE_HZ * (fight ? 1.12 : 1), end: l % 2 ? -1.5 : 1.5, push: fight ? 1.3 : 0.8 });
    if (!r) continue;
    let x = even(equalize(r.x, [[60, -24], [100, 0], [700, 0], [2800, 3], [7000, 1.5], [12000, -2]]), 0.3, 0.3);
    const m = peak(x) || 1;
    x = x.map((v) => Math.tanh((1.25 * v) / m) * 0.78);
    put(voice, x, at - r.head, 1);
    const tail = x.slice(Math.floor(x.length * 0.66));      // うしろが空く文の語尾にだけ、小さなやまびこを付ける
    if (l % 2) put(voice, tail, at - r.head + (x.length - tail.length) / RATE + 3 * tick, 0.1);
  }
  const cry = (c) => { if (!c) return null; const x = resample(trim(Float64Array.from(c.audio)), c.rate, RATE).slice(0, Math.floor(1.05 * RATE)), m = peak(x) || 1, n = Math.min(x.length >> 1, 1500); return x.map((v, k) => (v / m) * Math.min(1, (x.length - 1 - k) / n)); };
  const cat = cry(cries?.cat), dog = cry(cries?.dog), hit = (x, at, gain) => x && put(pets, x, at * beat, gain);
  hit(dog, 0, 0.42); hit(dog, 1, 0.42);              // はじまりの合図
  const b = first + 8;
  hit(cat, b, 0.62); hit(dog, b + 2, 0.5); hit(dog, b + 2.75, 0.42); hit(cat ?? dog, b + 3.25, 0.3);      // 真ん中の、ニャー・ワンワン
  hit(cat, total, 0.5); hit(dog, total + 1.5, 0.42);      // 締め
  // 声の少しうしろに、小さな部屋の響きを付けてなじませる
  const wet = new Float64Array(track.length);
  for (const [ms, g] of [[23, 0.09], [37, 0.075], [53, 0.06], [71, 0.045], [97, 0.03]]) { const d = Math.floor((ms / 1000) * RATE); for (let k = d; k < wet.length; k++) wet[k] += g * (voice[k - d] + 0.8 * pets[k - d]); }
  const fade = Math.floor(0.9 * beat * RATE), audio = new Float32Array(track.length);
  for (let k = 0; k < audio.length; k++) audio[k] = Math.tanh(0.5 * track[k] * Math.min(1, (audio.length - 1 - k) / fade) + 0.95 * voice[k] + 0.9 * pets[k] + wet[k]) * 0.9;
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
  x = even(x, 0.45);                                // 小さい音を持ち上げて、大きさをそろえる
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
