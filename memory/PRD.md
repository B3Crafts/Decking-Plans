# Deck Planner — PRD

## Original problem statement
Build a mobile app that can input deck measurements and output a diagram with material lists.

## User choices
Rectangle only · full framing + decking + hardware materials · calculate-only (no saving) · imperial ft/in · no pricing.

## Architecture
- Expo Router app, fully client-side calculation (works offline). No backend used.
- `app/index.tsx` input screen, `app/results.tsx` blueprint + material list
- `src/deck.ts` calc engine (joist sizing via span table, beams, posts ≤8ft OC, footings, decking rows +10% waste, screws, hangers, ties, etc.)
- `src/components/DeckDiagram.tsx` react-native-svg top-down plan with framing/decking layer toggle and dimensions
- Brutalist design (Archivo + JetBrains Mono, orange #FF5A00), theme in `src/theme.ts`

## Implemented (Jun 2026)
- Width/depth/height ft+in inputs, live area, validation
- Ledger vs freestanding, joist spacing 12/16/24, board 5/4x6 or 2x4, board length 12/16/20
- SVG diagram with joists, beams, posts, ledger/house, dimension lines; decking layer
- Material groups: Framing, Decking, Hardware, Footings; code warnings (guardrails >30", long spans)

## Update (Jun 2026)
- Board length picker replaced by "Board width · joists & framing" (2x8/2x10/2x12) — user picks joist size; intermediate beams auto-added when span exceeded
- Board size picker replaced by "Deck board type" (5/4 wood / composite); composite >16" OC warning; 16' stock boards
- Composite: square-edge picture frame (3 sides attached / 4 freestanding), grooved-edge field boards with hidden clips, square-edge face screws; 20' max board → breaker boards (square-edge) with doubled joists, shown in decking + framing diagram layers
- Square-edge composite (frame + breakers) uses 16'/20' stock only; grooved uses 12/16/20'
- Railing option (none / wood / aluminum) on exposed sides (3 attached, 4 freestanding), posts ≤6' OC, drawn on diagram; wood: posts, 2x6 cap, 2x4 rails, 2x2 balusters, bolts, blocking, screws; aluminum: 6' sections, posts w/ base, brackets, caps, lags, blocking
- Aluminum railing: sections 4'6"/5'6"/6'6"/7'6" (posts ≤7'6" OC, shortest section per bay); no post caps/brackets
- Footing option: concrete (footings, tubes, bags) or Diamond Pier (DP-50 heads, 4x 50" pins, pier post brackets)
- Aluminum stair posts 42"; stair rail posts + rails drawn on diagram
- Theme: Blackout (black bg, white text, red #FF2D2D accents); diagram + legend on white sheet (diagram* tokens)
- Stairs: location (front/left/right, back if freestanding), position (start/center/end), width 3/4/5'; 7.5" max riser, 10.5" tread; stringers 2x12 @16" (12" composite), treads, risers, connectors, screws, landing pad; stair railing when 4+ risers; deck railing gap at opening; drawn in diagram
- Save builds under customer name (on-device storage, src/builds.ts): SAVE/UPDATE/SAVE AS NEW sheet on results; Saved Builds screen (/saved) with search, open, delete-confirm
- L-shaped decks: main + wing (front-left/right hung from main front rim, or side-left/right on house); generalized outline edges drive railing, composite frame, breakers, stairs (any exposed edge); diagram draws polygon outline, per-section framing
- Create Account → /signup (name, email, business optional, username, password, guest/full) → POST /api/auth/register; full = pending request, guest-level until approved
- Admin ALERTS (n) header button → /notifications: list pending full-access requests, approve/deny (/api/admin/requests)
- JWT login (bbengtson admin seeded from backend .env; /api/auth/login, /api/auth/me); token in secure storage; signed-out users land on /login; LOG OUT in header
- Guest mode (src/session.tsx context): CONTINUE AS GUEST → planner with GUEST MODE badge; rectangle only, no Saved Builds, no SAVE/PDF, material list locked
- Login button → /login screen (username, password, LOGIN, CREATE ACCOUNT, CONTINUE AS GUEST) — UI only, awaiting user parameters for auth behavior
- PDF export (expo-print + expo-sharing): results PDF button → framing + decking plans, legend, specs, material list, warnings, customer name if saved/loaded; web uses print dialog. Diagram primitives shared in src/diagram.ts

## Backlog
- P1: Share/export blueprint + material list (PDF / image)
- P1: Railings & stairs materials
- P2: L-shape/multi-level, metric toggle, pricing, saved projects

## Update (June 2026)
- Fixed: extra BACK on login after signup→logout (BACK only shows in guest mode; logout replaces to /login).
- Saved builds: EDIT (prefills planner, EDITING banner, results UPDATE keeps same build) and DUPLICATE ("<name> (copy)").
- Admin page (ALERTS): REQUESTS / USERS tabs. USERS lists all non-admin accounts with status; GIVE FULL ACCESS / REMOVE FULL ACCESS.
- API: GET /api/admin/users, POST /api/admin/users/{username}/{grant|revoke} (admin only). Revoked users get access_request "revoked".
- Welcome card after sign-up (WELCOME, @username + access-specific text, GOT IT dismisses; ?welcome=1 param cleared).
- Header: LOGIN/LOG OUT, SAVED BUILDS, NOTIFICATIONS collapsed into a MENU dropdown (src/components/HeaderMenu.tsx; menu-button, badge with pending count for admin).
- Admin USERS tab: DELETE ACCOUNT with inline confirm. DELETE /api/admin/users/{username} = soft delete (deleted+disabled, username renamed to free it, deleted_username kept).
- Security: JWT carries cid (account created_at); tokens rejected if it doesn't match the current record (prevents old token reuse after username re-registration).
- One-time 'YOU NOW HAVE FULL ACCESS' banner: approve/grant sets user.notice='granted'; /auth/me returns notice; POST /api/auth/notice/ack clears it (server-side, shows once across devices). Revoke clears it.
- Login page: CONTINUE AS GUEST removed (guest access now only via a guest account from sign-up).
- Blueprint page: BACK moved to top-left; SAVE/UPDATE BUILD + EXPORT PDF in top-right MENU dropdown (full users only).
- Password reset via Emergent managed email (Resend): /forgot screen (username -> 6-digit code emailed -> new password -> auto sign-in). API POST /api/auth/forgot (generic reply, 60s rate limit, 15-min hashed code) & /api/auth/reset (max 5 attempts). backend/email_service.py; EMAIL_FROM_NAME=Deck Planner.
- Reset hardening: atomic attempt claim, failed send rolls back record (generic reply), deleting a user drops pending reset, password reset rotates token_key (old sessions signed out).
- Redesign (June 2026): 'iOS-Native Clean' per /app/design_guidelines.json — light palette (#F7F7F6 surface, white cards, forest green #2C5A48), Plus Jakarta Sans + Space Grotesk, inset-grouped cards, iOS segmented controls, pill buttons, sentence case on planner & blueprint. Other screens inherit palette/fonts only.
- Leaders & Members (June 2026): signup access guest|leader|member (both need admin approval; legacy "full" = leader; existing full users/admin act as Leaders). users.level, users.team (member's leader), users.team_invite. /auth/me returns level, team, invite.
  - Team API: GET /api/team, POST /api/team/invite {username}, DELETE /api/team/invite/{u}, DELETE /api/team/members/{u}, POST /api/team/accept|decline|leave. Member must be approved before invite; one team at a time.
  - Saved builds moved to cloud (db.builds: id, owner, customer, summary, params, saved_at). GET/POST /api/builds, PUT/DELETE /api/builds/{id}. Members see+edit+export their Leader's builds; only owner deletes. Local device builds auto-migrate on first load.
  - Screens: app/team.tsx (Menu → Team), planner invite banner, saved.tsx restyled with @leader shared tag.
  - Hardening: deleting a user moves their builds to the renamed record; one pending invite per Member; revoked members hidden from leader; accept requires leader still full; migration de-dupes.
  - Team-wide sharing: leader + all full members on a team see/edit/export every teammate's build (team_owners); only owner deletes.
- Stair landings (June 2026): any combo of top (deck height, attached at stair opening; railing gap = landing width), middle (splits risers ceil(R/2)/rest; straight or turn left/right from walker's view; needs >=3 risers), bottom (at grade). Each: width across stairs (>= stair width) x depth (>=3', turn depth >= stair width). Framed platform materials in LANDINGS group (joists, rim, posts, footings/piers, decking, hangers); bottom landing replaces concrete pad. Guards on top/mid landings >30" when railing chosen. Params lt/lm/lb ('len,depth[,turn]'). Files: src/deck.ts stairLayout/landingItems, src/components/LandingFields.tsx, src/diagram.ts, src/pdf.ts.
  - Top landing exit side (June 2026): top landing turn straight|left|right (Front / Left side / Right side, walker's view); side exit flush with outer edge, needs depth >= stair width. lt param 'len,depth,turn' (old 'len,depth' = front).
  - Landing decking (June 2026): landing boards moved from LANDINGS to DECKING group (per landing; composite = grooved field + square-edge picture frame). Diagram: decking layer draws landing board rows across the stairs (+ composite frame); framing layer draws landing joists along depth. Landing labels drawn last.
    + landing fasteners (wood screws / composite clips + frame screws) per landing in DECKING; white label backing on landings.
- Login page title changed to DECK-IT.
- App renamed Deck-It: app.json name, planner header, PDF kicker.
- Email sender name: EMAIL_FROM_NAME=Deck-It.
- Deck-It icon (June 2026): white 'D' with stair-step notch on forest green #2C5A48 (PIL-generated): assets/images icon.png, adaptive-icon.png (transparent fg, bg #2C5A48), splash-image.png (transparent, splash bg #2C5A48), favicon.png. Old images backed up in /tmp/iconbak (temporary).
- Login page shows Deck-It logo (icon.png, 72px, rounded) above title.
- PDF header shows inline-SVG Deck-It logo (64px) beside title.
- Promo codes (June 2026): PROMO_CODES in backend/.env (comma list, case-insensitive; currently KrummBoys). Signup optional promo field; valid code = tier full + approved immediately (guest+promo -> leader); invalid non-empty code -> 400 'That promo code isn't valid'. promo stored on user.
- Promo code management (June 2026): db.promo_codes {code, code_lc unique, active, created_at}; seeded from PROMO_CODES env on startup (insert-only). Signup validates against active DB codes. Admin API: GET /api/admin/promos (uses + 5 recent usernames), POST /api/admin/promos {code}, POST /api/admin/promos/{code}/on|off. No delete (turn off). UI: Notifications → PROMOS tab (src/components/PromoPanel.tsx). Users store promo + promo_lc.
- Promo codes only for Leader/Member: signup hides promo field for Guest; backend rejects guest+promo with 400.
- Guest upgrade (June 2026): POST /api/auth/upgrade {level leader|member, promo}. Allowed for access_request none/denied (revoked -> 403, pending/full -> 409). Valid promo = full+approved+notice granted instantly; else pending (admin queue uses upgrade_requested_at as date). UI: planner guest note button + menu item "Request full access" -> app/upgrade.tsx.
- Promo use limits (June 2026): promo_codes.max_uses (null = unlimited). Set on create (POST /api/admin/promos {code,max_uses}) or PUT /api/admin/promos/{code} {max_uses}. Uses = users with that promo (sign-ups + guest upgrades). At limit -> 400 'That promo code has been used up'. PromoPanel shows X / N · LEFT, USED UP badge, SET/CHANGE LIMIT.
- Promo removal (June 2026): DELETE /api/admin/promos/{code} = soft delete (deleted True, active False; hidden from list, unusable, seed won't re-add). Re-creating same code revives it (prior uses still count). UI: REMOVE CODE -> confirm KEEP/REMOVE on each card.
- Subscription (June 2026): Emergent-managed RevenueCat, $5/month ($rc_monthly, entitlement pro). Approved Leaders/Members must subscribe; admin + promo-code accounts exempt (backend PublicUser.fee_exempt). Gate client-side in src/session.tsx (full = approved && (exempt || isSubscribed)); unpaid -> guest features. RC identity = username via Purchases.logIn. Screen app/subscribe.tsx (simulated confirm modal in preview, restore). See memory/revenuecat.md.
- No admin approval (June 2026): Leader/Member signup and guest upgrade -> tier full + approved immediately; app requires subscription unless promo/admin. Startup migrates pending -> approved.
- Beam inset (June 2026): outer/front beam + its posts set 1' (BEAM_INSET_IN) back from front edge per section (not main when a front wing hangs off it; skipped if depth<36"); last joist piece = span+inset. Structural posts drawn in c.info (blue) in diagram + legend.
- Footing layout (June 2026): PDF page 2 'FOOTING LAYOUT' = buildDrawing layer 'footing' (outline, stairs/landings, dashed beam lines, numbered blue footings, red 0,0 at back-left corner) + table #/Type/X/Y via footingPoints(plan) in diagram.ts (deck posts deduped + landing corner posts, +mid-length when landing >96").
- Hung top landing (June 2026): landingHung(l) = top landing; its back edge (corners 0-1) bolts to deck rim (carriage bolts item), posts/footings only on outer edge (2, or 3 if >8'). Mid/bottom landings keep full posts.
- In-app footing view (June 2026): DeckDiagram has 3rd tab 'Footings' (diagram-layer-footing) + FootingTable (footing-table, footing-row-N); shared footingCoord() in diagram.ts.
- Legal (June 2026): draft Terms of Use + Privacy Policy text in src/legal.ts, screen app/legal.tsx (?doc=terms|privacy). Linked from subscribe screen (with auto-renew disclosure), signup footer, and planner Menu.
- Self account deletion (June 2026): POST /api/auth/delete-account {password} (403 wrong pw / admin) -> soft_delete_user(scrub=True): renamed+disabled, name/email/business/password_hash wiped, builds customer cleared + deleted flag, team links dropped. Screen app/delete-account.tsx, Menu item 'Delete account' (non-admin).
- Public legal pages (June 2026): GET /api/legal/terms and /api/legal/privacy (HTML) from backend/legal_content.json. Prod: https://plan-my-deck.emergent.host/api/legal/terms|privacy (after redeploy). Regenerate JSON after editing frontend/src/legal.ts:
  node -e 'const ts=require("/app/frontend/node_modules/typescript");const fs=require("fs");const out=ts.transpileModule(fs.readFileSync("/app/frontend/src/legal.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;const m={exports:{}};new Function("module","exports",out)(m,m.exports);fs.writeFileSync("/app/backend/legal_content.json",JSON.stringify({updated:m.exports.LEGAL_UPDATED,docs:m.exports.LEGAL},null,1))'
- Board pattern (June 2026): DeckInput.pattern straight|diagonal|herringbone (param pat). Patterned -> joistSpacing forced 12, no composite breakers, field boards = area/pitch LF x (1.15 diag | 1.20 herringbone) in 16' boards; herringbone bands ~48" alternating ±45° with seams on doubled joists (seamJoists, counted in breaker-joists item). plan.patternLines/seams drawn on decking layer.
- Patterned landings (June 2026): landingPattern(l, composite, pattern) in deck.ts = world-axis 45° lines on the deck grid (same direction as deck boards); herringbone bands (≥2) split the landing length, seams parallel to landing joists. Landing decking items by area with pattern waste; landing seam joists listed in landingItems (LANDINGS group). Diagram draws landing seams above label backing; legend seam count includes landings.
- Angled corners (June 2026): ShapeInput.corners {polyIdx: inches} (param ch 'i:in,...'); deckShape returns cornerOptions (convex, non-house, max = half shorter side) + cuts; chamfered outline with 'angle-N' edges (rails yes, stairs excluded). Field rows/breakers/pattern lines clipped by cut triangles (composite grown by frame), angleStrips frame quads, beams/joists clipped in diagram, posts moved to beam end, shoelace area, Angled rim joists + 45° skewed hangers items, clamp warning. UI: chips + DimInputs in planner (full users). Tests: tests/unit/angled_corners.test.mjs.
- Stair width warning (June 2026): calculateDeck warns 'Stairs narrowed to …' when stair edge (shortened by angled corners) < chosen width; planner shows stair-width-warning under Stair width.
- U-shape / Double Wing (shape "wrap", shown as "Double Wing") (June 2026): Shape u|wrap (SHAPE_LABEL). ShapeInput.wing2WidthIn/wing2DepthIn (params w2w,w2d). U: left front wing (wing) + right front wing (wing2), both hung off main front beam; wrap: left side wing + right side wing (main.x = ww). Section names main|wing|wing2; edge keys wing-<dir>/wing2-<dir>, labels LEFT/RIGHT WING. Planner: 4-option shape segmented + left/right wing DimInputs, validation (U gap >= 2', wrap wings shallower than main). Tests: tests/unit/u_wrap.test.mjs.
- Pay-at-signup (June 2026): users.pending_payment set at register/upgrade without promo (cleared by POST /api/auth/paid after first purchase); session.needsFirstPayment = needsPayment && user.pending_payment && no 'pro' in entitlements.all (never subscribed) -> index redirects to /subscribe (locked; 'CANCEL SIGN-UP' -> POST /api/auth/cancel-signup: upgraded guest reverts to guest, new account soft-deleted+scrubbed). Lapsed subscribers (had pro before) keep guest features.
- Product-merged pricing + Order list (Nov 2026): src/pricing.ts product(it) maps material lines to real products (lumber|2x8 x 16', screws|exterior-2.5, comp-grooved|<line>|16 ...); priceKey = product key; priceOf falls back to merged legacy 'Name|spec' prices and to no-line composite prices. Pricing page = one row per product with "Used for", red "Check price" when merged old prices differed. Results: By job / Order list toggle (orderList()); dealer PDF ORDER LIST table.
- Trex colors page (Nov 2026): app/colors.tsx between planner Generate and /results. Params dl (enhance|select|transcend), dc (board color / wood tone id), fc (border color). src/trex.ts catalog (approx hex) + finishFromParams; deck-params applyFinish prefixes composite specs "Trex <Line> (<Color>) ..." and sets plan.finish; diagram.ts finishColors paints decking layer; PDF Colors row; saveParams keeps dl/dc/fc. Composite priced per Trex line.
- Team notices (Nov 2026): Home invite banner + red badge on Teams tile for pending invite; Leaders get "Invite update" card from users.invite_replies (POST /api/auth/invite-replies/ack). Saved builds: search (name/notes/teammate), sort Newest/Oldest/Name, "My builds only" switch, prefs remembered per device, "Last saved by" (edited_by). Confirm-password on sign-up and reset.
- Supplier quote (Nov 2026): QuoteMode "supplier" = order list (like products collapsed) at cost, no markup; PDF "SUPPLIER QUOTE" table.
- Picture-frame stair treads (Nov 2026): param stf=1 -> DeckInput.stairFrame; materials "Tread frame boards" (nosing + 2 sides) + "Tread field boards"; diagram draws inner field rect per tread; planner "Tread style" Segmented (seg-stair-frame). Blocking now 16' boards (blockItem), support joists use longest joist length.
- Trex RainEscape (Nov 2026): param rx=1 -> DeckInput.rainEscape; "UNDER-DECK DRAINAGE" group (troughs 12/16 per joist bay, downspouts, 4"x50 butyl tape rolls, caulk, staples) + slope/gutter warnings; planner seg-rainescape under Footings; PDF "Under-deck" row.
- Drainage drawing (Nov 2026): Layer "drainage" in diagram.ts (troughs per bay, flow arrows, downspouts, gutter line, slope label) shown as 4th tab only when rainEscape; PDF adds UNDER-DECK DRAINAGE PLAN sheet + install note.
- Trex lines (Nov 2026): enhance/select/transcend/lineage (Transcend Lineage: Biscayne, Carmel, Jasper, Rainier); price keys comp-*|transcend-lineage|<len>.
- Trex Signature line (Nov 2026): Whidbey, Ocracoke; price keys comp-*|signature|<len>. Colors page line picker is now wrapping chips (testID trex-line-<id>).
- Web account deletion (Dec 2026): GET/POST /api/legal/delete-account (username+password+confirm, same lockout via verify_login(), soft_delete_user scrub=True); linked from Terms/Privacy pages. Live URL https://plan-my-deck.emergent.host/api/legal/delete-account
- Teammates (Dec 2026): GET /api/team member view now returns members = other teammates (names only); team.tsx shows "Teammates (n)" card under Your team, no actions.
- Team name (Dec 2026): users.team_name on Leader doc; PUT /api/team/name (leader only, max 40, spaces tidied, empty clears); TeamView.team_name for leader+members; moves to new Leader on transfer. team.tsx shows name under TEAM title; Leader edits in "Team name" card (team-name-input / team-name-save).
- Home team name (Dec 2026): index.tsx fetches /api/team on focus (full users) and shows team name row (home-team-name) under the username.
- TimberTech lines (Dec 2026): trex.ts TREX_LINES now has brand (Trex|TimberTech); tt-terrain "Terrain & Terrain+", tt-premier "Premier & Premier+", tt-prime "Prime & Prime+". Price keys comp-*|timbertech-<slug>|<len> (Trex keys unchanged). Colors page title DECKING COLORS, chips grouped by brand.
- TimberTech Reserve (tt-reserve) and Harvest & Harvest+ (tt-harvest) added (Dec 2026).
- TimberTech Harvest replaced by Legacy (tt-legacy): Whitewash Cedar, Ashwood, Pecan, Tigerwood, Mocha, Espresso (Dec 2026).
- Home screen now has the shared Menu dropdown (TopBar) at top-right; Home item hidden on Home (Dec 2026).
- Quick calculators screen (/calculators): stairs rise/run, deck board count, footing concrete; Home tile + Menu item (Dec 2026).
- Railing tab added to Quick calculators: posts, rail sections, balusters (4" rule), rail footage; 6/8 ft spacing (Dec 2026).
- Wraparound deck shape (sh=corner): main deck ledgered on back wall at y=wd, side section (free, own beams) along house side wall; wp side-left/side-right picks the house corner; ww=side width, wd=length along side wall. House hatching generalized to any house edge (Dec 2026).
- Framing tab + PDF now include FRONT and SIDE elevations (src/elevation.ts): grade, footings, posts, beams, rim/joists, ledger+house wall, decking, railing, stair profiles/landings, height & length dims (Dec 2026).
- Elevations: landing guards + landing post footings; side title shows "(HOUSE AT LEFT)" only when house drawn; low-deck warning (beam bottom <6" above grade) in plan warnings + red note on elevations (Dec 2026).
- Elevation color key (elevationLegend) under front/side views in app (testID elevation-legend) and under each elevation sheet in PDF (Dec 2026).
- Elevations: landing posts drawn at actual landing footing positions and labeled #n to match the footing table; key entry explains (Dec 2026).
- Wraparound side section now framed with joists perpendicular to the house side wall (Section.cross/flip/ledgerIn, FramePlan.ts + frameToReal); side ledger = length along house; main end joist doubled; side decking runs front-back (vertical rowLines) with a square-edge divider at the seam (composite). Framing/footing/drainage/elevations all handle cross frames (Dec 2026).
- Planner: "Custom" deck shape button added as an inert placeholder (tapping does nothing) (Dec 2026).
- Custom deck shape (sh=custom, cs="len:turn:house|..."): user enters every side + turn (R/L 90/45) + taps House sides; live sketch; validation (closure, crossing, 45° sides not house). Geometry in src/custom-shape.ts: orientation fix, rotate so first house wall is at top, 45° sides -> corner cuts, vertical-slab sections (ledger when top on house, else free). Editor: src/components/CustomShapeEditor.tsx (Dec 2026).
- Custom shape fixes: ≤1" closing gap absorbed by one side (closedPoints), 45° detection from entered turns, House auto-cleared when a side becomes 45°, clearer gap message (Dec 2026).
- Custom outlines: free sections beside a left/right house wall become cross sections (ledger on side wall, ledgerIn from section back edge), removing a beam line + footings; generalized side-wall ledger warning/doubled end joist in deck.ts (Dec 2026).
- Custom sketch: side numbers always outside (orientation-aware) in app bold font; editor chips 44px, add button 52px (Dec 2026).
- Custom sketch labels now "n · length" (ftIn), offset outside; larger sketch padding (Dec 2026).
- Custom sketch: tap a side (wide invisible hit line or its label) to highlight it and focus that side's feet box (DimInput feetRef) (Dec 2026).
- Custom footing fixes: front-edge house walls get a ledger (frontLedger / flipY sections); beams lost in 45° sides dropped; long 45° sides (>24") get angled beams 12" in with posts (FramePlan.angled); posts on house walls become beam hangers (warning); near-duplicate posts merged across sections (Dec 2026).
- Visual refresh (Dec 2026): Home uses WaveBackground "home" (deep green header wave + bottom waves), white title/tag, bordered white tiles, green LOG OUT pill; other screens get mint "header" wave via TopBar (wave prop false on Home); surface tinted mint; theme keys waveDeep/waveMid/waveBright/waveMist/waveMistSoft/onWave/tileBorder; StatusBar dark globally, light on Home.
- LogoBadge (green D tinted adaptive-icon on white rounded square) on Home title + login; login/signup/forgot headers use WaveBackground "banner" with white title/back (Dec 2026).
- Matching accents (Dec 2026): BigButton variant info + UnsavedDialog save use waveMid green; brand palette shifted to wave greens (brand/brandPrimary #167D4B, brandSecondary #2E9B62, brandTertiary #E2F4EA). Diagram post color (info blue) unchanged.
- Custom sketch taps resolved on a wrapping Pressable (nearest side by distance) instead of SVG onPress, removing web "Unknown event handler" console errors (Dec 2026).
- Custom: 45° sides can be house walls (Cut.house): angled ledger drawn + counted as ledger/lags, joists hang in skewed hangers, beams in that band dropped, posts on it removed; rotation prefers square house walls (Dec 2026).
- 45° house walls: HOUSE label written along the wall (upright), offset past hatching (Dec 2026).
- App icon (Dec 2026): icon.png = dark green (#0B4F2E) D on white; adaptive-icon foreground green D, background #FFFFFF; favicon regenerated.
- App icon switched to white D on deep green #0B4F2E (icon, adaptive bg, favicon) (Dec 2026).
- Splash: white D on transparent, bg #0B4F2E. Play Store build showing old deck-picture icon = build made from pre-D-logo snapshot (baseline icon); needs new build (Dec 2026).
- Removed unused template images (app-image, react-logos) and duplicate store images from frontend assets; Play icon (backend/play-store-icon-512.png) regenerated as white D on #0B4F2E. No old deck logo remains in working tree (Dec 2026).
- LogoBadge uses fixed #FFFFFF bg + #0B4F2E D (was invisible in dark mode on device) (Dec 2026).
- Store builds overwrite icon.png/adaptive-icon.png with uploaded app logo (_APP_LOGO_URL). In-app logos now use assets/images/logo-d.png (ScreenTitle tile + LogoBadge). 1024 icon served at /api/store/app-icon.png (backend/app-icon-1024.png) for user to upload in publish settings (Dec 2026).
- Website (Dec 2026): separate React+Vite project in /app/web (README there). Desktop layout: sidebar nav, planner form + sticky live preview, colors page, blueprint (drawings + elevations + footing table left, materials/quotes right), saved builds table, team, pricing, calculators, admin (requests/users/promos), account (subscription, upgrade, delete), subscribe, Stripe success/cancel, legal. Same backend/JWT (token in localStorage). Deck engine copied from frontend/src into web/src/shared via `yarn sync` (pricing hook + expo PDF export stripped; theme -> colors only). PDF = shared blueprintHtml printed via iframe (web/src/lib/print.ts). Preview served by backend at /api/web/ (WEB_DIST_DIR override); BASE_PATH/VITE_API_URL for separate hosting, WEB_APP_HOSTS for allowed Stripe return hosts.
- Payments (Dec 2026): backend/payments.py (Emergent Stripe sandbox): $9.99/month sub (lookup deckit_pro_monthly), /api/payments/plans|subscription|checkout|status/{id}|cancel|resume|portal, /api/stripe/webhook (sets users.web_sub). Phone: POST /api/auth/mobile-subscription {active, expires_at} (users.mobile_sub source app), POST /api/revenuecat/webhook (Authorization = RC_WEBHOOK_AUTH env, source store, overrides app reports). PublicUser.web_subscribed / mobile_subscribed. Web full = approved && (exempt || web || mobile sub). Phone session: web_subscribed counts as exempt; app reports RC entitlement after identity bound.
- RevenueCat price change to $9.99 PENDING: RevenueCat not connected for this job (user must click Connect RevenueCat in payments panel), then upsert $rc_monthly 9.99.
- Website fully SEPARATE (Dec 2026): own server copy web/backend (server.py copy + web_payments.py), own DB (WEB_MONGO_URL or MONGO_URL server; WEB_DB_NAME default <DB_NAME>_web = test_database_web in preview), own JWT key (WEB_JWT_SECRET_KEY or JWT_SECRET_KEY+":deckit-web"), admin seeded from same ADMIN_USERNAME/PASSWORD. Preview: phone server mounts web app at /api/site (startup/shutdown called manually) and forwards /api/stripe/webhook to it; site served at /api/web/; website API base = origin+/api/site (VITE_API_URL when hosted alone). Phone server has NO payments/stripe/mobile-subscription routes anymore; phone session.tsx no longer reports RC status or honors web subs. backend/payments.py moved to web/backend/web_payments.py (no RevenueCat parts). When changing phone server.py, copy shared fixes to web/backend/server.py by hand.
- Website DB fix (Dec 2026): Emergent deploy allows only the DB_NAME database (Atlas user has no grant on <DB_NAME>_web -> startup Unauthorized crash). web/backend/server.py now uses the DB_NAME database with a PrefixedDB wrapper (collections web_users, web_builds, ...) unless WEB_MONGO_URL/WEB_DB_NAME is set (then plain names). Preview data copied from test_database_web into test_database.web_*.
- Live website fix (Dec 2026): dist/ is gitignored so the live server had no pages (placeholder). yarn build now copies dist -> web/site (scripts/copy-site.mjs, published); backend/server.py and web/backend/server.py serve web/site (fallback dist). Rebuild before every republish.
