# RevenueCat — integrated (June 2026)
Memory for interacting with the user's RevenueCat account via the integration proxy.

## Identifiers (from /setup)
- rc_project_id: proj90e97470
- apple_app_id: app6071616ba6
- play_app_id: appbcfc5bb1be
- bundle_id / package: com.emergent.planmydeck.rgioh8
- entitlement_lookup_key: pro
- offering_lookup_key: default
- Packages:
  - $rc_monthly -> prodcececf4dc5   ($5.00 / P1M, trial: none)
  - $rc_annual  -> REMOVED (user wants monthly only)
- Dashboard: https://app.revenuecat.com/projects/proj90e97470

## App rules
- Leaders/Members with approved full access must hold `pro` to use full features; else they drop to guest features (client-side gate).
- Exempt (no fee): admin, and accounts that used a promo code (backend exposes `fee_exempt` on /auth/me).
- RevenueCat app user id = `deckit_<uid>` (uid = stable per-account id from backend; usernames can be reused after deletion). Purchases.logIn in src/session.tsx.
- Test Store product pro.monthly is stuck at $9.99: proxy upsert to $5.00 doesn't change it and it can't be deleted (has transactions). Real price comes from the App Store / Play products the user creates ($5). User can edit the Test Store price in the RevenueCat dashboard.

## Status check (project_state below project_created -> re-fetch playbook)
curl -sS -H "$AUTH" "$INTEGRATION_PROXY_URL/internal/revenuecat/projects/<job_id>/status"

## Later updates (integration proxy ONLY — never RevenueCat REST API)
- Upsert price/package: POST $INTEGRATION_PROXY_URL/internal/revenuecat/projects/<job_id>/products
  body: {"products":[{"package":"$rc_monthly","price":5.00,"currency":"USD","period":"P1M","prices":[{"amount_micros":5000000,"currency":"USD"}]}]}
- Remove package: DELETE .../products/%24rc_monthly
- Recover identifiers / repopulate .env: re-run idempotent /setup.

## Taking purchases LIVE (user does these)
1. Upload store credentials to RevenueCat dashboard (App Store Connect in-app purchase key + API key; Google Play service-account JSON).
2. Set up payment profiles in App Store Connect and Play Console.
3. Create matching subscription products in App Store Connect / Google Play with the SAME product IDs as the RevenueCat dashboard.
4. Release build, test via TestFlight / Play internal testing, submit for review.
All steps are in the FAQ section of the payments panel.
