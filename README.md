# Mrisa Grill – Shift & Orders Manager

A simple bilingual (Arabic / Hebrew) web app for a steak & grill restaurant: take orders, run the kitchen queue, manage the menu, and close each evening shift with a report that goes straight to Google Sheets.

**Status:** [in use at the restaurant since … / pilot with the owner]. Next changes follow the owner's feedback after the first shifts.

## Screenshots

*Test data only.*

<!-- ![Order queue](docs/screenshots/queue.png) -->
<!-- ![New order with extras](docs/screenshots/new-order.png) -->
<!-- ![Menu management](docs/screenshots/menu.png) -->
<!-- ![End-of-shift report](docs/screenshots/end-shift.png) -->

---

## The customer and the problem

A small grill restaurant was tracking orders on paper and adding up each night's sales by hand. Orders got mixed up during busy hours, and the end-of-night total took time and was easy to get wrong. The staff speak Arabic and Hebrew, and there was no budget or IT staff for a POS system.

## How I approached it

1. **Discovery:** watched how an evening shift actually runs (18:00–01:00): who takes the order, how the kitchen knows what's next, and how the owner closes the night.
2. **Scope to value:** the essentials only. Orders with extras, a kitchen queue with statuses, a menu the owner edits himself, and an end-of-shift report.
3. **Fit the users:** Arabic and Hebrew with one tap, right-to-left, works on a tablet or phone, with a confirmation before every action that's hard to undo.
4. **Use the tools they already have:** the shift report lands in a Google Sheet the owner already uses, with a CSV backup if the connection fails.
5. **Prevent costly mistakes:** a warning if a shift was already sent, so sales aren't counted twice.
6. **Secure by design:** no keys in the website. A small server-side Worker holds the Google credentials as encrypted secrets.

## Features

- **Order queue:** open, preparing, ready, delivered, plus suspend (customer cancelled) and restore
- **New order:** pick menu items; extras are included by default and can be removed per order
- **Menu:** add, edit and mark items out of stock; link extras to main dishes; import and export from Excel/CSV, with a template
- **End of shift:** confirms, shows the total and number of completed orders, then sends one row per shift and one row per order to Google Sheets; CSV backup on the same screen
- **Languages:** Arabic and Hebrew, switchable at any time

## How it works

```
Browser (static site, Cloudflare Pages)  ──HTTPS──>  Cloudflare Worker  ──>  Google Sheets API
   menu, orders, shift data                        holds secrets,             Shifts tab
   kept on the device                              checks the origin          Orders tab
```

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

## Roadmap

**From the owner's feedback**

- [ ] [Owner request 1]
- [ ] [Owner request 2]

**Planned**

- [ ] Protect the Worker with Cloudflare Access (staff accounts only)
- [ ] Sync orders across devices (today they live on one device)

## Tech stack

HTML, CSS and vanilla JavaScript · Cloudflare Pages + Workers · Google Sheets API (service account) · Node.js build script

```
public/index.html     The app (UI, orders, menu, shift report)
worker/index.js       API: receives the shift report and writes it to Google Sheets
scripts/build.mjs     Builds dist/ and writes only PUBLIC_* values into the browser config
wrangler.toml         Worker config (no secrets)
.env.example          Public website settings
.dev.vars.example     Worker settings for local testing
```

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

## License

All rights reserved. Contact the author before reuse.
