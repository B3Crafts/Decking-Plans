# Fix: the live Deck-It website shows "Website isn't built yet"

The Deck-It website is a desktop deck planner with its own accounts, saved builds, teams, pricing, PDF blueprints and $9.99/month card subscription. It works in the preview, but the live address https://mobile-sync-62.emergent.host/api/web/ shows only a "Website isn't built yet" placeholder.

## Who it's for
Deck builders and their crews who plan decks on a computer, plus the owner who runs the website's admin tools (requests, users, promo codes).

## What's wrong
- The live server is running and the website's server code reached production. Only the finished website pages are missing.
- When the website is built, its pages go into a "built files" folder. The project is set up to leave every built-files folder out of publishing, so that folder never reached the live server.
- With no pages to send, the live server shows its placeholder message.
- The phone app is not affected.

## Core features and experience (after the fix)
- **The live address loads the full website:** https://mobile-sync-62.emergent.host/api/web/ opens the same sign-in, planner, colors, blueprint, saved builds, team, pricing, calculators, admin and account pages as the preview.
- **Links keep working:** opening or refreshing any deeper website link (for example /api/web/planner) loads that page, not an error.
- **Live accounts start empty:** the live website has its own accounts, separate from both the phone app and the preview. The admin account is created automatically with the same username and password as the phone admin. Test accounts from the preview don't exist there.
- **Card checkout runs in test mode:** checkout on the live site goes to Stripe's test mode until the Stripe account is claimed.

## User flow
1. Open https://mobile-sync-62.emergent.host/api/web/ and see the Deck-It sign-in page.
2. Sign in as admin, or create a new Leader, Member or Guest account.
3. Plan a deck, pick colors, open the blueprint, save it and export a PDF, the same as in the preview.

## UI/UX feel
Unchanged. The same desktop layout as the preview: green sidebar, planner form beside a live drawing, large blueprint view.

## Implementation phases
- **Phase 1 (MVP, built now):** make the finished website pages part of what gets published.
  - A copy of the built website is kept in a folder that isn't left out of publishing.
  - Every website rebuild refreshes that copy, so later website changes also reach the live site.
  - The live server reads pages from that copy.
  - Then republish and confirm the live address loads the sign-in page.
- **Phase 2:** host the website on its own address (for example decks.yourdomain.com) instead of /api/web on the app's address.
- **Phase 3:** switch card payments from Stripe test mode to real payments after the Stripe account is claimed.

## Assumptions
- The address the website is meant to live at stays https://mobile-sync-62.emergent.host/api/web/.
- No website features, prices or looks change in this fix.
- The live website keeps its own separate accounts and data (web_ collections in the app's single database), as agreed earlier. Nothing is copied from the preview.
- The live admin uses the same username and password as the phone app's admin.
- Republishing is needed for the fix to go live. The Republish button appears after the change.
