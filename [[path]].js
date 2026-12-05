// Tomo-chan Mini App backend — Cloudflare Pages Function (catch-all for /api/*)
//
// Responsibilities
//   1. Verify Telegram's signed initData with the bot token (server side only).
//   2. Forward the verified user id + action to the bot's /miniapi webhook
//      (Telebot Creator), where ALL money / card / listing rules are enforced.
//   3. Proxy Telegram-hosted card pictures (file ids) so the bot token never
//      reaches the browser.
//
// Secrets (Cloudflare Pages -> Settings -> Variables and Secrets):
//   BOT_TOKEN        token of @TomoChanWaifuBot            (secret)
//   TBC_WEBHOOK_URL  URL printed by  /miniapp secret ...   (secret)
//   MINIAPP_SECRET   same text you gave to /miniapp secret (secret)
//   INIT_DATA_TTL    optional, seconds initData stays valid (default 86400)

const ACTIONS = new Set([
  "bootstrap", "harem", "shop", "card", "buy", "summon", "history",
  "market", "market_create", "market_cancel", "market_buy",
  "mines_state", "mines_start", "mines_reveal", "profile",
  "admin_overview", "admin_cfg", "admin_price", "admin_img", "admin_add", "admin_unlist",
]);

// actions that move money or cards: limited more strictly per user
const HEAVY = new Set(["buy", "summon", "market_create", "market_cancel", "market_buy", "mines_reveal", "mines_start"]);

const enc = new TextEncoder();

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}

async function hmac(keyBytes, dataBytes) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, dataBytes));
}

function toHex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
export async function verifyInitData(initData, botToken, ttlSeconds = 86400, now = Date.now()) {
  if (!initData || !botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const pairs = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort();
  const dataCheckString = pairs.join("\n");
  const secretKey = await hmac(enc.encode("WebAppData"), enc.encode(botToken));
  const calc = toHex(await hmac(secretKey, enc.encode(dataCheckString)));
  if (!safeEqual(calc, hash)) return null;
  const authDate = Number(params.get("auth_date") || 0);
  if (!authDate || now / 1000 - authDate > ttlSeconds) return null;
  try {
    const user = JSON.parse(params.get("user") || "null");
    if (!user || !user.id) return null;
    return user;
  } catch {
    return null;
  }
}

// very small per-isolate rate limiter (best effort; the bot enforces the real rules)
const buckets = new Map();
function limited(uid, heavy) {
  const now = Date.now();
  const key = uid + (heavy ? ":h" : ":l");
  const max = heavy ? 30 : 120;
  const b = buckets.get(key) || { t: now, n: 0 };
  if (now - b.t > 60000) { b.t = now; b.n = 0; }
  b.n++;
  buckets.set(key, b);
  if (buckets.size > 5000) buckets.clear();
  return b.n > max;
}

async function callBot(env, payload) {
  const res = await fetch(env.TBC_WEBHOOK_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...payload, k: env.MINIAPP_SECRET }),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
  return { status: res.status, data, text };
}

// Telebot Creator may hand back the result bare or wrapped; accept both.
export function unwrap(data) {
  if (!data || typeof data !== "object") return null;
  if (typeof data.ok === "boolean") return data;
  for (const k of ["result", "data", "webhook_result", "response"]) {
    if (data[k] && typeof data[k] === "object" && typeof data[k].ok === "boolean") return data[k];
  }
  return null;
}

async function handleImage(request, env, ctx, fileId) {
  if (!env.BOT_TOKEN) return new Response("not configured", { status: 500 });
  if (!/^[A-Za-z0-9_\-]{20,300}$/.test(fileId)) return new Response("bad id", { status: 400 });
  const cache = caches.default;
  const cacheKey = new Request(new URL(`/api/img/${fileId}`, request.url).toString());
  const hit = await cache.match(cacheKey);
  if (hit) return hit;
  const info = await (await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/getFile?file_id=${encodeURIComponent(fileId)}`)).json();
  if (!info.ok || !info.result || !info.result.file_path) return new Response("not found", { status: 404 });
  const file = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${info.result.file_path}`);
  if (!file.ok) return new Response("not found", { status: 404 });
  const ext = info.result.file_path.split(".").pop().toLowerCase();
  const type = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "gif" ? "image/gif" : "image/jpeg";
  const out = new Response(file.body, {
    headers: { "content-type": type, "cache-control": "public, max-age=604800, immutable" },
  });
  ctx.waitUntil(cache.put(cacheKey, out.clone()));
  return out;
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const parts = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
  const route = parts[0] || "";

  if (route === "health") {
    return json({
      ok: true,
      configured: Boolean(env.BOT_TOKEN && env.TBC_WEBHOOK_URL && env.MINIAPP_SECRET),
      missing: ["BOT_TOKEN", "TBC_WEBHOOK_URL", "MINIAPP_SECRET"].filter((k) => !env[k]),
    });
  }

  if (route === "img" && parts[1] && request.method === "GET") {
    return handleImage(request, env, context, parts.slice(1).join("/"));
  }

  if (request.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  if (!env.BOT_TOKEN || !env.TBC_WEBHOOK_URL || !env.MINIAPP_SECRET) {
    return json({ ok: false, error: "Server is not configured yet.", code: "not_configured" }, 503);
  }
  if (!ACTIONS.has(route)) return json({ ok: false, error: "Unknown action" }, 404);

  const initData = request.headers.get("x-telegram-init-data") || "";
  const ttl = Number(env.INIT_DATA_TTL || 86400);
  const user = await verifyInitData(initData, env.BOT_TOKEN, ttl);
  if (!user) return json({ ok: false, error: "Open this app from inside Telegram.", code: "unauthorized" }, 401);

  if (limited(user.id, HEAVY.has(route))) return json({ ok: false, error: "Slow down a little.", code: "rate_limited" }, 429);

  let body = {};
  try { body = await request.json(); } catch { body = {}; }
  if (!body || typeof body !== "object") body = {};

  // the client can never choose the user id, the secret or the action
  const payload = {
    ...body,
    a: route,
    uid: user.id,
    name: [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username || "",
    username: user.username || "",
  };
  delete payload.k;

  let reply;
  try {
    reply = await callBot(env, payload);
  } catch (e) {
    return json({ ok: false, error: "The bot could not be reached. Try again.", code: "upstream" }, 502);
  }
  const data = unwrap(reply.data);
  if (!data) return json({ ok: false, error: "Unexpected answer from the bot.", code: "upstream" }, 502);
  const status = data.ok ? 200 : data.code === "forbidden" ? 403 : 400;
  return json(data, status);
}
