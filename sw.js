// ポチたま会話 — オフラインでも開けるようにし、決めた所（SNS の公式の API）のほかとは通信できないようにする
const NAME = "oshaberi-app-2";
const SAFE = {
  "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp", "Cross-Origin-Resource-Policy": "same-origin",
  "Content-Security-Policy": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' blob: data: https://public.api.bsky.app https://plc.directory https://*.host.bsky.network https://mastodon.social https://files.mastodon.social https://misskey.io https://*.misskeyusercontent.com https://*.misskeyusercontent.jp; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'",
};
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("oshaberi-app-") && k !== NAME) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;
  if (url.pathname.endsWith(".bin")) return;        // 大きな部品は、受け取った側が自分で残す
  e.respondWith((async () => {
    const store = await caches.open(NAME), key = url.origin + url.pathname, fixed = /\/(ort|jtalk)\//.test(url.pathname);
    const kept = await store.match(key);
    if (fixed && kept) return safe(kept);
    try {
      const res = await fetch(url.href, { cache: "no-cache", credentials: "same-origin" });      // いつも新しいものがないか確かめる
      if (res.ok) await store.put(key, res.clone()).catch(() => {});
      return safe(res);
    } catch (err) {
      if (kept) return safe(kept);
      throw err;
    }
  })());
});
function safe(res) {
  if (!res.ok) return res;
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(SAFE)) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
