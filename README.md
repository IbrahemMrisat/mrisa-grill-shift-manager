# Mrisa Grill – shift & orders system

## Where everything lives

| Item | Where | Committed to Git? |
|---|---|---|
| Google service-account key (JSON) | Cloudflare secret `GOOGLE_SERVICE_ACCOUNT_JSON` | No |
| Spreadsheet ID | Cloudflare secret `SPREADSHEET_ID` | No |
| Allowed website address (CORS) | Cloudflare secret `ALLOWED_ORIGIN` | No |
| Sheet tab names | Cloudflare secrets `SHIFTS_TAB`, `ORDERS_TAB` (optional) | No |
| Worker URL for the browser | `.env` → `PUBLIC_API_BASE_URL` | No (`.env` is ignored) |
| Restaurant name | `.env` → `PUBLIC_RESTAURANT_NAME` | No |
| Menu, orders, shift data | Browser storage on the device | Not in code |

The website (`public/`) is static and fully public. Anything placed in it can be read
by anyone, so no keys or IDs go there. Only the Worker (`worker/index.js`) talks to Google,
and it reads its settings from Cloudflare secrets.

## One-time setup

1. **Google**
   - In Google Cloud Console, create a project and enable the *Google Sheets API*.
   - Create a *service account* and download a JSON key.
   - Open your spreadsheet, click *Share*, and add the service account's `client_email` as **Editor**.
   - Create two tabs named `Shifts` and `Orders` (or choose other names and set the matching secrets).
   - Copy the spreadsheet ID from its URL (the part between `/d/` and `/edit`).

2. **Deploy the Worker** (from this folder, with Node.js installed)
   ```bash
   npx wrangler login
   npx wrangler secret put GOOGLE_SERVICE_ACCOUNT_JSON   # paste the whole JSON file
   npx wrangler secret put SPREADSHEET_ID                # paste the ID
   npx wrangler secret put ALLOWED_ORIGIN                # e.g. https://mrisa-grill.pages.dev
   npx wrangler deploy
   ```
   Wrangler prints the Worker URL, e.g. `https://mrisa-grill-shift-api.<you>.workers.dev`.

3. **Configure the website**
   ```bash
   cp .env.example .env     # then set PUBLIC_API_BASE_URL to the Worker URL
   node scripts/build.mjs   # creates dist/ with config.js
   ```

4. **Deploy the website to Cloudflare Pages**
   - Create a Pages project (Direct Upload or Git).
   - Build command: `node scripts/build.mjs`  ·  Output directory: `dist`
   - In *Settings → Environment variables*, you may set `PUBLIC_API_BASE_URL` instead of using `.env`.
   - The resulting `https://<project>.pages.dev` address must equal `ALLOWED_ORIGIN` from step 2.

5. **Optional but recommended:** protect the Worker with *Cloudflare Access* (Zero Trust →
   Access → Applications) so only staff accounts can reach it. The origin check alone does not
   stop non-browser tools.

## Local testing (optional)
- `cp .dev.vars.example .dev.vars` and fill it in, then run `npx wrangler dev`.
- Never paste real keys into any file under `public/`.

## If a key is ever exposed
Create a new key for the service account in Google Cloud, run
`wrangler secret put GOOGLE_SERVICE_ACCOUNT_JSON` again, and delete the old key.

## Shift rules
- A shift runs from **18:00 to 01:00** (the next day). Orders completed in that window count.
- *End shift* asks for confirmation, shows the total, and sends it to the `Shifts` tab
  (one row per shift) and each completed order to the `Orders` tab.
- The app warns if a shift was already sent, so it is not counted twice by accident.
- A CSV backup can be downloaded from the same screen.
