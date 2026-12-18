# Deck-It website

A separate website for Deck-It, built for desktop. It uses the same backend, accounts, teams, saved builds and prices as the phone app.

- Stack: React 19 + Vite + react-router. Calls the FastAPI backend under `/api`.
- Deck engine (deck math, drawings, elevations, pricing, Trex/TimberTech catalog, PDF blueprint HTML, legal text) is copied from
  `../frontend/src` into `src/shared` by `yarn sync`. **Don't edit `src/shared` by hand.** Change the phone app's file, then run `yarn sync` (or `yarn build`, which syncs first).

## Run / build
```
yarn install
yarn build          # sync + type-check + build to dist/
```
In the preview, the backend serves `dist/` at `/api/web/`.

## Hosting on its own domain
```
BASE_PATH=/ VITE_API_URL=https://<backend host> yarn build
```
Upload `dist/` to any static host with "single-page app" fallback to `index.html`. On the backend, set `WEB_APP_HOSTS=<website host>` so Stripe checkout can return to it.
If you host a separate copy of the backend for the website, set its `MONGO_URL` to the same database as the phone app so accounts and builds are shared.

## Payments
- Web: Stripe Checkout subscription, $9.99/month (`backend/payments.py`), manage, cancel or resume on the Account page, plus the Stripe billing portal.
- Phone subscribers: the phone app reports its store entitlement (`POST /api/auth/mobile-subscription`). Optional store-verified status: add a RevenueCat webhook to `https://<backend>/api/revenuecat/webhook` with the Authorization header = backend env `RC_WEBHOOK_AUTH`.
