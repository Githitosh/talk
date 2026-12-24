// ポチたま会話 — 画面の言葉（日本語と英語）。日本語の文を T`…` で書き、英語は en.js の表から引く
import { EN, EN_LIKE, EN_PARTS } from "./en.js?v=10";
let ui = "ja";
export const setUi = (k) => { ui = k; };
export const english = () => ui === "en";
/** T`残り ${3}` のように書く。英語のときは、表の「残り {0}」の訳に入れ直す */
export function T(parts, ...v) {
  if (ui === "ja") return parts.reduce((s, p, i) => s + v[i - 1] + p);
  const s = EN[parts.reduce((a, p, i) => `${a}{${i - 1}}${p}`)];
  return s == null ? parts.reduce((a, p, i) => a + v[i - 1] + p) : s.replace(/\{(\d)\}/g, (_, i) => v[i]);
}
/** 部品のほうから届いた、決まった日本語（鳴き声や、うまくいかなかった理由）を引く */
export function tx(s) {
  if (ui === "ja") return s;
  const [re, to] = EN_LIKE.find(([r]) => r.test(s)) ?? [];
  return EN[s] ?? EN_PARTS[s] ?? (re ? s.replace(re, to) : s);
}
