# Deck-It website on its own domain

The Deck-It desktop website (planner, colors, blueprints, saved builds, teams, pricing, admin, $9.99/month card checkout) moves out of the phone app's project and into its own Emergent web project, opened at the main domain itself (for example yourdomain.com).
Its existing accounts and builds come along, and the old copy on the phone app's address is removed once the new site is live.

## Who it's for
- The owner, who wants the website at a professional address of their own.
- Deck builders and their crews, who use the website on a computer and shouldn't lose their logins, saved builds, teams or prices.

## Why it moves to its own project
- Custom domains are not available on phone-app (Expo) deployments, so the website can't get its own domain at https://mobile-sync-62.emergent.host/api/web/.
- A separate Emergent web project can have one custom domain and gets its own database, which matches the website being a separate entity.
- The phone app stays where it is and is not affected.

## Core features and experience
- **Website at the main domain:** yourdomain.com (and www.yourdomain.com, redirected) opens the Deck-It sign-in page directly. Deeper links such as yourdomain.com/planner open the right page, even after a refresh.
- **Everything works as today:** sign-in, planner with live drawing, colors, blueprint and PDF export, saved builds with drawings, teams and invites, pricing and quotes, calculators, admin tools, account page.
- **Existing users carry over:**
  - Accounts move with the same usernames and passwords.
  - Saved builds, teams, pending invites, team prices and markups, promo codes and access requests also move.
  - Everyone signs in once more after the move.
- **Data hand-off:**
  - The admin gets a "Download website data" button on the current live website, which saves one file.
  - On the new website, the admin uploads that file once with "Import website data".
  - Phone-app data is never included.
- **Card checkout:** $9.99/month checkout works on the new site and returns to the new address.
- **Old address retired:** after the new site is live, the phone app's address shows a short note with the new address instead of the website.

## User flow
1. **Phase 1 (built now):** this project prepares a web-only copy of the website, plus the data download button. The owner republishes the phone app and downloads the website data file from the live admin page.
2. **New web project:**
   - The owner uses "Save to GitHub" (needs a Standard or higher plan).
   - On the Emergent home page they choose + → "Import from GitHub", pick the repository and branch, and ask for the Deck-It website as a web (not mobile) app built from the web-only folder.
3. **Deploy:** the owner clicks Publish in the new project. It gets a free your-app.emergent.host address. Deployment costs 50 credits per month and takes about 10–15 minutes.
4. **Import:** signed in as admin on the new website, the owner uploads the data file. Accounts, builds and teams appear.
5. **Domain:**
   - The owner opens Manage Publishes → Domain.
   - To buy, they use "Buy your domain" there. Subscribers' domains attach automatically, and free-tier buyers then use Auto-link. They can also buy at any registrar.
   - To link, they enter yourdomain.com and choose "Auto-link Domain", which sets up DNS through the registrar.
   - If Auto-link isn't supported, they use "Link Manually" and add these records:
     - A @ 162.159.142.117
     - A @ 172.66.2.113
     - CNAME www → yourdomain.com
   - They remove any other root A records. On Cloudflare, the records are set to "DNS only".
6. **Verify:** Auto-link usually finishes in 2–5 minutes, and manual DNS usually takes 5–15 minutes (rarely up to 48 hours). "Check Status" turns green "Verified" when the domain is live. SSL is automatic.
7. **Clean-up:** back in this project, the old /api/web website is replaced by the note and the phone app is republished.

## UI/UX feel
Unchanged: green sidebar, planner beside a live drawing, large blueprint view, Home tiles with icons and badges. Only the address changes.

## Implementation phases
- **Phase 1 (MVP, built now in this project):**
  - A web-only folder of the website (pages plus its own server) that runs at the root of its own address with its own database. It is laid out so a new Emergent project sets it up as a web app, not a phone app.
  - An admin-only "Download website data" on the current website, and "Import website data" in the web-only copy.
  - A step-by-step guide for the owner covering GitHub, the new project, deploying, importing, and buying and linking the domain, with the DNS records above.
- **Phase 2:**
  - The new web project is set up, deployed and imported, and the custom domain is linked and verified.
  - Then /api/web on the phone app's address is replaced by the note with the new address, and the phone app is republished.
- **Phase 3:** card payments switch from Stripe test mode to real payments in the new project, after its Stripe account is claimed.

## Assumptions
- The owner decides whether to buy the domain inside Emergent or at a registrar. Prices depend on the name and extension.
- "Save to GitHub" and the domain tab may need a paid Emergent plan. Each deployed project costs 50 credits per month.
- The new project is started from the web-only folder, so it is not mistaken for a phone app, which would block custom domains again.
- www.yourdomain.com redirects to yourdomain.com, which is Emergent's default.
- Card subscriptions on the current website are test-mode only and do not carry over. Paying users subscribe again. Promo-code and admin accounts keep full access.
- The admin keeps the same username and password.
- Passwords move only as scrambled values. The data file is admin-only and should be deleted after import.
- Sign-ups on the old address after the download are not moved, so the download happens right before switching over.
- The phone app's features, data and address do not change. No website features, prices or looks change.
