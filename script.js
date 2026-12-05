/* Tomo-chan Mini App — frontend. All money/card rules live in the bot (/miniapi); this file only displays and asks. */
(() => {
  "use strict";
  const tg = window.Telegram && window.Telegram.WebApp;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString("en-US");

  const S = {
    me: null, cfg: {}, rarities: [], rmap: {}, info: {}, tab: "home", stack: [],
    harem: { q: "", rar: "", sort: "new", page: 0 },
    shop: { q: "", rar: "", sort: "rarity_desc", page: 0 },
    market: { q: "", rar: "", sort: "new", page: 0, mine: false },
    sheetOpen: false,
  };

  /* ---------- Telegram setup ---------- */
  function applyTheme() {
    if (!tg) return;
    try {
      tg.setHeaderColor("#0a0b24");
      tg.setBackgroundColor("#080921");
      if (tg.setBottomBarColor) tg.setBottomBarColor("#0a0b24");
    } catch (_) {}
  }
  if (tg) {
    tg.ready();
    try { tg.expand(); tg.disableVerticalSwipes && tg.disableVerticalSwipes(); } catch (_) {}
    applyTheme();
    tg.onEvent && tg.onEvent("themeChanged", applyTheme);
  }
  const buzz = (t = "light") => { try { tg && tg.HapticFeedback && tg.HapticFeedback.impactOccurred(t); } catch (_) {} };
  const notifyHaptic = (t) => { try { tg && tg.HapticFeedback && tg.HapticFeedback.notificationOccurred(t); } catch (_) {} };

  /* ---------- helpers ---------- */
  let toastT;
  function toast(msg, kind = "") {
    const el = $("#toast");
    el.textContent = msg;
    el.className = "toast show " + kind;
    clearTimeout(toastT);
    toastT = setTimeout(() => (el.className = "toast"), 2600);
    if (kind === "err") notifyHaptic("error");
  }

  async function api(action, body = {}) {
    let res;
    try {
      res = await fetch("/api/" + action, {
        method: "POST",
        headers: { "content-type": "application/json", "x-telegram-init-data": (tg && tg.initData) || "" },
        body: JSON.stringify(body),
      });
    } catch (e) {
      throw new Error("No connection. Try again.");
    }
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!data || !data.ok) {
      const err = new Error((data && data.error) || "Something went wrong.");
      err.code = data && data.code;
      throw err;
    }
    return data;
  }
  const safe = async (fn) => { try { return await fn(); } catch (e) { toast(e.message, "err"); return null; } };

  function setWallet(u) {
    if (!u) return;
    S.me = { ...(S.me || {}), ...u };
    $("#w-coins").textContent = fmt(u.coins);
    $("#w-cry").textContent = fmt(u.crystals);
  }

  function artSrc(c) {
    if (!c.im) return placeholder(c);
    if (/^https?:\/\//i.test(c.im)) return c.im;
    return "/api/img/" + encodeURIComponent(c.im);
  }
  function placeholder(c) {
    const hue = [...String(c.id || c.n)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 7);
    const ini = esc(String(c.n || "?").trim().slice(0, 1).toUpperCase());
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 400'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='hsl(${hue},70%,45%)'/><stop offset='1' stop-color='hsl(${(hue + 70) % 360},70%,25%)'/></linearGradient></defs><rect width='300' height='400' fill='url(#g)'/><circle cx='150' cy='170' r='70' fill='rgba(255,255,255,.18)'/><text x='150' y='195' font-size='80' font-family='sans-serif' font-weight='800' fill='white' text-anchor='middle'>${ini}</text></svg>`;
    return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
  }
  function imgTag(c, cls = "") {
    return `<img class="${cls}" loading="lazy" decoding="async" alt="${esc(c.n)}" src="${esc(artSrc(c))}" data-ph="${esc(placeholder(c))}">`;
  }
  document.addEventListener("error", (e) => {
    const t = e.target;
    if (t && t.tagName === "IMG" && t.dataset.ph && t.src !== t.dataset.ph) t.src = t.dataset.ph;
  }, true);

  const rname = (r) => (S.rmap[r] ? S.rmap[r].t : "Tier " + r);
  const remoji = (r) => (S.rmap[r] ? S.rmap[r].e : "");

  function cardHtml(c, opts = {}) {
    const i = opts.i || 0;
    return `<button class="cardx r${c.r}" data-card="${esc(c.id)}" ${opts.lid ? `data-lid="${esc(opts.lid)}"` : ""} style="animation-delay:${Math.min(i, 12) * 25}ms">
      <div class="art">${imgTag(c)}<span class="glow"></span>
        <span class="badge">${remoji(c.r)} ${esc(c.rt || rname(c.r))}</span>
        ${opts.own && c.own > 1 ? `<span class="badge right">×${c.own}</span>` : ""}
        ${opts.shop && c.own > 0 ? `<span class="badge right">Owned</span>` : ""}
      </div>
      <div class="meta"><span class="nm">${esc(c.n)}</span><span class="se">${esc(c.s)}</span>
        ${opts.id ? `<span class="se">#${esc(c.id)}</span>` : ""}
        ${opts.price ? `<span class="price">🪙 ${fmt(c.price)}</span>` : ""}
        ${opts.seller ? `<span class="se">by ${esc(c.sname)}${c.mine ? " (you)" : ""}</span>` : ""}
      </div>
      ${opts.cta || ""}
    </button>`;
  }

  function filterBar(key, withSort, extra = "") {
    const f = S[key];
    const rar = `<option value="">All rarities</option>` + S.rarities.map((r) => `<option value="${r.r}" ${String(f.rar) === String(r.r) ? "selected" : ""}>${r.e} ${esc(r.t)}</option>`).join("");
    return `<div class="tools" data-f="${key}">
      <input class="input" type="search" placeholder="Search name, series, ID or rarity…" value="${esc(f.q)}" data-k="q" enterkeyhint="search">
      <select class="select" data-k="rar">${rar}</select>
      <select class="select" data-k="sort">${withSort}</select>${extra}</div>`;
  }
  function bindFilters(root, key, reload) {
    const f = S[key];
    $$("[data-f='" + key + "'] [data-k]", root).forEach((el) => {
      const ev = el.tagName === "INPUT" ? "change" : "change";
      el.addEventListener(ev, () => { f[el.dataset.k] = el.value; f.page = 0; reload(); });
      if (el.tagName === "INPUT") el.addEventListener("keydown", (e) => { if (e.key === "Enter") el.blur(); });
    });
  }
  function pager(key, d) {
    if (!d || d.pages <= 1) return "";
    return `<div class="pager" data-pg="${key}"><button class="btn alt sm" data-d="-1" ${d.page <= 0 ? "disabled" : ""}>‹ Prev</button><span class="mut sm">Page ${d.page + 1} / ${d.pages}</span><button class="btn alt sm" data-d="1" ${d.page >= d.pages - 1 ? "disabled" : ""}>Next ›</button></div>`;
  }
  function bindPager(root, key, reload) {
    $$("[data-pg='" + key + "'] button", root).forEach((b) => b.addEventListener("click", () => { S[key].page += Number(b.dataset.d); reload(); root.scrollIntoView({ behavior: "smooth" }); }));
  }
  const skeleton = (n = 6) => `<div class="grid">${"<div class='skeleton'></div>".repeat(n)}</div>`;

  /* ---------- navigation + BackButton ---------- */
  const TABS = ["home", "harem", "shop", "market", "games", "mines", "summon", "profile"];
  const LOADERS = {};
  function go(tab, push = true) {
    if (!$("#v-" + tab)) return;
    if (S.sheetOpen) closeSheet(false);
    if (push && S.tab !== tab) S.stack.push(S.tab);
    S.tab = tab;
    $$(".view").forEach((v) => v.classList.toggle("on", v.id === "v-" + tab));
    $$("#tabbar button").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
    const on = $("#tabbar button.on");
    if (on) on.scrollIntoView({ inline: "center", block: "nearest" });
    window.scrollTo(0, 0);
    syncBack();
    LOADERS[tab] && LOADERS[tab]();
  }
  function back() {
    if (S.sheetOpen) return closeSheet();
    const prev = S.stack.pop();
    go(prev || "home", false);
  }
  function syncBack() {
    if (!tg || !tg.BackButton) return;
    if (S.sheetOpen || S.tab !== "home") tg.BackButton.show(); else tg.BackButton.hide();
  }
  if (tg && tg.BackButton) tg.BackButton.onClick(back);
  $("#tabbar").addEventListener("click", (e) => { const b = e.target.closest("button[data-tab]"); if (b) { buzz(); go(b.dataset.tab); } });
  document.addEventListener("click", (e) => { const g = e.target.closest("[data-go]"); if (g) { buzz(); go(g.dataset.go); } });

  /* ---------- bottom sheet ---------- */
  function openSheet(html, bind) {
    const sh = $("#sheet");
    sh.innerHTML = `<div class="body" role="dialog" aria-modal="true">${html}</div>`;
    sh.hidden = false;
    S.sheetOpen = true;
    syncBack();
    sh.onclick = (e) => { if (e.target === sh) closeSheet(); };
    $$("[data-close]", sh).forEach((b) => b.addEventListener("click", () => closeSheet()));
    bind && bind(sh);
  }
  function closeSheet(sync = true) {
    $("#sheet").hidden = true;
    $("#sheet").innerHTML = "";
    S.sheetOpen = false;
    if (sync) syncBack();
  }

  async function showCard(id, ctx = {}) {
    const d = await safe(() => api("card", { id }));
    if (!d) return;
    const c = d.card;
    const actions = [];
    if (ctx.lid && !ctx.mine) actions.push(`<button class="btn full" data-act="mbuy">Buy for 🪙 ${fmt(ctx.price)}</button>`);
    if (ctx.lid && ctx.mine) actions.push(`<button class="btn bad full" data-act="mcancel">Cancel listing</button>`);
    if (ctx.lid && S.me && S.me.admin && !ctx.mine) actions.push(`<button class="btn alt full" data-act="munlist">Admin: remove listing</button>`);
    if (!ctx.lid && S.cfg.shop) actions.push(`<button class="btn full" data-act="buy">Buy for 🪙 ${fmt(c.price)}</button>`);
    if (!ctx.lid && c.own > 0 && S.cfg.market) actions.push(`<button class="btn cyan full" data-act="sell">List on Marketplace</button>`);
    if (S.me && S.me.art) actions.push(`<button class="btn alt full" data-act="adm">Admin tools for this card</button>`);
    openSheet(`<div class="r${c.r}"><div class="big">${imgTag(c)}</div>
      <h2 class="h1" style="text-align:center">${esc(c.n)}</h2>
      <p class="sub" style="text-align:center">${esc(c.s)}${c.q ? `<br><i>“${esc(c.q)}”</i>` : ""}</p>
      <dl class="kv">
        <dt>Character ID</dt><dd>#${esc(c.id)}</dd>
        <dt>Rarity</dt><dd class="rcol">${remoji(c.r)} ${esc(c.rt)}</dd>
        <dt>Universe</dt><dd>${esc(c.u || "—")}</dd>
        <dt>You own</dt><dd>×${c.own}</dd>
        <dt>Caught in groups</dt><dd>${fmt(c.caught)}</dd>
        ${ctx.lid ? `<dt>Seller</dt><dd>${esc(ctx.sname)}</dd><dt>Listing price</dt><dd>🪙 ${fmt(ctx.price)}</dd>` : `<dt>Shop price</dt><dd>🪙 ${fmt(c.price)}</dd>`}
      </dl>
      <div style="display:grid;gap:8px">${actions.join("")}<button class="btn alt full" data-close>Close</button></div></div>`, (sh) => {
      const on = (a, fn) => { const b = $(`[data-act='${a}']`, sh); if (b) b.addEventListener("click", async () => { b.disabled = true; await fn(); b.disabled = false; }); };
      on("buy", async () => { const r = await safe(() => api("buy", { id: c.id })); if (r) { setWallet(r.user); toast(`Bought ${c.n}!`, "ok"); notifyHaptic("success"); closeSheet(); refreshCurrent(); } });
      on("mbuy", async () => { const r = await safe(() => api("market_buy", { lid: ctx.lid })); if (r) { setWallet(r.user); toast(`Bought ${c.n}!`, "ok"); notifyHaptic("success"); closeSheet(); refreshCurrent(); } });
      on("mcancel", async () => { const r = await safe(() => api("market_cancel", { lid: ctx.lid })); if (r) { setWallet(r.user); toast("Listing cancelled — card returned.", "ok"); closeSheet(); refreshCurrent(); } });
      on("munlist", async () => { const r = await safe(() => api("admin_unlist", { lid: ctx.lid })); if (r) { toast("Listing removed.", "ok"); closeSheet(); refreshCurrent(); } });
      on("sell", async () => sellDialog(c));
      on("adm", async () => adminCardDialog(c));
    });
  }

  function sellDialog(c) {
    const base = c.price;
    openSheet(`<h2 class="h1">List ${esc(c.n)}</h2><p class="sub">The card leaves your harem while listed (you can cancel any time). A ${S.info.fee_pct || 5}% fee is taken when it sells.</p>
      <input class="input" id="sp" type="number" inputmode="numeric" min="10" placeholder="Price in coins (shop price ${fmt(base)})" value="${base}">
      <div style="display:grid;gap:8px;margin-top:12px"><button class="btn full" id="go">Create listing</button><button class="btn alt full" data-close>Back</button></div>`, (sh) => {
      $("#go", sh).addEventListener("click", async () => {
        const r = await safe(() => api("market_create", { id: c.id, price: Number($("#sp", sh).value) }));
        if (r) { setWallet(r.user); toast("Listed on the Marketplace!", "ok"); closeSheet(); go("market"); }
      });
    });
  }

  function refreshCurrent() { LOADERS[S.tab] && LOADERS[S.tab](true); }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-card]");
    if (!b || e.target.closest("[data-stop]")) return;
    buzz();
    const lid = b.dataset.lid;
    if (lid) {
      const L = S._listings && S._listings[lid];
      showCard(b.dataset.card, L ? { lid, price: L.price, mine: L.mine, sname: L.sname } : {});
    } else showCard(b.dataset.card);
  });

  /* ---------- HOME ---------- */
  LOADERS.home = async () => {
    const root = $("#v-home");
    const d = await safe(() => api("bootstrap", {}));
    if (!d) { root.innerHTML = `<div class="empty">Could not load. Pull down and try again.</div>`; return; }
    S.cfg = d.cfg; S.info = d; S.rarities = d.rarities; S.rmap = Object.fromEntries(d.rarities.map((r) => [r.r, r]));
    setWallet(d.user);
    const u = d.user, tu = (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) || {};
    const name = [tu.first_name, tu.last_name].filter(Boolean).join(" ") || "Friend";
    const next = u.xp_per_level - u.xp_in_level;
    root.innerHTML = `
      <div class="hero"><div class="row">
        <div class="grow"><div class="eyebrow">Welcome back</div><h1>${esc(name)} ✨</h1><p class="sub" style="margin:4px 0 0;color:#e7dcff">Level ${u.level} · ${fmt(next)} XP to next</p>
          <div class="bar"><i style="width:${Math.round((u.xp_in_level / u.xp_per_level) * 100)}%"></i></div></div>
        ${tu.photo_url ? `<img class="av" src="${esc(tu.photo_url)}" alt="">` : `<img class="av" src="/assets/logo.svg" alt="">`}
      </div></div>
      <div class="stats">
        <div class="stat"><small>Coins</small><b>🪙 ${fmt(u.coins)}</b></div>
        <div class="stat"><small>Crystals</small><b>💎 ${fmt(u.crystals)}</b></div>
        <div class="stat"><small>Collected</small><b>${fmt(u.unique)} <span class="mut sm">/ ${fmt(u.catalogue)}</span></b></div>
        <div class="stat"><small>Collection status</small><b>${u.unique ? "ACTIVE" : "START"}</b><div class="bar"><i style="width:${u.completion}%"></i></div><span class="mut sm">${u.completion}% complete</span></div>
      </div>
      <div class="row between"><div><div class="eyebrow">Your collection</div><h2 style="font-size:20px">Recently collected</h2></div><button class="btn cyan sm" data-go="harem">View Harem →</button></div>
      <div style="margin:10px 0 16px">${d.recent.length ? `<div class="grid">${d.recent.slice(0, 6).map((c, i) => cardHtml(c, { i, own: true })).join("")}</div>` : `<div class="empty">No characters collected yet.<br>Try a Summon or visit the Shop!</div>`}</div>
      <div class="quick">
        <button data-go="shop"><span class="ic">🛍️</span><b>Visit Shop</b><span>Buy characters with coins</span></button>
        <button data-go="harem"><span class="ic">💞</span><b>Harem</b><span>Your collection</span></button>
        <button data-go="market"><span class="ic">🏪</span><b>Marketplace</b><span>Trade with players</span></button>
        <button data-go="games"><span class="ic">🎮</span><b>Games</b><span>Play &amp; have fun</span></button>
      </div><div class="watermark">TOMO-CHAN · PREMIUM COLLECTION EXPERIENCE</div>`;
  };

  /* ---------- HAREM ---------- */
  LOADERS.harem = async () => {
    const root = $("#v-harem");
    const f = S.harem;
    if (!root.dataset.ready) { root.innerHTML = `<div class="eyebrow">Your collection</div><h1 class="h1">Your Harem</h1><div id="harem-body">${skeleton()}</div>`; root.dataset.ready = 1; }
    const d = await safe(() => api("harem", { q: f.q, rar: f.rar, sort: f.sort, page: f.page, per: 24 }));
    if (!d) return;
    const sorts = [["new", "Newest"], ["old", "Oldest"], ["rarity_desc", "Rarity ↓"], ["rarity_asc", "Rarity ↑"], ["name", "Name A–Z"], ["series", "Series"], ["count", "Most copies"]];
    const body = $("#harem-body", root);
    body.innerHTML = `<p class="sub">${fmt(d.total)} character${d.total === 1 ? "" : "s"}</p>` + filterBar("harem", sorts.map(([v, t]) => `<option value="${v}" ${f.sort === v ? "selected" : ""}>${t}</option>`).join("")) +
      (d.items.length ? `<div class="grid">${d.items.map((c, i) => cardHtml(c, { i, own: true, id: true })).join("")}</div>` : `<div class="empty">No characters found in your harem yet.</div>`) + pager("harem", d);
    bindFilters(body, "harem", LOADERS.harem); bindPager(body, "harem", LOADERS.harem);
  };

  /* ---------- SHOP ---------- */
  LOADERS.shop = async () => {
    const root = $("#v-shop");
    const f = S.shop;
    if (!root.dataset.ready) { root.innerHTML = `<div class="eyebrow">Discover something special</div><h1 class="h1">Shop</h1><p class="sub">Purchase characters with coins. Bought characters go straight into your Harem.</p><div id="shop-body">${skeleton()}</div>`; root.dataset.ready = 1; }
    if (S.cfg.shop === false) { $("#shop-body", root).innerHTML = `<div class="empty">The Shop is closed right now.</div>`; return; }
    const d = await safe(() => api("shop", { q: f.q, rar: f.rar, sort: f.sort, page: f.page, per: 20 }));
    if (!d) return;
    setWallet({ coins: d.coins });
    const sorts = [["rarity_desc", "Rarity ↓"], ["rarity_asc", "Rarity ↑"], ["price_asc", "Price ↑"], ["price_desc", "Price ↓"], ["name", "Name A–Z"], ["series", "Series"], ["new", "Newest"]];
    const body = $("#shop-body", root);
    body.innerHTML = filterBar("shop", sorts.map(([v, t]) => `<option value="${v}" ${f.sort === v ? "selected" : ""}>${t}</option>`).join("")) +
      (d.items.length ? `<div class="grid">${d.items.map((c, i) => cardHtml(c, { i, price: true, shop: true, cta: `<span class="btn sm cta" data-buy="${esc(c.id)}" data-stop>Buy</span>` })).join("")}</div>` : `<div class="empty">No characters match.</div>`) + pager("shop", d);
    bindFilters(body, "shop", LOADERS.shop); bindPager(body, "shop", LOADERS.shop);
    $$("[data-buy]", body).forEach((b) => b.addEventListener("click", async (e) => {
      e.stopPropagation(); buzz("medium");
      const r = await safe(() => api("buy", { id: b.dataset.buy }));
      if (r) { setWallet(r.user); toast(`Bought ${r.card.n} for 🪙 ${fmt(r.paid)}`, "ok"); notifyHaptic("success"); LOADERS.shop(); }
    }));
  };

  /* ---------- MARKETPLACE ---------- */
  LOADERS.market = async () => {
    const root = $("#v-market");
    const f = S.market;
    if (!root.dataset.ready) { root.innerHTML = `<div class="eyebrow">Community exchange</div><h1 class="h1">Marketplace</h1><div id="mk-body">${skeleton(4)}</div>`; root.dataset.ready = 1; }
    if (S.cfg.market === false) { $("#mk-body", root).innerHTML = `<div class="empty">The Marketplace is closed right now.</div>`; return; }
    const d = await safe(() => api("market", { q: f.q, rar: f.rar, sort: f.sort, page: f.page, mine: f.mine }));
    if (!d) return;
    setWallet({ coins: d.coins });
    S._listings = Object.fromEntries(d.items.map((x) => [x.lid, x]));
    const sorts = [["new", "Newest"], ["price_asc", "Price ↑"], ["price_desc", "Price ↓"], ["rarity", "Rarity"]];
    const body = $("#mk-body", root);
    body.innerHTML = `<div class="panel"><b>List a character</b><p class="sub" style="margin:4px 0 10px">Open any card in your Harem and tap <i>List on Marketplace</i>. ${d.fee_pct}% fee on sales.</p><button class="btn cyan sm" data-go="harem">Open my Harem →</button></div>
      <div class="row" style="gap:8px;margin-bottom:10px"><button class="btn ${f.mine ? "alt" : ""} sm" data-m="0">All listings</button><button class="btn ${f.mine ? "" : "alt"} sm" data-m="1">My listings</button></div>` +
      filterBar("market", sorts.map(([v, t]) => `<option value="${v}" ${f.sort === v ? "selected" : ""}>${t}</option>`).join("")) +
      (d.items.length ? `<div class="grid">${d.items.map((c, i) => cardHtml(c, { i, lid: c.lid, price: true, seller: true })).join("")}</div>` : `<div class="empty">${f.mine ? "You have no active listings." : "No active marketplace listings yet."}</div>`) + pager("market", d);
    $$("[data-m]", body).forEach((b) => b.addEventListener("click", () => { f.mine = b.dataset.m === "1"; f.page = 0; LOADERS.market(); }));
    bindFilters(body, "market", LOADERS.market); bindPager(body, "market", LOADERS.market);
  };

  /* ---------- GAMES hub (add new games by appending to GAMES) ---------- */
  const GAMES = [
    { id: "mines", icon: "💣", title: "Mines", desc: "Free logic puzzle: clear the board without touching a bomb. No betting, no cash-out.", tag: "Earn coins", open: () => go("mines") },
    { id: "memory", icon: "🃏", title: "Tomo Memory", desc: "Match the cute pairs. Pure practice for fun — no rewards.", tag: "Just for fun", open: () => go("memory") },
  ];
  LOADERS.games = () => {
    $("#v-games").innerHTML = `<div class="eyebrow">Play &amp; have fun</div><h1 class="h1">Games</h1>
      ${S.cfg.games === false ? `<div class="empty">Games are closed right now.</div>` : GAMES.map((g) => `<div class="panel gamecard"><div class="gi">${g.icon}</div><div class="grow"><b>${esc(g.title)}</b> <span class="pill">${esc(g.tag)}</span><p class="sub sm" style="margin:4px 0 8px">${esc(g.desc)}</p><button class="btn sm" data-game="${g.id}">Play →</button></div></div>`).join("")}
      <p class="mut sm" style="text-align:center">More games are coming soon ✨</p>`;
    $$("[data-game]").forEach((b) => b.addEventListener("click", () => GAMES.find((g) => g.id === b.dataset.game).open()));
  };

  /* ---------- MINES (server-side board; free puzzle) ---------- */
  const mines = { g: null, left: 0, busy: false };
  function minesNeighbors(i) { const x = i % 5, y = Math.floor(i / 5), o = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const nx = x + dx, ny = y + dy; if (nx >= 0 && nx < 5 && ny >= 0 && ny < 5) o.push(ny * 5 + nx); } return o; }
  function renderMines() {
    const root = $("#v-mines"), g = mines.g || { status: "idle", revealed: {} }, m = S.info.mines || { bombs: 4, reward: 50, daily: 3 };
    const playing = g.status === "play";
    const bombs = g.bombs || [];
    let cells = "";
    for (let i = 0; i < 25; i++) {
      const r = g.revealed[String(i)];
      if (r !== undefined) cells += `<button class="tile safe" disabled>${r || ""}</button>`;
      else if (bombs.includes(i)) cells += `<button class="tile bomb ${g.status === "lost" ? "" : "hint"}" disabled>💣</button>`;
      else cells += `<button class="tile" data-i="${i}" ${playing ? "" : "disabled"}>${playing ? "?" : ""}</button>`;
    }
    const left = (g.safe_total || 21) - Object.keys(g.revealed || {}).length;
    const msg = g.status === "won" ? `🎉 Cleared! ${g.reward ? `+${g.reward} coins` : "Daily coin rewards used up — still a perfect clear!"}` : g.status === "lost" ? "💥 Boom! Try again." : playing ? `Find all ${g.safe_total || 21} safe tiles · numbers show nearby bombs` : "Ready when you are.";
    root.innerHTML = `<div class="eyebrow">Free puzzle</div><h1 class="h1">Mines</h1>
      <p class="sub">${m.bombs} bombs hide in a 5×5 grid. Each safe tile shows how many bombs touch it — use logic to clear the board. <b>No bets, no cash-out.</b> Win to earn ${m.reward} coins (${m.daily} rewarded wins per day).</p>
      <div class="panel"><div class="row between"><span class="pill">${msg}</span>${playing ? `<span class="pill">${left} left</span>` : ""}</div>
      <div class="mines">${cells}</div>
      <button class="btn full" id="mstart" ${mines.busy ? "disabled" : ""}>${playing ? "Restart" : g.status === "idle" ? "Start game" : "Play again"}</button>
      <p class="mut sm" style="margin-top:8px;text-align:center">Rewarded wins left today: ${Math.max(0, mines.left)}</p></div>`;
    $("#mstart", root).addEventListener("click", async () => {
      buzz(); mines.busy = true;
      const r = await safe(() => api("mines_start"));
      mines.busy = false;
      if (r) { mines.g = r.game; mines.left = r.rewards_left; renderMines(); }
    });
    $$(".tile[data-i]", root).forEach((t) => t.addEventListener("click", async () => {
      if (mines.busy) return; mines.busy = true; buzz();
      const r = await safe(() => api("mines_reveal", { i: Number(t.dataset.i) }));
      mines.busy = false;
      if (!r) return;
      mines.g = r.game; mines.left = r.rewards_left; if (r.user) setWallet(r.user);
      notifyHaptic(r.game.status === "lost" ? "error" : r.game.status === "won" ? "success" : "warning");
      renderMines();
    }));
  }
  LOADERS.mines = async () => {
    if (S.cfg.games === false) { $("#v-mines").innerHTML = `<div class="empty">Games are closed right now.</div>`; return; }
    const r = await safe(() => api("mines_state"));
    if (r) { mines.g = r.game; mines.left = r.rewards_left; setWallet(r.user); }
    renderMines();
  };

  /* ---------- MEMORY (client-only practice game, no rewards) ---------- */
  LOADERS.memory = () => {
    const faces = ["🌸", "⭐", "🍡", "🦊", "🌙", "🎀", "🍓", "⚡"];
    const deck = [...faces, ...faces].sort(() => Math.random() - 0.5);
    let open = [], matched = new Set(), moves = 0, lock = false;
    const root = $("#v-memory");
    const draw = () => {
      root.innerHTML = `<div class="eyebrow">Just for fun</div><h1 class="h1">Tomo Memory</h1><p class="sub">Match all 8 pairs. Moves: <b>${moves}</b> — practice only, no rewards.</p>
        <div class="mem">${deck.map((f, i) => `<button class="tile ${matched.has(i) ? "safe" : ""}" data-i="${i}">${matched.has(i) || open.includes(i) ? f : "?"}</button>`).join("")}</div>
        ${matched.size === 16 ? `<div class="panel" style="text-align:center">🎉 Done in ${moves} moves!</div>` : ""}<button class="btn alt full" id="mreset">New game</button>`;
      $("#mreset", root).onclick = () => LOADERS.memory();
      $$(".tile", root).forEach((t) => t.onclick = () => {
        const i = Number(t.dataset.i);
        if (lock || open.includes(i) || matched.has(i)) return;
        buzz(); open.push(i);
        if (open.length === 2) {
          moves++; lock = true;
          const [a, b] = open;
          if (deck[a] === deck[b]) { matched.add(a); matched.add(b); open = []; lock = false; notifyHaptic("success"); }
          else setTimeout(() => { open = []; lock = false; draw(); }, 700);
        }
        draw();
      });
    };
    draw();
  };

  /* ---------- SUMMON ---------- */
  LOADERS.summon = async () => {
    const root = $("#v-summon");
    const d = await safe(() => api("history"));
    if (d) setWallet(d.user);
    const cost = S.info.summon_cost || 100;
    const hist = (d && d.history) || [];
    if (S.cfg.summon === false) { root.innerHTML = `<div class="empty">Summoning is closed right now.</div>`; return; }
    root.innerHTML = `<div class="eyebrow">Special feature</div><h1 class="h1">Summon</h1><p class="sub">Call a character into your Harem. Higher rarities are much harder to find…</p>
      <div class="portal"><div class="ring"></div><div class="core">🌸</div></div>
      <div class="row" style="gap:10px"><button class="btn grow" id="s1">Summon ×1<br><small>🪙 ${fmt(cost)}</small></button><button class="btn cyan grow" id="s10">Summon ×10<br><small>🪙 ${fmt(cost * 10)}</small></button></div>
      <div class="eyebrow" style="margin-top:18px">History</div>
      ${hist.length ? `<div class="panel">${hist.slice(0, 12).map((h) => `<div class="row between ach r${h.r}"><span>${remoji(h.r)} <b>${esc(h.n)}</b> ${h.new ? '<span class="pill">NEW</span>' : ""}</span><span class="rcol sm">${esc(rname(h.r))}</span></div>`).join("")}</div>` : `<div class="empty">No summons yet.</div>`}`;
    const run = async (n) => {
      buzz("heavy");
      const r = await safe(() => api("summon", { times: n }));
      if (!r) return;
      setWallet(r.user);
      await playSummon(r.pulls);
      LOADERS.summon();
    };
    $("#s1", root).onclick = () => run(1);
    $("#s10", root).onclick = () => run(10);
  };
  function playSummon(pulls) {
    return new Promise((resolve) => {
      const fx = $("#summon-fx");
      fx.hidden = false;
      fx.innerHTML = `<div class="charge"></div>`;
      const finish = () => { fx.hidden = true; fx.innerHTML = ""; resolve(); };
      setTimeout(() => {
        if (pulls.length === 1) {
          const c = pulls[0];
          fx.innerHTML = `<div class="reveal r${c.r}"><div class="flip" id="flip"><div class="front">🌸</div><div class="back">${imgTag(c)}</div></div></div>
            <div style="text-align:center" class="r${c.r}"><div class="eyebrow rcol">${remoji(c.r)} ${esc(c.rt)}</div><h2 class="h1" style="margin:0">${esc(c.n)}</h2><p class="mut">${esc(c.s)} · #${esc(c.id)}</p>${c.new ? '<span class="pill">✨ NEW CARD</span>' : `<span class="pill">Duplicate · now ×${c.own}</span>`}</div>
            <button class="btn full" id="fxok" style="max-width:260px">Continue</button>`;
          setTimeout(() => { const f = $("#flip"); f && f.classList.add("on"); notifyHaptic("success"); }, 250);
        } else {
          fx.innerHTML = `<h2 class="h1">Summon results</h2><div class="multi">${pulls.map((c, i) => cardHtml(c, { i })).join("")}</div><button class="btn full" id="fxok" style="max-width:260px">Continue</button>`;
          notifyHaptic("success");
        }
        $("#fxok").onclick = finish;
      }, 1500);
    });
  }

  /* ---------- PROFILE ---------- */
  LOADERS.profile = async () => {
    const root = $("#v-profile");
    const d = await safe(() => api("profile"));
    if (!d) return;
    setWallet(d.user);
    const u = d.user, tu = (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) || {}, st = d.stat || {};
    root.innerHTML = `<div class="hero"><div class="row">${tu.photo_url ? `<img class="av" src="${esc(tu.photo_url)}" alt="">` : `<img class="av" src="/assets/logo.svg" alt="">`}
      <div class="grow"><h1>${esc([tu.first_name, tu.last_name].filter(Boolean).join(" ") || "Tomo friend")}</h1><p style="color:#e7dcff">${tu.username ? "@" + esc(tu.username) : "No username"} · ID <code>${esc(u.id)}</code></p><span class="pill">Level ${u.level}</span></div></div></div>
      <div class="stats"><div class="stat"><small>Coins</small><b>🪙 ${fmt(u.coins)}</b></div><div class="stat"><small>Crystals</small><b>💎 ${fmt(u.crystals)}</b></div>
        <div class="stat"><small>Unique characters</small><b>${fmt(u.unique)}</b></div><div class="stat"><small>Total copies</small><b>${fmt(u.copies)}</b></div></div>
      <div class="panel"><div class="eyebrow">Statistics</div><dl class="kv">
        <dt>Completion</dt><dd>${u.completion}%</dd><dt>Best rarity</dt><dd class="rcol r${d.best_rarity}">${d.best_rarity ? remoji(d.best_rarity) + " " + esc(rname(d.best_rarity)) : "—"}</dd>
        <dt>Mini App summons</dt><dd>${fmt(st.summons)}</dd><dt>Shop purchases</dt><dd>${fmt(st.buys)}</dd><dt>Market sales</dt><dd>${fmt(st.market_sold)}</dd><dt>Mines wins / played</dt><dd>${fmt(st.mines_wins)} / ${fmt(st.mines_played)}</dd></dl></div>
      <div class="panel"><div class="eyebrow">Achievements</div>${d.achievements.map((a) => `<div class="ach ${a.done ? "done" : "lock"}"><div class="ico">${a.done ? "🏆" : "🔒"}</div><div class="grow"><b>${esc(a.title)}</b><div class="mut sm">${esc(a.desc)}</div><div class="bar"><i style="width:${Math.round((a.cur / a.goal) * 100)}%"></i></div></div><span class="sm mut">${a.cur}/${a.goal}</span></div>`).join("")}</div>
      ${u.art ? `<button class="btn alt full" data-go="admin">🛠️ Admin panel</button>` : ""}`;
  };

  /* ---------- ADMIN (permissions come from the bot: owner/admins/art team) ---------- */
  function adminCardDialog(c) {
    const isAdmin = S.me && S.me.admin;
    openSheet(`<h2 class="h1">Admin · ${esc(c.n)}</h2><p class="sub">#${esc(c.id)}</p>
      <label class="mut sm">Picture URL (public https, e.g. GitHub + jsDelivr)</label>
      <input class="input" id="au" placeholder="https://cdn.jsdelivr.net/gh/user/repo@main/img/${esc(c.id)}.jpg"><button class="btn full" id="aus" style="margin:8px 0 14px">Save picture</button>
      ${isAdmin ? `<label class="mut sm">Shop price in coins (0 = default)</label><input class="input" id="ap" type="number" min="0" value="${c.price}"><button class="btn full" id="aps" style="margin:8px 0">Save price</button>` : ""}
      <button class="btn alt full" data-close>Close</button>`, (sh) => {
      $("#aus", sh).onclick = async () => { const r = await safe(() => api("admin_img", { id: c.id, url: $("#au", sh).value.trim() })); if (r) { toast("Picture saved.", "ok"); closeSheet(); refreshCurrent(); } };
      const ps = $("#aps", sh); if (ps) ps.onclick = async () => { const r = await safe(() => api("admin_price", { id: c.id, price: Number($("#ap", sh).value) })); if (r) { toast("Price saved: 🪙 " + fmt(r.price), "ok"); closeSheet(); refreshCurrent(); } };
    });
  }
  LOADERS.admin = async () => {
    const root = $("#v-admin");
    const d = await safe(() => api("admin_overview"));
    if (!d) { root.innerHTML = `<div class="empty">Admins only.</div>`; return; }
    const sw = (k, t) => `<label class="switch"><span>${t}</span><input type="checkbox" data-cfg="${k}" ${d.cfg[k] ? "checked" : ""} ${d.is_admin ? "" : "disabled"}></label>`;
    root.innerHTML = `<div class="eyebrow">Management</div><h1 class="h1">Admin</h1>
      <div class="stats"><div class="stat"><small>Users</small><b>${fmt(d.users)}</b></div><div class="stat"><small>Characters</small><b>${fmt(d.cards)}</b></div><div class="stat"><small>Listings</small><b>${fmt(d.listings)}</b></div><div class="stat"><small>Custom prices</small><b>${fmt(d.custom_prices)}</b></div></div>
      <div class="panel"><div class="eyebrow">Sections</div>${sw("shop", "Shop")}${sw("market", "Marketplace")}${sw("summon", "Summon")}${sw("games", "Games")}${d.is_admin ? "" : '<p class="mut sm">Only bot admins can change switches.</p>'}</div>
      <div class="panel"><div class="eyebrow">Add a character</div><p class="mut sm">Same format as /addchar:<br><code>name | f | anime | series | rarity | quote | https-art-link</code></p>
        <input class="input" id="al" placeholder="Rem | f | anime | Re:Zero | 5 | | https://cdn.jsdelivr.net/gh/…/rem.jpg"><button class="btn full" id="ald" style="margin-top:8px">Add character</button></div>
      <div class="panel"><div class="eyebrow">Edit a character</div><p class="mut sm">Open a card in the Shop or your Harem and use “Admin tools”.</p><button class="btn alt" data-go="shop">Open Shop →</button></div>`;
    $$("[data-cfg]", root).forEach((el) => el.addEventListener("change", async () => { const r = await safe(() => api("admin_cfg", { key: el.dataset.cfg, value: el.checked })); if (r) { S.cfg = r.cfg; toast("Saved.", "ok"); } else el.checked = !el.checked; }));
    $("#ald", root).onclick = async () => { const r = await safe(() => api("admin_add", { line: $("#al", root).value })); if (r) { toast("Added #" + r.id + " (" + r.total + " total)", "ok"); $("#al", root).value = ""; } };
  };

  /* ---------- boot ---------- */
  async function boot() {
    const inTelegram = tg && tg.initData;
    const local = ["localhost", "127.0.0.1"].includes(location.hostname);
    if (!inTelegram && !local) { $("#gate").hidden = false; return; }
    go("home", false);
  }
  boot();
})();
