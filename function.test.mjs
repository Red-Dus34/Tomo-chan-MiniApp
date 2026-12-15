import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import { verifyInitData, unwrap } from "../src/auth.js";
import { onRequest } from "../functions/api/[[path]].js";

const TOKEN = "123456:TEST-token";
function sign(user, extra = {}, token = TOKEN, authDate = Math.floor(Date.now() / 1000)) {
  const p = new URLSearchParams({ auth_date: String(authDate), query_id: "AAA", user: JSON.stringify(user), ...extra });
  const dcs = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const sk = crypto.createHmac("sha256", "WebAppData").update(token).digest();
  p.set("hash", crypto.createHmac("sha256", sk).update(dcs).digest("hex"));
  return p.toString();
}

test("verifyInitData accepts a valid signature", async () => {
  const u = await verifyInitData(sign({ id: 42, first_name: "A" }), TOKEN);
  assert.equal(u.id, 42);
});
test("verifyInitData rejects tampering, wrong token, expiry, missing hash", async () => {
  const good = sign({ id: 42 });
  assert.equal(await verifyInitData(good.replace("42", "43"), TOKEN), null);
  assert.equal(await verifyInitData(good, "999:other"), null);
  assert.equal(await verifyInitData(sign({ id: 1 }, {}, TOKEN, 1000), TOKEN), null);
  assert.equal(await verifyInitData("auth_date=1&user=%7B%7D", TOKEN), null);
  assert.equal(await verifyInitData("", TOKEN), null);
});
test("unwrap accepts bare and wrapped results", () => {
  assert.deepEqual(unwrap({ ok: true, a: 1 }), { ok: true, a: 1 });
  assert.deepEqual(unwrap({ result: { ok: false, error: "x" } }), { ok: false, error: "x" });
  assert.equal(unwrap("nope"), null);
});

async function withBot(handler, fn) {
  const seen = [];
  const srv = http.createServer((req, res) => {
    let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { const j = JSON.parse(b); seen.push(j); res.setHeader("content-type", "application/json"); res.end(JSON.stringify(handler(j))); });
  });
  await new Promise((r) => srv.listen(0, r));
  const env = { BOT_TOKEN: TOKEN, MINIAPP_SECRET: "s3cret-s3cret-s3cret", TBC_WEBHOOK_URL: `http://127.0.0.1:${srv.address().port}/hook` };
  try { await fn(env, seen); } finally { srv.close(); }
}
const call = (env, route, { body = {}, initData = "", method = "POST" } = {}) =>
  onRequest({ request: new Request("https://x.test/api/" + route, { method, headers: { "x-telegram-init-data": initData, "content-type": "application/json" }, body: method === "POST" ? JSON.stringify(body) : undefined }), env, params: { path: route.split("/") }, waitUntil() {} });

test("forwards the VERIFIED uid + secret, ignores client-supplied uid/k/a", async () => {
  await withBot((j) => ({ ok: true, got: j }), async (env, seen) => {
    const r = await call(env, "buy", { body: { id: "remr5", uid: 1, k: "evil", a: "admin_add" }, initData: sign({ id: 777, first_name: "Tomo" }) });
    assert.equal(r.status, 200);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].uid, 777);
    assert.equal(seen[0].a, "buy");
    assert.equal(seen[0].k, env.MINIAPP_SECRET);
    assert.equal(seen[0].id, "remr5");
  });
});
test("rejects missing/forged initData and unknown actions", async () => {
  await withBot(() => ({ ok: true }), async (env, seen) => {
    assert.equal((await call(env, "buy", { body: {} })).status, 401);
    assert.equal((await call(env, "buy", { initData: sign({ id: 1 }, {}, "1:forged") })).status, 401);
    assert.equal((await call(env, "hack", { initData: sign({ id: 1 }) })).status, 404);
    assert.equal((await call(env, "buy", { method: "GET" })).status, 405);
    assert.equal(seen.length, 0);
  });
});
test("maps bot errors and wrapped replies", async () => {
  await withBot((j) => ({ result: { ok: false, error: "Not enough coins", code: "no_funds" } }), async (env) => {
    const r = await call(env, "buy", { initData: sign({ id: 5 }) });
    assert.equal(r.status, 400);
    assert.equal((await r.json()).error, "Not enough coins");
  });
  await withBot(() => ({ ok: false, error: "Admins only.", code: "forbidden" }), async (env) => {
    assert.equal((await call(env, "admin_cfg", { initData: sign({ id: 5 }) })).status, 403);
  });
});
test("health reports missing config and never leaks values", async () => {
  const r = await call({}, "health", { method: "GET" });
  const j = await r.json();
  assert.deepEqual(j.missing, ["BOT_TOKEN", "TBC_WEBHOOK_URL", "MINIAPP_SECRET"]);
  const r2 = await call({ BOT_TOKEN: "a", TBC_WEBHOOK_URL: "b", MINIAPP_SECRET: "c" }, "health", { method: "GET" });
  assert.equal((await r2.json()).configured, true);
});
test("not configured -> 503", async () => {
  const r = await call({}, "buy", { initData: sign({ id: 1 }) });
  assert.equal(r.status, 503);
});
