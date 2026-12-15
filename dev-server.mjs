// Local preview ONLY: serves the static app and fakes /api/* with in-memory data.
// It does not talk to Telegram or your bot:  node tests/dev-server.mjs  ->  http://localhost:8787
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const R = { 1:["Common","⚪"],2:["Uncommon","🟢"],3:["Medium","🔵"],4:["Legendary","🟡"],5:["Rare","🟣"],6:["Exclusive","💮"],7:["Mythical","🔮"],8:["Special","🫧"],9:["Galaxies","🌟"],10:["Galactic","🍬"],11:["Event","💕"],12:["Corrupted","🪢"],13:["Marvelous","🐦‍🔥"],14:["Exotic","🪼"] };
const names = [["Rem","Re:Zero"],["Asuna","Sword Art Online"],["Hinata","Naruto"],["Zero Two","Darling in the Franxx"],["Mikasa","Attack on Titan"],["Nezuko","Demon Slayer"],["Violet","Violet Evergarden"],["Makima","Chainsaw Man"],["Yor","Spy x Family"],["Anya","Spy x Family"],["Kaguya","Kaguya-sama"],["Marin","My Dress-Up Darling"]];
const chars = names.map(([n, s], i) => ({ id: n.toLowerCase().replace(/ /g,"") + "r" + ((i % 9) + 1), n, s, u: "anime", g: "f", r: (i % 9) + 1, q: "", im: "", price: [6,12,16,20,28,40,50,60,80][i % 9] * 2 * 10 }));
const me = { id: 1, coins: 5000, crystals: 3, xp: 120, own: { [chars[0].id]: 2, [chars[3].id]: 1, [chars[5].id]: 1 }, listings: {}, mines: { st: "idle" }, hist: [] };
const rt = (c) => R[c.r][0];
const cj = (c) => ({ ...c, rt: rt(c), own: me.own[c.id] || 0 });
const user = () => ({ id: 1, coins: me.coins, crystals: me.crystals, xp: me.xp, level: Math.floor(me.xp / 250) + 1, xp_in_level: me.xp % 250, xp_per_level: 250, unique: Object.keys(me.own).length, copies: Object.values(me.own).reduce((a, b) => a + b, 0), catalogue: chars.length, completion: Math.floor(Object.keys(me.own).length * 100 / chars.length), admin: true, art: true });
const page = (items, b, per = 20) => { const p = Math.max(0, +b.page || 0); const pages = Math.max(1, Math.ceil(items.length / per)); return { items: items.slice(p * per, p * per + per), total: items.length, page: Math.min(p, pages - 1), pages }; };
const filt = (list, b) => list.filter((c) => (!b.rar || c.r == b.rar) && (!b.q || (c.n + c.s + c.id).toLowerCase().includes(String(b.q).toLowerCase())));
let seq = 0, bombs = [];
const nb = (i) => { const x=i%5,y=Math.floor(i/5),o=[]; for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const nx=x+dx,ny=y+dy;if(nx>=0&&nx<5&&ny>=0&&ny<5)o.push(ny*5+nx);} return o; };
const mg = () => { const m = me.mines; const rv = {}; (m.rv||[]).forEach((i) => rv[i] = nb(i).filter((j) => bombs.includes(j)).length); const o = { status: m.st, revealed: rv, safe_total: 21, reward: m.rw || 0 }; if (m.st !== "play") o.bombs = bombs; return o; };
const A = {
  bootstrap: () => ({ ok: true, user: user(), cfg: { shop: true, summon: true, market: true, games: true }, rarities: Object.entries(R).map(([r,[t,e]]) => ({ r: +r, t, e })), recent: Object.keys(me.own).map((id) => cj(chars.find((c) => c.id === id))), summon_cost: 100, fee_pct: 5, mines: { size: 25, bombs: 4, reward: 50, daily: 3 }, last_pulls: [], stat: {} }),
  harem: (b) => { const l = filt(chars.filter((c) => me.own[c.id]), b).map(cj); return { ok: true, ...page(l, b, 24), coins: me.coins }; },
  shop: (b) => ({ ok: true, ...page(filt(chars, b).map(cj), b), coins: me.coins }),
  card: (b) => ({ ok: true, card: { ...cj(chars.find((c) => c.id === b.id)), caught: 17 } }),
  buy: (b) => { const c = chars.find((x) => x.id === b.id); if (me.coins < c.price) return { ok: false, error: "Not enough coins." }; me.coins -= c.price; me.own[c.id] = (me.own[c.id] || 0) + 1; return { ok: true, card: cj(c), paid: c.price, user: user() }; },
  summon: (b) => { const n = b.times === 10 ? 10 : 1; if (me.coins < 100 * n) return { ok: false, error: "Not enough coins." }; me.coins -= 100 * n; const pulls = []; for (let i = 0; i < n; i++) { const c = chars[Math.floor(Math.random() * chars.length)]; const had = me.own[c.id] || 0; me.own[c.id] = had + 1; pulls.push({ ...cj(c), new: !had }); me.hist.unshift({ id: c.id, n: c.n, r: c.r, new: !had }); } return { ok: true, pulls, paid: 100 * n, user: user(), history: me.hist }; },
  history: () => ({ ok: true, history: me.hist, user: user() }),
  market: (b) => { let l = Object.entries(me.listings).map(([lid, L]) => ({ ...cj(chars.find((c) => c.id === L.cid)), lid, price: L.price, seller: 1, sname: "You", mine: true })); if (b.mine === false) l = l; return { ok: true, ...page(l, b), coins: me.coins, fee_pct: 5 }; },
  market_create: (b) => { if (!me.own[b.id]) return { ok: false, error: "You do not own this card." }; me.own[b.id]--; if (!me.own[b.id]) delete me.own[b.id]; me.listings["L" + ++seq] = { cid: b.id, price: b.price }; return { ok: true, user: user() }; },
  market_cancel: (b) => { const L = me.listings[b.lid]; delete me.listings[b.lid]; me.own[L.cid] = (me.own[L.cid] || 0) + 1; return { ok: true, user: user() }; },
  mines_state: () => ({ ok: true, game: mg(), rewards_left: 3, user: user() }),
  mines_start: () => { me.mines = { st: "play", rv: [] }; bombs = []; return { ok: true, game: mg(), rewards_left: 3 }; },
  mines_reveal: (b) => { const m = me.mines; if (!bombs.length) { const f = [...Array(25).keys()].filter((k) => k !== b.i); while (bombs.length < 4) bombs.push(f.splice(Math.floor(Math.random() * f.length), 1)[0]); } if (bombs.includes(b.i)) m.st = "lost"; else { m.rv.push(b.i); if (m.rv.length === 21) { m.st = "won"; m.rw = 50; me.coins += 50; } } return { ok: true, game: mg(), rewards_left: 3, user: user() }; },
  profile: () => ({ ok: true, user: user(), stat: { summons: 3, buys: 1 }, best_rarity: 6, achievements: [{ title: "First Friend", desc: "Collect your first character", done: true, cur: 1, goal: 1 }, { title: "Growing Circle", desc: "Own 10 different characters", done: false, cur: 3, goal: 10 }] }),
  admin_overview: () => ({ ok: true, users: 45, cards: chars.length, listings: Object.keys(me.listings).length, per_rarity: {}, cfg: { shop: true, summon: true, market: true, games: true }, is_admin: true, custom_prices: 0 }),
  admin_cfg: (b) => ({ ok: true, cfg: { shop: true, summon: true, market: true, games: true, [b.key]: b.value } }),
};
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname.startsWith("/api/")) {
    let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
      const f = A[url.pathname.slice(5)]; const out = f ? f(JSON.parse(body || "{}")) : { ok: false, error: "Unknown action" };
      res.setHeader("content-type", "application/json"); res.statusCode = out.ok ? 200 : 400; res.end(JSON.stringify(out));
    }); return;
  }
  const p = path.join(root, url.pathname === "/" ? "index.html" : url.pathname);
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.statusCode = 404; return res.end("nf"); }
  res.setHeader("content-type", types[path.extname(p)] || "application/octet-stream"); fs.createReadStream(p).pipe(res);
}).listen(8787, () => console.log("Preview: http://localhost:8787"));
