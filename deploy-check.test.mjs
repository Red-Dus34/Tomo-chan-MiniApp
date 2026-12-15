// Static checks that mirror what Cloudflare Pages needs. Run: npm run check
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const p = (...a) => path.join(root, ...a);
const read = (...a) => fs.readFileSync(p(...a), "utf8");
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (["node_modules", ".git", ".wrangler"].includes(e.name) ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);

test("wrangler.toml is a Pages config pointing at an existing output dir", () => {
  const t = read("wrangler.toml").split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
  const out = /pages_build_output_dir\s*=\s*"([^"]+)"/.exec(t);
  assert.ok(out, "pages_build_output_dir missing");
  assert.ok(fs.statSync(p(out[1])).isDirectory(), "output dir does not exist");
  assert.ok(!/^\s*main\s*=/m.test(t) && !/^\s*\[assets\]/m.test(t), "Worker-only keys (main/[assets]) must not be present");
  assert.ok(!/(BOT_TOKEN|MINIAPP_SECRET|TBC_WEBHOOK_URL)\s*=/.test(t), "secrets must not be in wrangler.toml");
  assert.ok(fs.existsSync(p(out[1], "index.html")), "index.html must be in the output dir");
});

test("Functions: file-based route for /api/* exists at the repo root with onRequest", () => {
  const f = p("functions", "api", "[[path]].js");
  assert.ok(fs.existsSync(f));
  const src = fs.readFileSync(f, "utf8");
  assert.match(src, /export\s+(async\s+)?function\s+onRequest\b/);
  assert.ok(!fs.existsSync(p("public", "functions")), "functions/ must NOT be inside public/");
  const exports = [...src.matchAll(/^export\s+(?:async\s+)?(?:function|const)\s+(\w+)/gm)].map((m) => m[1]);
  assert.deepEqual(exports, ["onRequest"], "only onRequest* may be exported from a route file");
  for (const m of src.matchAll(/from\s+"(\.[^"]+)"/g)) assert.ok(fs.existsSync(path.resolve(path.dirname(f), m[1])), "import not found: " + m[1]);
});

test("_routes.json is valid and sits in the output dir", () => {
  const r = JSON.parse(read("public", "_routes.json"));
  assert.equal(r.version, 1);
  assert.ok(r.include.includes("/api/*"));
  assert.ok(Array.isArray(r.exclude));
  assert.ok(!fs.existsSync(p("_routes.json")), "a root-level _routes.json is ignored; keep it in public/");
});

test("_headers is in public/ and has no syntax surprises", () => {
  const h = read("public", "_headers");
  assert.ok(h.split("\n").every((l) => l === "" || /^\S/.test(l) || /^\s+[A-Za-z-]+:/.test(l)));
  assert.match(h, /telegram\.org/);
});

test("index.html: every local asset resolves inside public/", () => {
  const html = read("public", "index.html");
  const refs = [...html.matchAll(/(?:src|href)="(\/[^"#?]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 4);
  for (const r of refs) assert.ok(fs.existsSync(p("public", r)), "missing asset " + r);
  assert.match(html, /telegram-web-app\.js/);
  const js = read("public", "script.js");
  for (const m of js.matchAll(/["'`](\/assets\/[^"'`]+)["'`]/g)) assert.ok(fs.existsSync(p("public", m[1])), "missing asset " + m[1]);
});

test("no hard-coded secrets anywhere; secrets are read from env", () => {
  for (const f of walk(root).filter((f) => !f.endsWith(".zip") && !f.endsWith(".png"))) {
    if (f.endsWith(".dev.vars.example") || f.endsWith("deploy-check.test.mjs")) continue;
    const s = fs.readFileSync(f, "utf8");
    assert.ok(!/\b\d{8,10}:[A-Za-z0-9_-]{35}\b/.test(s), "bot-token-like string in " + f);
    assert.ok(!/api\.telebotcreator\.com\/[^\s"')]*webhook/i.test(s), "webhook url in " + f);
  }
  const fn = read("functions", "api", "[[path]].js");
  for (const k of ["BOT_TOKEN", "TBC_WEBHOOK_URL", "MINIAPP_SECRET"]) assert.match(fn, new RegExp("env\\." + k));
  assert.ok(!/BOT_TOKEN|MINIAPP_SECRET/.test(read("public", "script.js") + read("public", "index.html")), "secret names leaked to frontend");
});

test("private files are not published (tbc/, tests/, docs stay out of public/)", () => {
  const pub = walk(p("public")).map((f) => path.relative(p("public"), f));
  for (const f of pub) assert.ok(!/\.(tpy|py|md|toml|mjs)$|dev\.vars/.test(f), "should not be public: " + f);
});

test("package.json has no Worker deploy script", () => {
  const pk = JSON.parse(read("package.json"));
  for (const v of Object.values(pk.scripts)) assert.ok(!/wrangler\s+deploy\b/.test(v), "wrangler deploy is for Workers, not Pages");
});
