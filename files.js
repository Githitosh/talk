// おしゃべりの記録 — 部品の受け取りと、音の計算の共通部分
const CACHE = "oshaberi-models-1";
export const MODELS = await (await fetch("./models/list.json", { cache: "no-cache" })).json();
const base = import.meta.url;

// ───────────── ファイルの受け取り（一度受け取ったら端末に残す） ─────────────
async function sha(buf) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function getFile(name, progress) {
  const info = MODELS[name], out = new Uint8Array(info.size);
  const store = await caches.open(CACHE).catch(() => null);           // 端末の空きが足りないときなどは、残さずに使う
  let at = 0;
  for (const part of info.parts) {
    const url = new URL(`./models/${part.file}`, base).href;
    let buf = null, kept = await store?.match(url).catch(() => null);
    if (kept) {
      buf = await kept.arrayBuffer();
      if (buf.byteLength !== part.size || (await sha(buf)) !== part.sha) { buf = null; await store.delete(url); }
      else progress(part.size, 0);
    }
    if (!buf) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${part.file} を受け取れませんでした（${res.status}）`);
      const reader = res.body.getReader(), got = new Uint8Array(part.size);
      let n = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (n + value.length > part.size) throw new Error(`${part.file} の大きさが合いません`);
        got.set(value, n);
        n += value.length;
        progress(value.length, value.length);
      }
      buf = got.buffer;
      if (n !== part.size || (await sha(buf)) !== part.sha) throw new Error(`${part.file} が壊れています。もう一度お試しください`);
      await store?.put(url, new Response(buf.slice(0))).catch(() => {});
    }
    out.set(new Uint8Array(buf), at);
    at += part.size;
  }
  return out;
}

/** その部品が、もう端末に入っているか */
export async function isKept(names) {
  const store = await caches.open(CACHE).catch(() => null);
  if (!store) return false;
  const have = new Set((await store.keys()).map((r) => r.url.split("/").pop()));
  return names.every((f) => MODELS[f].parts.every((p) => have.has(p.file)));
}
export const sizeOf = (names) => names.reduce((s, f) => s + MODELS[f].size, 0);

// ───────────── フーリエ変換 ─────────────
export class FFT {
  constructor(n) {
    this.n = n;
    this.cos = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * i) / n));
    this.sin = Float64Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * i) / n));
    this.re = new Float64Array(n); this.im = new Float64Array(n);
    this.a = new Float64Array(n); this.b = new Float64Array(n);
  }
  _run(x, off, step, n, re, im, ro) {
    if (n % 2) {                                    // 奇数になったら、定義どおりに足し合わせる
      for (let k = 0; k < n; k++) {
        let r = 0, i = 0;
        for (let t = 0; t < n; t++) {
          const w = ((k * t) % n) * (this.n / n), v = x[off + t * step];
          r += v * this.cos[w]; i -= v * this.sin[w];
        }
        re[ro + k] = r; im[ro + k] = i;
      }
      return;
    }
    const h = n / 2;
    this._run(x, off, step * 2, h, re, im, ro);
    this._run(x, off + step, step * 2, h, re, im, ro + h);
    const s = this.n / n;
    for (let k = 0; k < h; k++) {
      const c = this.cos[k * s], d = -this.sin[k * s], r = re[ro + h + k], i = im[ro + h + k];
      const tr = r * c - i * d, ti = r * d + i * c, r0 = re[ro + k], i0 = im[ro + k];
      re[ro + k] = r0 + tr; im[ro + k] = i0 + ti; re[ro + h + k] = r0 - tr; im[ro + h + k] = i0 - ti;
    }
  }
  power(x) { this._run(x, 0, 1, this.n, this.re, this.im, 0); return this; }
}
