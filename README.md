# 🌸 Tomo-chan Mini App

A Telegram Mini App for **@TomoChanWaifuBot** — an *expansion* of your existing Telebot Creator bot, not a new bot.
Home · Harem · Shop · Marketplace · Games · Mines · Summon · Profile · Admin.

```
Telegram ──opens──▶ Cloudflare Pages (index.html, style.css, script.js, assets/)
                         │  fetch /api/*  + signed initData header
                         ▼
        Cloudflare Pages Function  functions/api/[[path]].js
          • verifies initData with BOT_TOKEN (HMAC, server side only)
          • forwards  {verified uid, action}  to the bot webhook
          • proxies Telegram-hosted card pictures (token stays secret)
                         │  POST JSON + shared secret
                         ▼
        Your bot  @TomoChanWaifuBot  →  command /miniapi  (tbc/miniapi.tpy)
          • uses the bot's OWN helpers + data: chars, coins, crystals, xp, collection, admins
          • every purchase / summon / listing / reward is validated here
```

**There is no second database.** Characters, users, coins, collections and admin rights all stay inside the bot.
Cloudflare stores nothing, so nothing can drift out of sync, and no persistent hosting is needed.

## What reuses what

| Mini App | Existing bot feature reused |
|---|---|
| Characters, rarity (14 tiers), series, IDs, art | Bot data `chars` (+ `load_chars`, `rtag`, `char_cid`) |
| Harem / ownership | User data `collection` (+ `col_map`, `give_card`, `take_card`, `own_of`) |
| Currency | **Coins 🪙** (summons, deals) and **Crystals 💎** — the bot has no "Gems"; see note below |
| Summon | `SUMMON_COST`, `roll_rarity()` (your `/setodds` odds), `pool_by_rarity`, `rand_char` |
| Shop price | `MODE_COST[rarity] × 2` — same price your /marketplace daily deals start from; override per card in Admin |
| Level / XP | `xp`, `LEVEL_XP`, `add_xp_to` |
| Admin | `is_bot_admin` (owner + /admins) for switches & prices; `is_art_helper` (art team) for adding cards / pictures — same rule as `/addchar`, `/setimage` |
| Users list | Bot data `users` |

New data (separate keys, existing keys are never overwritten): `mini_cfg`, `mini_prices`, `mini_market`, `mini_seq`, `miniapp_secret`, `miniapp_url` (bot) and `mini_hist`, `mini_mines`, `mini_mines_day`, `mini_stat` (per user).

> **About "Gems":** your bot's currencies are Coins and Crystals. The app shows both, and spends **Coins** (the currency your own summons/market use). Crystals are displayed and untouched. If you'd rather spend Crystals, change `price_of()` and the `take_coins` calls in `tbc/miniapi.tpy`.

## Sections

* **Home** – profile, level bar, coins/crystals, collected count, completion %, recent cards, quick links.
* **Harem** – your cards with image, name, series, ID, rarity; search, rarity filter, 7 sorts, paging, detail sheet.
* **Shop** – every card with artwork, rarity, coin price, Buy (price and funds checked in the bot).
* **Marketplace** – player listings, search / filter / sort, seller name, buy, *My listings*, cancel. Listing **escrows** the card (it leaves the harem until sold/cancelled); 5 % fee; max 15 listings; admins can remove listings.
* **Summon** – ×1 / ×10, charge animation, flip reveal, rarity glow, NEW/duplicate, history.
* **Games** – registry in `script.js` (`GAMES`) so adding a game = one entry + one view. Ships with **Mines** and **Tomo Memory** (practice only, no rewards).
* **Mines** – free 5×5 minesweeper-style puzzle. **No betting, no cash-out.** Board lives on the server (bombs placed on first tap, first tile always safe). Clearing it pays 50 coins, max 3 rewarded wins/day.
* **Profile** – Telegram photo, username, ID, balances, stats, 10 achievements, rarity breakdown.
* **Admin** – (Profile → Admin panel, art team / admins only) overview, section on/off switches, add character (same line format as `/addchar`), set picture URL, set shop price, remove listings.

## Card pictures

* Public HTTPS links (GitHub + jsDelivr, e.g. `https://cdn.jsdelivr.net/gh/USER/REPO@main/img/rem.jpg`) are used directly.
* Pictures you already uploaded to the bot as Telegram photos (file ids) are shown through `/api/img/<file_id>`, a cached proxy in the Pages Function — the bot token never reaches the browser.
* Links to *pages* (e.g. `ibb.co/abc`) that aren't direct image files can't be shown in a browser; those cards get a coloured placeholder until a direct link is set (Admin → card → Picture URL).

## Security

* `initData` is verified server-side (HMAC-SHA256 with the bot token, 24 h max age). The user id the bot acts on comes **only** from that verified data; any `uid`, `k` or action the browser tries to send is overwritten.
* The bot token lives only in Cloudflare secrets. The browser never sees it, the webhook URL or the shared secret.
* `/miniapi` refuses anything without the shared secret, and does nothing if run from chat.
* All money/ownership rules are in the bot, never in the browser. Marketplace listings are removed *before* payout, so a listing can't be bought twice.
* CSP + security headers in `_headers`.

## Known limits (honest list)

* Telebot Creator can't do database transactions. Two people buying the *same* listing in the same instant is guarded (listing deleted first) but not locked; a simultaneous double-spend of one balance across two devices is theoretically possible. Fine for a community bot; for high stakes you'd need a real DB.
* The Mini App's own daily-limited rewards are small and capped (Mines only).
* `libs.Webhook.getUrlFor("/miniapi")` is how the bot builds the URL; your own `/miniapp status` prints the exact one to use.

## Files

```
public/                       the website (Cloudflare "build output directory")
  index.html  style.css  script.js  assets/logo.svg  _headers  _routes.json
functions/api/[[path]].js     Cloudflare Pages Function for /api/* (initData check, bot bridge, image proxy)
src/auth.js                   helpers used by the Function
tbc/miniapi.tpy               bot command: Mini App API  (already installed on your bot)
tbc/miniapp.tpy               bot command: /miniapp open button + owner setup (already installed)
wrangler.toml                 Pages config (pages_build_output_dir = "./public")
package.json  .dev.vars.example  .gitignore
tests/                        function.test.mjs, deploy-check.test.mjs (npm test), dev-server.mjs, tpy_harness.py
DEPLOY.md                     exact launch steps + troubleshooting
```
