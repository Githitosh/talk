// ポチたま会話 — SNS の公開の投稿を、それぞれの公式の API で読む（鍵もログインも使わない）
// つながる先は、ここに書いた所だけ。index.html と sw.js の connect-src も、同じ内容にそろえる
// X は、投稿を自動で読む公式の API が有料なので、ここには入れない（貼り付けか、自分のデータから入れる）
import { T } from "./i18n.js?v=10";

/** 名前、書き方の例、サーバー、投稿を開くページ */
export const SERVICES = {
  x: { name: "X", example: "@name", page: (u) => `https://x.com/${encodeURIComponent(u)}` },
  bluesky: { name: "Bluesky", example: "@name.bsky.social", page: (u) => `https://bsky.app/profile/${encodeURIComponent(u)}` },
  mastodon: { name: "Mastodon", example: "@name@mastodon.social", host: "mastodon.social", page: (u) => `https://mastodon.social/@${encodeURIComponent(u.split("@")[0])}` },
  misskey: { name: "Misskey", example: "@name@misskey.io", host: "misskey.io", page: (u) => `https://misskey.io/@${encodeURIComponent(u.split("@")[0])}` },
};
export const goodUser = (service, user) => ({ x: /^\w{1,15}$/, bluesky: /^(?=.{4,253}$)[a-z\d-]+(\.[a-z\d-]+)+$/i, mastodon: /^[\w.-]{1,64}@mastodon\.social$/i, misskey: /^[\w-]{1,64}@misskey\.io$/i }[service] ?? /(?!)/).test(user);

/** 書かれたアカウント名やプロフィールのリンクから、どのサービスのだれかを読み取る */
export function readAccount(text, service = "x") {
  const s = text.trim().replace(/[?#].*$/, "").replace(/\/+$/, ""), out = (k, user) => { if (!goodUser(k, user)) throw new Error(T`アカウント名を確かめてください。例: ${SERVICES[k].example}`); return { service: k, user }; };
  if (!s) throw new Error(T`アカウント名を入れてください。例: ${SERVICES[service].example}`);
  let m;
  if ((m = s.match(/^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/@?(\w+)/i))) return out("x", m[1]);
  if ((m = s.match(/^(?:https?:\/\/)?bsky\.app\/profile\/([^/]+)/i))) return out("bluesky", m[1].toLowerCase());
  if ((m = s.match(/^(?:https?:\/\/)?([\w.-]+\.\w+)\/@([\w.-]+)(?:@([\w.-]+))?/i))) return byHost(m[2], m[3] ?? m[1], out);
  if ((m = s.match(/^@?([\w.-]+)@([\w.-]+\.\w+)$/))) return byHost(m[1], m[2], out);
  const id = s.replace(/^@/, "");
  if (service === "bluesky") return out("bluesky", (id.includes(".") ? id : `${id}.bsky.social`).toLowerCase());
  if (service !== "x") return out(service, `${id}@${SERVICES[service].host}`);
  return /\.[a-z]/i.test(id) ? out("bluesky", id.toLowerCase()) : out("x", id);
}
function byHost(user, host, out) {
  const k = ["mastodon", "misskey"].find((n) => SERVICES[n].host === host.toLowerCase());
  if (!k) throw new Error(T`${host} には、まだ対応していません。自動で読めるのは、Bluesky・mastodon.social・misskey.io です。`);
  return out(k, `${user}@${SERVICES[k].host}`);
}

async function ask(url, body) {
  let res;
  try { res = await fetch(url, { signal: AbortSignal.timeout(20000), credentials: "omit", referrerPolicy: "no-referrer", ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) }); }
  catch { throw new Error(T`つながりませんでした。通信を確かめて、もう一度お試しください。`); }
  if (res.ok) return res.json();
  const why = await res.json().catch(() => null), code = why?.error?.code ?? "";
  if (res.status === 429) throw new Error(T`いまは混み合っています。しばらくしてからお試しください。`);
  if (res.status === 401 || res.status === 403 || code === "SIGNIN_REQUIRED") throw new Error(T`この人の投稿は、ログインしないと読めない設定です。`);
  throw new Error(res.status === 400 || res.status === 404 ? T`そのアカウントが見つかりませんでした。` : T`読み込めませんでした（${res.status}）。しばらくしてからお試しください。`);
}
const ymd = (s) => { const d = new Date(s); return Number.isNaN(+d) ? "" : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`; };
/** 投稿の HTML を、ふつうの文にする（中の命令や画像は動かない） */
function plainOf(html) {
  const d = new DOMParser().parseFromString(html, "text/html");
  d.querySelectorAll("br").forEach((e) => e.replaceWith("\n"));
  d.querySelectorAll("p").forEach((e) => e.append("\n"));
  return d.body.textContent;
}
const noFaces = (s) => s.replace(/:(?=[\w+-]*[a-z])[\w+-]+(@[\w.-]+)?:/gi, "").trim();      // :neko: のような、サービスごとの絵文字
const noMarks = (s) => noFaces(s.replace(/\$\[[\w.,=-]+ ?/g, "").replace(/(?<=\S)\](?=\s|$)/g, "").replace(/<\/?(center|small|plain|b|i|s)>/g, "").replace(/\*\*|~~/g, ""));
const some = (posts) => posts.map((p) => ({ text: String(p.text ?? "").trim().slice(0, 1000), date: ymd(p.date) })).filter((p) => p.text);

const readers = {
  async bluesky(user) {
    const at = "https://public.api.bsky.app/xrpc/", who = await ask(`${at}app.bsky.actor.getProfile?actor=${encodeURIComponent(user)}`);
    // 「ログインしていない人に見せない」を選んでいる人の投稿は、読めても使わない
    if (who.labels?.some((l) => l.val === "!no-unauthenticated")) throw new Error(T`この人は、ログインしていない人に投稿を見せない設定にしています。`);
    const { feed = [] } = await ask(`${at}app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(who.did)}&limit=100&filter=posts_no_replies`);
    return { user: who.handle, name: who.displayName, icon: () => blueskyIcon(who), posts: feed.filter((f) => !f.reason && !f.reply && f.post?.author?.did === who.did && !f.post.labels?.length).map((f) => ({ text: f.post.record?.text, date: f.post.record?.createdAt })) };
  },
  async mastodon(user) {
    const at = "https://mastodon.social/api/v1/accounts/", who = await ask(`${at}lookup?acct=${encodeURIComponent(user.split("@")[0])}`), list = [];
    for (let i = 0; i < 2; i++) {
      const more = await ask(`${at}${encodeURIComponent(who.id)}/statuses?limit=40&exclude_replies=true&exclude_reblogs=true${list.length ? `&max_id=${encodeURIComponent(list.at(-1).id)}` : ""}`);
      list.push(...more);
      if (more.length < 20) break;
    }
    return { user, name: noFaces(who.display_name ?? ""), icon: who.avatar_static ?? who.avatar, posts: list.filter((s) => s.visibility === "public" && !s.sensitive && !s.spoiler_text && !s.reblog).map((s) => ({ text: noFaces(plainOf(s.content ?? "")), date: s.created_at })) };
  },
  async misskey(user) {
    const at = "https://misskey.io/api/users/", who = await ask(`${at}show`, { username: user.split("@")[0], host: null });
    const list = await ask(`${at}notes`, { userId: who.id, limit: 100, withReplies: false, withRenotes: false });
    return { user, name: noMarks(who.name ?? ""), icon: who.avatarUrl, posts: list.filter((n) => n.text && n.visibility === "public" && !n.cw && !n.isHidden && !n.renoteId && !n.replyId).map((n) => ({ text: noMarks(n.text), date: n.createdAt })) };
  },
};
/** 名前・アイコン・最近の投稿を読む。アイコンは取れなくても続ける */
export async function readSns(service, user, withIcon = true) {
  const r = await readers[service](user), image = withIcon && r.icon ? await (typeof r.icon === "string" ? readIcon(r.icon) : r.icon()).catch(() => null) : null;
  return { service, user: r.user, name: String(r.name || r.user.split(/[@.]/)[0]).trim().slice(0, 50), image, posts: some(r.posts) };
}
/** Bluesky の画像の配信元は、ほかのページからは読めないので、本人のデータが置いてある所（公式の名簿で分かる）から読む */
async function blueskyIcon(who) {
  const cid = who.avatar?.match(/\/(baf[a-z2-7]+)(?:@\w+)?$/)?.[1];
  if (!cid || !/^did:plc:[a-z2-7]+$/.test(who.did)) return null;
  const at = (await ask(`https://plc.directory/${who.did}`)).service?.find((v) => v.id.endsWith("#atproto_pds"))?.serviceEndpoint ?? "";
  return /^https:\/\/[\w.-]+\.host\.bsky\.network$/.test(at) ? readIcon(`${at}/xrpc/com.atproto.sync.getBlob?did=${who.did}&cid=${cid}`) : null;
}
/** アイコンを受け取り、小さな画像にして手元に残す */
async function readIcon(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000), credentials: "omit", referrerPolicy: "no-referrer" }), blob = await res.blob();
  if (!res.ok || blob.size > 8e6) return null;       // 種類は書かれていないことがあるので、開いてみて確かめる
  const im = await createImageBitmap(blob), c = document.createElement("canvas"), z = 192 / Math.min(im.width, im.height);
  c.width = c.height = 192;
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, 192, 192);
  g.drawImage(im, (192 - im.width * z) / 2, (192 - im.height * z) / 2, im.width * z, im.height * z);
  return c.toDataURL("image/jpeg", 0.88);
}
