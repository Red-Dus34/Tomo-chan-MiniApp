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

import { json, verifyInitData, unwrap } from "../../src/auth.js";

const ACTIONS = new Set([
  "bootstrap", "harem", "shop", "card", "buy", "summon", "history",
  "market", "market_create", "market_cancel", "market_buy",
  "mines_state", "mines_start", "mines_reveal", "profile",
  "admin_overview", "admin_cfg", "admin_price", "admin_img", "admin_add", "admin_unlist",
]);

// actions that move money or cards: limited more strictly per user
const HEAVY = new Set(["buy", "summon", "market_create", "market_cancel", "market_buy", "mines_reveal", "mines_start"]);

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
