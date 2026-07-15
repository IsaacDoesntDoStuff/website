# Roblox Clothing Overlay (Netlify)

A small site: paste a Roblox clothing ID or catalog URL, it fetches the item's image server-side and
overlays your `template.png`, then lets you preview/download the result.

## Structure

- `public/index.html` — the frontend (static, no build step)
- `netlify/functions/clothing.js` — serverless function that talks to Roblox and does the image compositing
- `netlify/functions/assets/template.png` — **you need to add this** (585x559, matching the Roblox clothing template)
- `netlify.toml` — tells Netlify where the site and functions live
- `package.json` — pulls in `jimp` (pure-JS image library, no native binaries, so it works reliably on Netlify's Lambda-based functions)

## Before deploying

Add your `template.png` at:
```
netlify/functions/assets/template.png
```
It must ship inside the functions directory (not `public/`) so the serverless function can read it directly
from disk at request time. If it's missing, the function still works — it just returns the image without an
overlay and logs a warning.

## Deploy options

**Option A — Netlify CLI (fastest)**
```
npm install -g netlify-cli
cd roblox-clothing-overlay
netlify deploy --prod
```

**Option B — Git**
Push this folder to a GitHub repo, then on netlify.com: "Add new site" → "Import an existing project" →
pick the repo. Netlify auto-detects `netlify.toml` and deploys on every push.

**Option C — Drag and drop**
Zip the folder and drag it onto https://app.netlify.com/drop. Quickest for a one-off, but you'll need to
re-drag it for every update.

## Local testing

```
npm install
netlify dev
```
This runs the function locally (via `netlify-cli`) at `http://localhost:8888` with the same routing as production.

## Notes

- The function validates the ID against a strict digits-only pattern before making any request, so there's
  no path-traversal or injection surface from user input.
- All outbound requests to Roblox have a 10s timeout so a stalled request can't hang the function
  indefinitely (Netlify functions time out at 10s on the free tier anyway, 26s on paid — keep that in mind
  if Roblox is slow to respond).
- No API keys or secrets are needed — Roblox's asset/economy endpoints used here are public.
