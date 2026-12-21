# Deck-It website at the live address

Make the Deck-It website open at the live address: https://mobile-sync-62.emergent.host/api/web/
It uses the same server, accounts, saved builds, teams and prices as the phone app.

## Who it's for
- Deck builders, Leaders and Members who want the big-screen planner, blueprints and quotes on a computer.
- The admin, for requests, users and promo codes.

## Core features and experience
- **Live addresses:**
  - Phone app (Expo Go QR page): https://mobile-sync-62.emergent.host
  - Website: https://mobile-sync-62.emergent.host/api/web/
- **Everything on the website at that address:**
  - Pages: login, sign-up and password reset; planner with live drawing; colors; blueprint with PDF export; saved builds; team; pricing; calculators; admin; account and subscription.
  - **Card checkout:** $9.99/month card checkout through Stripe returns to the live website after payment.
  - **One account everywhere:** the same login works on phone and web, and builds saved on one show up on the other.
- **Deep links keep working:** links like `/api/web/planner` or `/api/web/blueprint?...` open directly and survive a page refresh.

## User flow
1. Open https://mobile-sync-62.emergent.host/api/web/ and log in with an existing Deck-It account (or create one).
2. Plan a deck, pick colors, open the blueprint, then save it or export a PDF.
3. A Leader or Member without a subscription subscribes by card. A phone subscriber already has access, once their updated phone app has reported the subscription.

## UI/UX feel
- Same as the preview: a desktop layout with a deep-green side menu, mint background, white cards, and the drawings on white sheets.
- The menu collapses to a ☰ button on small screens.

## Implementation phases
- **Phase 1 (MVP, built now): website live at /api/web**
  - The finished website ships with every deploy, so the live address never shows "website isn't built yet".
  - After redeploying, check that the main pages, login and checkout return work at the live address.
  - Tell you the final addresses.
- **Phase 2:** confirm phone subscriptions straight from the App Store and Google Play using a RevenueCat webhook. Set the phone price to $9.99 once RevenueCat is connected.
- **Phase 3:** optional own web address (for example a domain you buy) pointing at the same website.

## Assumptions
- The website stays at the `/api/web/` path rather than at the root address. The root address keeps serving the phone app's Expo Go QR page.
- A redeploy is needed for the live address to pick up the website. You start it with the Deploy button.
- Live payments stay in Stripe test mode until you claim the Stripe account. After that, real cards are charged.
- The live database is the one the phone app already uses, so no database link from you is needed for this setup.
