# Deck-It website

A separate website for Deck-It, built for desktop. **It is fully separate from the phone app**: its own server copy, its own database,
its own accounts, teams, saved builds, prices and card subscriptions. Nothing is shared with the phone app's data.

```
web/
  backend/   website server (FastAPI copy of the phone server + web_payments.py for Stripe)
  src/       website (React 19 + Vite + react-router)
  src/shared deck engine copied from ../frontend/src by `yarn sync` (don't edit by hand)
  dist/      built website
```

## Website server (web/backend)
Settings (environment variables):
- `WEB_MONGO_URL` / `WEB_DB_NAME` - the website's own database. When either is set, collections use plain names (users, builds, ...).
- If neither is set (preview and Emergent deploy, which allow one database per app), the website uses the `DB_NAME` database
  but every collection is prefixed `web_` (web_users, web_builds, ...), so it still shares no data with the phone app.
  `WEB_COLLECTION_PREFIX` changes the prefix.
- `WEB_JWT_SECRET_KEY` - sign-in key (default: derived from `JWT_SECRET_KEY`, so phone logins never work on the web)
- `ADMIN_USERNAME`, `ADMIN_PASSWORD` - admin account, created in the website database on start-up
- `JWT_ALGORITHM`, `JWT_EXPIRE_MINUTES`, `PROMO_CODES`, `EMERGENT_EMAIL_KEY`, `EMAIL_FROM_NAME`, `STRIPE_*`, optional `WEB_APP_HOSTS`

Run it on its own: `cd web/backend && pip install -r requirements.txt && uvicorn server:app --host 0.0.0.0 --port 8001`
(routes are under `/api/...`; it also serves `../dist` at `/api/web/`).

In this preview it is mounted inside the phone server at `/api/site` (same process, its own `web_*` collections),
and the website is served at `/api/web/`. Stripe's webhook (`/api/stripe/webhook`) is forwarded to it.

## Website build
```
yarn install
yarn build          # sync deck engine + type-check + build to dist/
```
Hosting on its own domain: `BASE_PATH=/ VITE_API_URL=https://<website server> yarn build`, upload `dist/` with
single-page-app fallback to `index.html`, and set `WEB_APP_HOSTS=<website host>` on the website server.

## Payments
Stripe Checkout subscription, $9.99/month (`backend/web_payments.py`). Manage, cancel or resume it on the Account page, plus the Stripe billing portal.

## Publishing
`yarn build` also copies `dist/` to `site/` (`dist/` is left out of publishing, `site/` is published). Both servers serve `site/` (fallback `dist/`) at `/api/web/`. **Run `yarn build` after any website change, before republishing.**
