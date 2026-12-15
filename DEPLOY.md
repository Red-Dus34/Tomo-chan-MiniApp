# Deploy guide — Cloudflare Pages (free)

## Project layout (this is what Cloudflare expects)

```
repo root/
├─ public/                     ← the website (build output directory)
│  ├─ index.html  style.css  script.js
│  ├─ assets/logo.svg
│  ├─ _headers                 ← security headers
│  └─ _routes.json             ← only /api/* runs the Function
├─ functions/
│  └─ api/[[path]].js          ← Pages Function, serves /api/*  (must be at the repo ROOT, not inside public/)
├─ src/auth.js                 ← helpers imported by the Function
├─ tbc/                        ← bot commands (already installed on your bot; NOT published)
├─ tests/                      ← tests (NOT published)
├─ wrangler.toml               ← Pages config: pages_build_output_dir = "./public"
└─ package.json  .dev.vars.example  .gitignore  README.md  DEPLOY.md
```

## The error you saw — and why
`Missing entry-point to Worker script or to assets directory` comes from **`npx wrangler deploy`**.
That command is for *Workers*; it looks for a `main` script or an `[assets]` folder, and a Pages project has neither.
A Pages project must **not** have a deploy command. Two ways to be correct:

**A. Real Pages project (recommended)** — Workers & Pages → **Create application → Pages tab → "Import an existing Git repository"**.
There is no "Deploy command" field in this flow.

**B. You already created a *Workers* project (the page shows a "Deploy command" box)** — either delete it and do A,
or set **Deploy command** to exactly:
`npx wrangler pages deploy public --project-name=tomo-chan-miniapp`
and **Build command** empty. (Never `npx wrangler deploy`.) Create the Pages project once first so the name exists:
`npx wrangler pages project create tomo-chan-miniapp --production-branch=main`.

## Step 1 — GitHub
Unzip, create a repo (private is fine) and upload **everything** so that `public/`, `functions/`, `src/` and `wrangler.toml` are at the repo root (not inside an extra folder).

## Step 2 — Create the Pages project (path A)
| Setting | Value |
|---|---|
| Framework preset | **None** |
| Build command | *(leave empty)* |
| Build output directory | **`public`** |
| Root directory | *(leave empty)* |
Click **Save and Deploy**. Cloudflare detects `functions/` automatically. You get `https://<name>.pages.dev`.

## Step 3 — Connect the bot (Telegram, private chat with the bot owner account)
1. `/miniapp secret <random text, 16+ characters>` → the bot deletes your message and replies with the **webhook URL**.
2. `/miniapp url https://<name>.pages.dev`

## Step 4 — Add the three secrets
Pages project → **Settings → Variables and Secrets → Add** → type **Secret**, environment **Production** (add to Preview too if you use it):

| Name | Value |
|---|---|
| `BOT_TOKEN` | token of @TomoChanWaifuBot (BotFather → /mybots → API Token) |
| `TBC_WEBHOOK_URL` | URL printed in Step 3 |
| `MINIAPP_SECRET` | the same text you used in `/miniapp secret` |

Then **Deployments → latest → ⋯ → Retry deployment** (secrets only apply to new deployments).
They are read as `env.BOT_TOKEN` etc. inside the Function and are never in the repo or the browser.

## Step 5 — Check
1. `https://<name>.pages.dev/api/health` → `{"ok":true,"configured":true,"missing":[]}`. If `missing` lists names, add them and redeploy.
2. `https://<name>.pages.dev/` in a normal browser shows "Open inside Telegram" (correct — it needs Telegram).
3. In the bot: `/miniapp` → **🌸 Open Tomo-chan**. Home must show your real coins/collection.
4. Optional: `/miniapp menu` adds a permanent menu button.

## Command-line alternative (instead of GitHub)
```
npm i -g wrangler
wrangler login
wrangler pages project create tomo-chan-miniapp --production-branch=main
wrangler pages deploy public --project-name=tomo-chan-miniapp
wrangler pages secret put BOT_TOKEN        --project-name=tomo-chan-miniapp
wrangler pages secret put TBC_WEBHOOK_URL  --project-name=tomo-chan-miniapp
wrangler pages secret put MINIAPP_SECRET   --project-name=tomo-chan-miniapp
```
Run these from the repo root (so `functions/` is picked up). Drag-and-drop upload in the dashboard does **not** include `functions/`.

## Troubleshooting
| Symptom | Fix |
|---|---|
| Same "Missing entry-point" error | A Deploy command is set to `wrangler deploy` → remove it / use path A or B above |
| `/api/health` is 404 | `functions/` isn't at the repo root, or the project was created by drag-and-drop |
| `/api/health` says `missing` | add the secret(s), then retry deployment |
| App says "Open this app from inside Telegram" | open it from the bot's button, not a browser |
| App loads but Home fails | check the bot's Errors tab for `/miniapi`, and that `/miniapp status` shows Secret ✅ and the same secret is in Cloudflare |
| Pictures missing | card needs a direct image URL (jsDelivr) or a Telegram photo; set it in Admin → card → Picture URL |

## Local checks
`npm test` (backend + deployment-layout checks) · `npm run dev:mock` (offline preview at http://localhost:8787) · `npm run dev` (real Functions locally; copy `.dev.vars.example` to `.dev.vars`).
