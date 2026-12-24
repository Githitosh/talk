// ポチたま会話 — 言葉の処理（絵文字・題名・X の文章の読み取り・歌詞）と、発言の区切り
import { ADS, AVOID_EN, CHATTY, DULL, DULL_EN, EMOJI, EMOJI_EN, FEEL, FIGHT, FIGHT_EN, GRAVE, KINDS, THINGS } from "./data.js?v=16";
import { T, english } from "./i18n.js?v=16";

const nfkc = (s) => s.normalize("NFKC");
const uniq = (a) => [...new Set(a)];

// ───────────── 発言の区切り ─────────────
export const BLOCK = 0.03, MIN_LEVEL = 0.004, SR = 16000;
export const rms = (x) => { let s = 0; for (const v of x) s += v * v; return x.length ? Math.sqrt(s / x.length) : 0; };

/** 音のかたまりが声と言える大きさかを、周囲の雑音の大きさに合わせて判定する */
export class Loudness {
  recent = [];
  test(level) {
    this.recent.push(level);
    if (this.recent.length > 133) this.recent.shift();
    // 話し声には必ず短い切れ目があるので、直近4秒の静かなところを周囲の雑音の大きさとみなす
    const s = Float64Array.from(this.recent).sort();
    return level > Math.max(MIN_LEVEL, 2.5 * s[Math.floor((s.length - 1) * 0.1)]);
  }
}

/** 発言の始まりと終わりを見つけて、1つずつ切り出す */
export class Segmenter {
  /** min: 声と認める最短の長さ、silence: 終わりとみなす静けさ、max: いったん区切る長さ（秒） */
  constructor(rate, { min = 0.25, silence = 0.7, max = 20 } = {}) { this.rate = rate; this.min = min; this.silence = silence; this.max = max; this.loud = new Loudness(); this.before = []; this.reset(); }
  reset() { this.speaking = false; this.blocks = []; this.before = []; this.cry = []; this.tail = []; this.run = this.quiet = this.voiced = this.after = 0; }
  feed(block, level = rms(block)) {
    const loud = this.loud.test(level);
    if (!this.speaking) {
      this.before.push(block);
      if (this.before.length > 13) this.before.shift();
      this.run = loud ? this.run + 1 : 0;
      if (this.tail.length && ++this.after > 10 && this.run < 3) this.cry = this.tail = [];
      if (this.run >= 3) {
        this.speaking = true;
        // アプリの動物が鳴き終わる前から話していたなら、鳴いている間の音も付けて、話し始めを残す
        const over = this.tail.length > 3 && this.tail.slice(-4).filter((b) => b.loud).length >= 3;
        this.blocks = [...(over ? this.cry : []), ...this.tail.map((b) => b.block), ...this.before];
        this.cry = this.tail = [];
        this.start = Date.now() - this.blocks.length * BLOCK * 1000;
        this.quiet = 0; this.voiced = this.run;
      }
      return null;
    }
    this.blocks.push(block);
    this.quiet = loud ? 0 : this.quiet + 1;
    if (loud) this.voiced++;
    return this.quiet * BLOCK >= this.silence || this.blocks.length * BLOCK >= this.max ? this.flush() : null;
  }
  /** アプリの動物が鳴いている間の音。静かだったことにして飛ばすが、話し声と重なったときのために取っておく */
  skip(block, ended = false) {
    if (!this.speaking) {
      this.run = this.after = 0; this.before = [];
      if (!ended) { if (this.tail.length) { this.cry = []; this.tail = []; } this.cry = [...this.cry, block].slice(-60); } else this.tail = [...this.tail, { block, loud: this.loud.test(rms(block)) }].slice(-40);
      return null;
    }
    this.blocks.push(new Float32Array(block.length));
    this.quiet++;
    return this.quiet * BLOCK >= this.silence ? this.flush() : null;
  }
  /** たまっている発言を取り出す。短すぎる音（物音など）は捨てる */
  flush() {
    const { blocks, voiced, start } = this, extra = this.quiet - Math.round(0.2 / BLOCK);
    this.reset();
    if (voiced * BLOCK < this.min) return null;
    const raw = glue(extra > 0 ? blocks.slice(0, -extra) : blocks);
    return { audio: to16k(raw, this.rate), raw, rate: this.rate, start, voiced: voiced * BLOCK };
  }
}

export function glue(blocks) {
  const out = new Float32Array(blocks.reduce((s, b) => s + b.length, 0));
  let at = 0;
  for (const b of blocks) { out.set(b, at); at += b.length; }
  return out;
}

export function to16k(x, rate) {
  if (rate === SR) return x;
  const n = Math.floor((x.length * SR) / rate), out = new Float32Array(n), cut = Math.min(1, SR / rate) * 0.95, half = 12 / cut;
  for (let i = 0; i < n; i++) {
    const c = (i * rate) / SR, a = Math.max(0, Math.ceil(c - half)), b = Math.min(x.length - 1, Math.floor(c + half));
    let s = 0;
    for (let k = a; k <= b; k++) {
      const d = k - c, p = Math.PI * d * cut;
      s += x[k] * (p ? Math.sin(p) / p : 1) * (0.5 + 0.5 * Math.cos((Math.PI * d) / half));
    }
    out[i] = s * cut;
  }
  return out;
}

// ───────────── 絵文字と題名 ─────────────
/** 発言に合う絵文字を選ぶ。一度使った言葉は消していく（「花火」で「花」の絵文字まで付けない） */
export function pickEmoji(text) {
  let t = nfkc(text), found = [];
  for (const [words, e] of EMOJI) {
    const hits = words.filter((w) => t.includes(w));
    if (hits.length && !found.includes(e)) found.push(e);
    for (const w of hits) t = t.replaceAll(w, "　");
  }
  for (const [re, e] of EMOJI_EN) { const cut = t.replace(re, "　"); if (cut !== t) { if (!found.includes(e)) found.push(e); t = cut; } }
  if (FIGHT.some((w) => text.includes(w)) || FIGHT_EN.test(text)) found = found.filter((e) => !"😄💖🥰👍🎶💕✨".includes(e));      // 怒っているかもしれない発言に、楽しそうな絵文字を付けない
  return found.slice(0, 3).join("");
}

/** 日本語の文か */
export const isJa = (s) => /[ぁ-んァ-ヶ一-鿿]/.test(s);
/** 英語の文から、内容を表す言葉を取り出す（「movies」と「movie」は同じ言葉とみる） */
const wordsEn = (s) => (nfkc(s).toLowerCase().replaceAll("’", "'").match(/(?<![\p{L}\p{N}])[a-z][a-z']{2,}(?![\p{L}\p{N}])/gu) ?? []).filter((w) => !DULL_EN.has(w) && w.length > 3 || /^(cat|dog|sea|tea|bus|zoo)$/.test(w)).map((w) => w.replace(/'s$/, "")).map((w) => w.replace(/(?<=[a-z]{3})(?<!s)s$/, ""));

/** 会話によく出る、内容を表す言葉を count 個まで選び、出てきた順に返す */
export function topicWords(messages, count = 2) {
  const score = new Map(), names = new Set(messages.map((m) => m.name)), texts = messages.map((m) => nfkc(m.text));
  texts.forEach((text, i) => {
    const words = uniq([...(text.match(/[ァ-ヶー]{2,}|[一-鿿々]{2,}/g) ?? []), ...["海", "桜", "猫", "犬", "花", "雪", "星", "靴", "歌", "本屋"].filter((w) => text.includes(w)), ...(isJa(text) ? [] : wordsEn(text))]);
    for (const w of words) {
      if (/^[何誰]/.test(w) || DULL.has(w) || names.has(w) || words.some((o) => w !== o && o.includes(w))) continue;
      score.set(w, (score.get(w) ?? 0) + (pickEmoji(w) ? 1.6 : 1) * (1 + 0.5 / (i + 1)));
    }
  });
  const where = (w) => Math.max(0, texts.findIndex((t) => t.toLowerCase().includes(w.toLowerCase())));
  return [...score].sort((a, b) => b[1] - a[1]).slice(0, count).map(([w]) => w).sort((a, b) => where(a) - where(b));
}
export const defaultTitle = () => T`ポチたま会話`;
export const makeTitle = (messages) => { const w = topicWords(messages); return !w.length ? defaultTitle() : isJa(w.join("")) || !english() ? `${w.join("と")}の話` : w.join(" & ").replace(/^./, (c) => c.toUpperCase()); };

/** 2つの文に共通する、内容を表す言葉（「プリン」「温泉」など） */
export function commonWords(a, b) {
  a = nfkc(a); b = nfkc(b);
  const words = uniq([...(a.match(/[ァ-ヶー]{2,}|[一-鿿々]{2,}/g) ?? []), ...EMOJI.slice(...THINGS).flatMap(([ws]) => ws.filter((w) => a.includes(w)))]);
  const other = new Set(wordsEn(b));
  return [...words.filter((w) => b.includes(w) && !DULL.has(w) && !/^[何誰]/.test(w)), ...uniq(wordsEn(a)).filter((w) => other.has(w))];
}

// ───────────── SNS の人の一言 ─────────────
const kindsOf = (s) => KINDS.filter(([, , re]) => re.test(s));
/** 投稿を、会話の中でひと息に言える文に分ける。言葉は足さず、変えない */
export function phrases(text) {
  if (/^\s*[@＠]/.test(text)) return [];             // だれかへの返事は、ここでは通じない
  const out = [];
  for (const raw of spoken(text, 600).split(/(?<=[。！？!?…])(?![。！？!?…」』）)笑wｗ])|(?<=[\p{L}\p{N}]{2}\.)\s+/u)) {
    const s = raw.trim().replace(/^[、。,.・\s]+/, "").replace(/。$/, "");
    if (!s) continue;
    const last = out.at(-1);
    if (last && s.length < 7 && last.length + s.length <= 44) out[out.length - 1] = `${last}${/[。！？!?…]$/.test(last) ? "" : isJa(last) ? "。" : ". "}${s}`; else out.push(s);      // 「最高！」だけでは伝わらないので、前の文につなぐ
  }
  return out.filter((s) => (isJa(s) ? s.length >= 4 && s.length <= 60 && (s.match(/[ぁ-んァ-ヶ]/g)?.length ?? 0) >= 2 : s.length >= 6 && s.length <= 130 && (s.match(/[a-z]{2,}/gi)?.length ?? 0) >= 2)
    && !ADS.test(s) && !AVOID_EN.test(s) && !GRAVE.some((w) => s.includes(w)));
}
/** いまの話（古い順）と、その一言が、どのくらい合うか。2以上なら、同じ話をしている */
export function closeness(lines, phrase) {
  const mine = kindsOf(phrase);
  return lines.slice(-4).reduce((sum, t, i, a) => {
    const theirs = kindsOf(t), same = theirs.some(([k]) => mine.some(([o]) => o === k)) ? 2 : theirs.some(([, g]) => mine.some(([, o]) => o === g)) ? 1 : 0;
    return sum + (same + Math.min(2, commonWords(t, phrase).length) * 2.5) * 0.5 ** (a.length - 1 - i);
  }, 0);
}
/** 会話の中で自然に聞こえる一言ほど高い。何の話か分かる文を先にする */
export const ease = (s) => (FEEL.test(s) ? 0.7 : 0) + (kindsOf(s).length ? 0.5 : 0) + (s.length <= (isJa(s) ? 24 : 60) ? 0.4 : s.length > (isJa(s) ? 42 : 95) ? -0.6 : 0) - (/[？?]$/.test(s) ? 0.2 : 0);

// ───────────── フリーモードの話し手 ─────────────
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
/** 登録していない人の声を、会話の中で「Aさん」「Bさん」と呼び分ける */
export class Guests {
  /** list: [{ id, sum: 声の特徴の合計, n: 聞いた長さ（秒） }] */
  constructor(list = []) { this.list = list; }
  vec(id) { const g = this.list.find((v) => v.id === id); if (!g) return null; const n = Math.sqrt(dot(g.sum, g.sum)) || 1; return g.sum.map((v) => v / n); }
  vecs() { return Object.fromEntries(this.list.map((g) => [`#${g.id}`, this.vec(g.id)])); }
  add(vec, sec) {
    let i = 0;
    while (this.list.some((g) => g.id === Guests.letter(i)) || this.used?.has(Guests.letter(i))) i++;
    this.list.push({ id: Guests.letter(i), sum: vec.map((v) => v * sec), n: sec });
    return Guests.letter(i);
  }
  static letter(i) { return i < 26 ? String.fromCharCode(65 + i) : `A${i - 25}`; }
  /** 分けた結果に、呼び名を付ける。登録した人なら、その名前（@ 付き）を返す */
  place(parts) {
    const fresh = new Map();
    return parts.map((q) => {
      const sec = (q.b - q.a) / SR;
      let id = q.name.startsWith("#") ? q.name.slice(1) : "";
      if (q.name && !id) return `@${q.name}`;
      if (!id && fresh.has(q.fresh)) id = fresh.get(q.fresh);
      if (!id && sec < 1.2 && q.near) { if (!q.near.startsWith("#")) return `@${q.near}`; id = q.near.slice(1); }      // とても短い声では、新しい人を増やさない
      if (!id) { id = this.add(q.vec, sec); fresh.set(q.fresh, id); return id; }
      const g = this.list.find((v) => v.id === id);
      if (g && sec >= 0.8 && q.sim > 0.3) { g.sum = g.sum.map((v, i) => v + q.vec[i] * sec); g.n += sec; }
      return id;
    });
  }
  /** 聞くうちに同じ人だと分かった声をまとめる。{ まとめられた呼び名: まとめ先 } を返す */
  merge(limit = 0.55) {
    const to = {};
    for (let again = true; again;) {
      again = false;
      for (let i = 0; i < this.list.length && !again; i++) for (let j = i + 1; j < this.list.length; j++) {
        const [a, b] = [this.list[i], this.list[j]];
        if (dot(this.vec(a.id), this.vec(b.id)) < (Math.min(a.n, b.n) < 3 ? limit - 0.13 : limit)) continue;
        a.sum = a.sum.map((v, k) => v + b.sum[k]); a.n += b.n; this.list.splice(j, 1); to[b.id] = a.id;
        for (const k in to) if (to[k] === b.id) to[k] = a.id;
        again = true; break;
      }
    }
    return to;
  }
}

// ───────────── 名前を呼ばれたか ─────────────
/** 「たま、おいで」で気づき、「たまに」「たまご」「あたま」では気づかないように、前後の字も見る */
export function isCalled(name, text) {
  const hira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96)), n = nfkc(callName(name)), t = nfkc(text);
  if (/^[\w .'-]+$/.test(n)) return new RegExp(`(?<![A-Za-z])${n.replace(/[.\\-]/g, "\\$&")}(?![A-Za-z])`, "i").test(t);
  if (!/^[ぁ-んァ-ヶー]+$/.test(n)) return t.includes(n);
  const esc = hira(n), kata = esc.replace(/[ぁ-ん]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96));
  if (new RegExp(`(?<![ァ-ヶー])${kata}(?![ァ-ヶ])`).test(t)) return true;
  if (/[ァ-ヶ]/.test(n) && n !== kata && t.includes(n)) return true;      // 「ワンちゃん」のように、かなが混ざった名前
  return new RegExp(`(?<![ぁ-んァ-ヶー一-鿿])${esc}(?=ちゃん|くん|さん|おいで|[、。,.!！?？ー〜~\\s]|はどう|も(?!し)|って|$)`).test(t);
}

// ───────────── 返事 ─────────────
const REPLIES = new Set("はい はーい はいはい うん うんうん ん んん ふん ううん いいえ いえ いえいえ いや いやいや ええ えー そう そうそう そうか そっか 違う ちがう 違います ちがいます なるほど もちろん 了解 わかった 分かった わかりました 分かりました おーけー おっけー ok okay いい いいね いいよ だめ ほんと ほんとう 本当 本当に へえ へー ふーん まあね まあ たしかに 確かに その通り yes yeah yep yup no nope nah sure right ok okay alright exactly totally absolutely definitely agreed uh-huh mm-hmm mhm hmm really".split(" "));
/** 「はい」「ううん」「そうだね」のような返事か（「はい、そうです。」のように、返事で始まる文も含む） */
export function isReply(text) {
  const t = nfkc(text).trim().toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
  if (/^(はい|いいえ|うん|ううん|いや)(、|。|,|\.|！|!)?(そう|です|わか|分か|大丈夫|ちが|違|いい|お願い|行)/.test(t)) return true;
  if (/^(i see|of course|no way|sounds good|got it|me too|that's right|not really|oh (yes|yeah|no|really|wow|okay|ok|i see))(?![a-z])/.test(t)) return true;
  const first = t.split(/[、。,.!！?？\s…]/)[0], short = first.replace(/(なん)?(です|だ)?(よね|よな|よ|ね|な|なあ|か|っす)?$/, "");
  return REPLIES.has(first) || (short !== first && REPLIES.has(short));
}

const QUESTION = new RegExp(["[?？]", "(?:(?:です|ます|した|せん|しょう|よう|ろう|の|[たるいうくぐすつぬぶむ])か|かな|かしら|っけ|でしょう?|だろう?|よね|の|かい)$", "何(?!か|も|度|回|でも|とも|より|しろ)", "(?:なに|どこ|いつ|だれ|誰|どれ|どっち|どちら)(?!か|も|で)", "どんな", "なぜ", "なんで(?!も)", "どうして", "どう(?!も|ぞ|せ|か|に|や|し|ろ)", "いくつ", "いくら(?!で)",
  "^(?:so |and |but |hey |oh |well )?(?:what|where|when|who|why|how|which|whose)\\b", "^(?:so |and |but |hey |oh |well )?(?:do|does|did|are|is|am|was|were|can|could|would|will|have|has|should|shall|may) (?:i|you|we|they|he|she|it|this|that|there|the|my|your|anyone|anybody)\\b"].join("|"), "iu");
/** 「ご飯食べた？」のような、たずねる言葉か */
export const isQuestion = (text) => nfkc(text).split(/(?<=[。.！!？?])/).some((s) => QUESTION.test(s.replace(/[。.！!、,\s]+$/, "").trim()));
/** 「お腹すいた」「おはよう」のような、動物が声をかけたくなる言葉か */
export const isChat = (text) => CHATTY.test(nfkc(text)) || kindsOf(nfkc(text)).some(([k]) => ["food", "sweets", "pets", "sleep"].includes(k));

// ───────────── 直したところの表示 ─────────────
/** 2つの文の、同じところと違うところを並べる */
function diff(a, b) {
  a = [...a]; b = [...b];
  const L = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops = [];
  let i = 0, j = 0, same = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { i++; j++; same++; continue; }
    const i0 = i, j0 = j;
    while ((i < a.length || j < b.length) && !(i < a.length && j < b.length && a[i] === b[j])) if (j >= b.length || (i < a.length && L[i + 1][j] >= L[i][j + 1])) i++; else j++;
    ops.push([i0, i, j0, j]);
  }
  return { ops, a, b, ratio: a.length + b.length ? (2 * same) / (a.length + b.length) : 1 };
}
/** AI の直しが、間違い直しの範囲に収まっているか（丸ごとの書き換えは採らない） */
export const isSmallFix = (old, now) => !!now && diff(old, now).ratio >= 0.5 && Math.abs(now.length - old.length) <= Math.max(4, old.length * 0.3);
/** どこを直したかを「空服 → 空腹」の形で示す */
export function showFix(old, now) {
  const { ops, a, b } = diff(old, now), parts = [], word = /[一-鿿ァ-ヶー]/;
  for (let [i, j, k, l] of ops) {
    if (!(a.slice(i, j).join("") + b.slice(k, l).join("")).replace(/[。、？！?! ]/g, "")) continue;
    while (i > 0 && k > 0 && word.test(a[i - 1]) && a[i - 1] === b[k - 1]) { i--; k--; }      // 熟語の頭から見せる
    while (j < a.length && l < b.length && word.test(a[j]) && a[j] === b[l]) { j++; l++; }
    parts.push(`${a.slice(i, j).join("") || T`（なし）`} → ${b.slice(k, l).join("") || T`（なし）`}`);
  }
  return uniq(parts).join(T`、`) || T`句読点を整えました`;
}

// ───────────── X の文章の読み取り ─────────────
const X_DATE = /^(\d+\s?(秒|分|時間|日)(前)?|(\d{4}年)?\d{1,2}月\d{1,2}日|\d+\s?[smhd]|(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? \d{1,2}(, \d{4})?)$/;
const X_COUNT = /^[\d,.]+\s?(万|億|千|K|M|B)?$/;
const X_NOISE = /^(固定(済み)?|固定されたポスト|Pinned|さらに表示|もっと見る|Show more|ALT|GIF|動画|画像|引用|Quote|広告|Ad|認証済みアカウント|Verified account|\d+:\d\d(:\d\d)?|.*(さんが)?リポスト(しました)?|.* reposted|ポストを翻訳|投稿を翻訳|Translate post|Show translation|返信先.*|Replying to.*|·|・)$/;
const X_END = /^(おすすめユーザー|いまどうしてる？?|関連性の高いアカウント|トレンド|利用規約|Who to follow|You might like|What’s happening|What's happening|Terms of Service|Relevant people)$/;
const HANDLE = /^@\w{1,15}$/;

/** X のプロフィール画面を全部選んでコピーした文字から、名前と投稿を読み取る */
export function readXText(text, today = new Date()) {
  const lines = text.replaceAll("\u00a0", " ").split(/\r?\n/).map((s) => s.trim().replaceAll("\u200b", "")).filter(Boolean).flatMap((s) => {
    const m = s.match(/^(@\w{1,15})\s*[·・]\s*(.+)$/);      // 「@名前 · 21時間」が1行のこともあるので、分けてそろえる
    return m && X_DATE.test(m[2]) ? [m[1], "·", m[2]] : [s];
  });
  const heads = [], alone = [];
  for (let i = 1; i < lines.length; i++) if (HANDLE.test(lines[i])) (i < lines.length - 2 && "·・".includes(lines[i + 1]) && X_DATE.test(lines[i + 2]) ? heads : alone).push(i);
  const nameBefore = (i) => { while (i > 0 && X_NOISE.test(lines[i - 1])) i--; return [i - 1, i > 0 ? lines[i - 1] : ""]; };
  if (!heads.length) return alone.length && /フォロワー|Followers/.test(text) ? { user: lines[alone[0]].slice(1), name: nameBefore(alone[0])[1], posts: [] } : null;

  const users = heads.map((i) => lines[i]), times = (u) => users.filter((v) => v === u).length;      // 画面の持ち主は、いちばん多く投稿している人
  const owner = alone.filter((i) => i < heads[0]).map((i) => lines[i]).find((u) => users.includes(u)) ?? uniq(users).reduce((a, b) => (times(b) > times(a) ? b : a));
  const posts = [];
  heads.forEach((i, n) => {
    if (lines[i] !== owner) return;                 // ほかの人の投稿（リポストなど）は使わない
    let body = lines.slice(i + 3, n + 1 < heads.length ? nameBefore(heads[n + 1])[0] : lines.length);
    const k = body.findIndex((s, j) => X_END.test(s) || (X_COUNT.test(s) && body.slice(j, j + 4).every((r) => X_COUNT.test(r) || X_NOISE.test(r) || X_END.test(r))));
    if (k >= 0) body = body.slice(0, k);            // 返信やいいねの数、欄外の見出しが始まったら、そこで本文は終わり
    while (body.length && X_NOISE.test(body[body.length - 1])) body.pop();
    let said = "", after = false;
    for (const s of body) {                         // @名前 や #タグ は1行だけ離れてコピーされるので、前後につなぐ
      const tag = /^[@#＃][\p{L}\p{N}_ー]+$/u.test(s);
      said += (!said || (after && "’'、。,.!?！？）)".includes(s[0])) ? "" : tag || after ? " " : "\n") + s;
      after = tag;
    }
    if (said.trim()) posts.push({ text: said.trim(), date: xDate(lines[i + 2], today) });
  });
  return { user: owner.slice(1), name: nameBefore(heads[users.indexOf(owner)])[1], posts };
}

function xDate(s, today) {
  let m = s.match(/^(\d+)\s?(秒|分|時間|日|s|m|h|d)/);
  if (m && !s.includes("月") && !/^[A-Z]/.test(s)) {
    const t = new Date(today - m[1] * { 秒: 1e3, s: 1e3, 分: 6e4, m: 6e4, 時間: 36e5, h: 36e5, 日: 864e5, d: 864e5 }[m[2]]);
    return `${t.getFullYear()}年${t.getMonth() + 1}月${t.getDate()}日`;
  }
  m = s.match(/^([A-Z][a-z]{2})[a-z]*\.? (\d{1,2})(?:, (\d{4}))?$/);
  if (m) return `${m[3] ?? today.getFullYear()}年${"Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ").indexOf(m[1]) + 1}月${m[2]}日`;
  return s.includes("年") ? s : `${today.getFullYear()}年${s}`;
}

/** 手で入れた文章を、空の行か改行ごとに1つの投稿とみなす */
export const plainPosts = (text) => (/\n\s*\n/.test(text.trim()) ? text.trim().split(/\n\s*\n/) : text.trim().split("\n")).map((t) => ({ text: t.trim(), date: "" })).filter((p) => p.text.length >= 4);

/** 投稿から、声に出さないもの（リンク・絵文字・記号）を除いた文 */
export function spoken(text, max = 120) {
  let t = text.replace(/https?:\/\/\S+|\b[\w.-]+\.(com|jp|net|org|gov|be|me|io|ly)\/\S*|pic\.\S+/g, "").replace(/(\s*[#＃][\p{L}\p{N}_]+)+\s*$/u, "")
    .replace(/[@#＃]([\p{L}\p{N}_]+)/gu, (_, w) => w.replaceAll("_", " ")).replace(/[\p{So}\p{Sk}\p{Extended_Pictographic}\u{1F000}-\u{1FFFF}]/gu, (c) => (/[\d#*]/.test(c) ? c : " "));
  t = t.replace(/[\s\u200d\ufe0f]*\n[\s\u200d\ufe0f]*/g, "。").replace(/([。、！？!?…])。+/g, "$1").replace(/[\s\u200d\ufe0f]+/g, " ").replace(/^[ 。]+|[ 。]+$/g, "");
  if (t.length > max) {                             // 長い投稿は、切りのよいところまで
    const cut = Math.max(...[..."。！？!?"].map((c) => t.lastIndexOf(c, max - 1)));
    t = cut > 30 ? t.slice(0, cut + 1) : t.slice(0, max - 2) + "…";
  }
  return t;
}
/** 声に出すときの呼び名。「はなこ@喫茶店めぐり」なら「はなこ」 */
export const callName = (name) => name.split(/[@＠|｜/／(（[【:：☆★]/)[0].replace(/[\p{So}\p{Sk}\p{Extended_Pictographic}\ufe0f\u200d]/gu, (c) => (/[\d#*]/.test(c) ? c : "")).trim() || name;
/** 話した投稿を覚えておくための番号 */
export function postMark(p) { let h = 2166136261; for (const c of p.text) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; }

/** X の「データのアーカイブ」（自分のデータを無料で受け取れる公式の機能）から、自分の内容を読む */
export async function readXArchive(file) {
  const tail = new DataView(await file.slice(Math.max(0, file.size - 66000)).arrayBuffer());
  let e = tail.byteLength - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error(T`zip ファイルではありません`);
  const at = tail.getUint32(e + 16, true), dir = new DataView(await file.slice(at, at + tail.getUint32(e + 12, true)).arrayBuffer()), files = new Map();
  for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50;) {
    const n = dir.getUint16(p + 28, true), name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, n));
    files.set(name, { how: dir.getUint16(p + 10, true), size: dir.getUint32(p + 20, true), at: dir.getUint32(p + 42, true) });
    p += 46 + n + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
  }
  const open = async (name) => {
    const f = files.get(name);
    if (!f) throw new Error(T`${name} がありません`);
    const h = new DataView(await file.slice(f.at, f.at + 30).arrayBuffer()), s = f.at + 30 + h.getUint16(26, true) + h.getUint16(28, true), raw = file.slice(s, s + f.size);
    return f.how ? new Response(raw.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob() : raw;
  };
  const part = async (name) => { const s = await (await open(`data/${name}.js`)).text(); return JSON.parse(s.slice(s.indexOf("=") + 1)); };
  const plain = (s) => s.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&").trim();
  const me = (await part("account"))[0].account;
  const posts = (await part("tweets")).map((t) => t.tweet).filter((t) => !t.full_text.startsWith("RT @") && !t.in_reply_to_status_id_str)
    .map((t) => ({ t: new Date(t.created_at), text: plain(t.full_text) })).sort((a, b) => b.t - a.t).slice(0, 300)
    .map(({ t, text }) => ({ text, date: `${t.getFullYear()}年${t.getMonth() + 1}月${t.getDate()}日` }));
  let image = null;
  try {
    const url = (await part("profile"))[0].profile.avatarMediaUrl.split("/").pop();
    image = await open([...files.keys()].find((n) => n.startsWith("data/profile_media/") && n.includes(url)));
  } catch { /* 写真が入っていないこともある */ }
  return { user: me.username, name: me.accountDisplayName, posts, image };
}

// ───────────── ラップの歌詞 ─────────────
/** 会話に出てきた言葉と名前を、1小節で言える文（15音くらい）に当てはめ、語尾で韻を踏む。lines は [フレーズ, 発言の番号] */
export function rapWords(said) {
  const texts = said.map((m) => m.text), all = texts.join("");
  if (GRAVE.some((w) => all.includes(w))) return { mood: "grave", lines: [] };
  const words = topicWords(said, 6), where = (w) => Math.max(0, texts.findIndex((t) => t.includes(w))), last = said.length - 1;
  const first = words[0] ?? "会話", second = words.slice(1).find((w) => where(w) !== where(first)) ?? "";      // 別の発言から選ぶ
  const hot = texts.flatMap((t, i) => (FIGHT.some((w) => t.includes(w)) ? [i] : []));
  if (hot.length >= 2) {
    const reply = hot.find((i) => said[i].name !== said[hot[0]].name) ?? hot[hot.length - 1];
    const peace = texts.slice(-3).some((t) => ["ごめん", "ありがと", "許す", "ゆるす", "仲直り"].some((w) => t.includes(w)));
    return { mood: "fight", lines: [[words[0] ? `きっかけは${first} いきなりもめだした` : "なにかのはずみで いきなりもめだした", where(first)], [`まずは${said[hot[0]].name}が 強気に攻めだした`, hot[0]], [`負けずに${said[reply].name}も 言い返しだした`, reply], [peace ? "最後はなかよく みんなで笑いだした" : "あわててラップが 止めに走りだした", last]] };
  }
  let star = said.findIndex((m) => m.liked);
  if (star < 0) star = said.reduce((a, m, i) => { const v = (k) => [...pickEmoji(said[k].text)].length * 1000 + said[k].text.length; return v(i) > v(a) ? i : a; }, 0);
  const people = new Set(said.map((m) => m.name)).size;
  return { mood: "fun", lines: [[!words[0] ? "この日の話は ゆっくり始まった" : first.length > 7 ? `話は${first}から始まった` : `この日の話は ${first}から始まった`, where(first)], [second ? `気づけば話が ${second}へ広がった` : `気づけば${people === 2 ? "ふたり" : "みんな"}で すっかり盛り上がった`, second ? where(second) : said.length >> 1], [`そこで${said[star].name}が ひとこと語った`, star], ["いつもの時間が 思い出に変わった", last]] };
}
