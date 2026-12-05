# Deploy guide (free, ~15 minutes)

Already done for you on **@TomoChanWaifuBot**: the two new commands `/miniapp` and `/miniapi` are installed. Nothing existing was changed.

> ⚠️ Cloudflare's *drag-and-drop* upload does **not** run the `functions/` folder, and this app needs it
> (it verifies Telegram's signature and talks to your bot). Use **GitHub** (easiest) or **Wrangler** below.

## 1. Put the project on GitHub
1. Create a new repo (private is fine), e.g. `tomo-chan-miniapp`.
2. Upload everything from this folder (unzip first) — `index.html`, `functions/`, `assets/`, … must be at the repo **root**.

## 2. Create the Cloudflare Pages project
1. dash.cloudflare.com → **Workers & Pages → Create → Pages → Connect to Git** → pick the repo.
2. Build settings: **Framework preset: None · Build command: *(empty)* · Build output directory: `/`** (or `.`).
3. **Save and Deploy.** You get `https://<name>.pages.dev` — that's your Mini App address.

*(Wrangler alternative: `npm i -g wrangler && wrangler login && wrangler pages deploy . --project-name tomo-chan-miniapp`)*

## 3. Connect it to your bot (in Telegram, as the bot owner)
Send these to @TomoChanWaifuBot **in a private chat**:
1. `/miniapp secret <any long random text, 16+ characters>` — the bot saves it, deletes your message, and replies with the **webhook URL**.
2. `/miniapp url https://<name>.pages.dev`

## 4. Add 3 secrets in Cloudflare
Pages project → **Settings → Variables and Secrets → Add** (type **Secret**), for *Production*:

| Name | Value |
|---|---|
| `BOT_TOKEN` | the token of @TomoChanWaifuBot (from @BotFather → /mybots → API Token) |
| `TBC_WEBHOOK_URL` | the URL the bot printed in step 3 |
| `MINIAPP_SECRET` | the same text you used in `/miniapp secret` |

Then **Deployments → ⋯ → Retry deployment** (secrets apply to new deployments).
Check: open `https://<name>.pages.dev/api/health` → `{"ok":true,"configured":true,...}`.

## 5. Launch from the bot
* Send **/miniapp** → tap **🌸 Open Tomo-chan**.
* Optional: `/miniapp menu` puts a permanent "Tomo-chan" button beside the message box.
* Optional: add a button to your existing /start keyboard (one extra row in the `kb` list):
  `[{"text": "🌸 Open Mini App", "web_app": {"url": "https://<name>.pages.dev"}}],`
  (BotFather alternative: /mybots → Bot Settings → Menu Button.)

## 6. Verify
Home must show your real coins and collection (it comes straight from the bot). Try: Shop → buy a cheap card → `/harem` in the bot shows it too.
If Home says it can't load: `/api/health` (missing secrets?) and the bot's **Errors** tab (`/miniapi`).

## Adding card pictures via GitHub + jsDelivr
Upload images to a **public** repo, then use `https://cdn.jsdelivr.net/gh/<user>/<repo>@main/<path>.jpg` in the Mini App's Admin → card → *Picture URL* (or as the 7th field when adding a card). New files can take a few minutes to appear on jsDelivr.

## Local preview / tests
* `npm run dev:mock` → http://localhost:8787 (fake data, no Telegram needed)
* `npm test` → backend tests (signature check, forged data rejected, uid can't be spoofed)
* `python3 tests/tpy_harness.py <exported ~ text> tbc/miniapi.tpy` → runs the real bot helpers + the /miniapi command against fakes
