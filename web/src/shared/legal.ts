// AUTO-COPIED from frontend/src/legal.ts by scripts/sync-shared.mjs. Edit the phone app's file, then run `yarn sync`.
// Terms of Use and Privacy Policy shown in-app (app/legal.tsx). Draft text: have it reviewed before launch.
// Also served publicly at /api/legal/terms and /api/legal/privacy from backend/legal_content.json:
// after editing this file, regenerate that JSON (see memory/PRD.md) so both stay identical.
export type LegalDoc = "terms" | "privacy";
export type LegalSection = { h: string; p: string[] };

export const LEGAL_UPDATED = "June 2026";

export const LEGAL: Record<LegalDoc, { title: string; intro: string; sections: LegalSection[] }> = {
  terms: {
    title: "Terms of Use",
    intro: 'These Terms of Use ("Terms") govern your use of the Deck-It app ("Deck-It", "we", "us"). By creating an account or using the app you agree to these Terms. If you do not agree, do not use Deck-It.',
    sections: [
      {
        h: "1. What Deck-It does",
        p: [
          "Deck-It helps you plan decks: it produces layout diagrams, framing and footing plans, blueprints and material lists from the measurements and options you enter.",
          "Deck-It is a planning aid only. It does not replace a licensed engineer, architect, contractor or building inspector. Spans, sizes and quantities are estimates based on general assumptions (for example #2 pressure-treated pine and a 40 psf live load) and may not match your site, materials or local building code.",
          "You are responsible for checking every plan with your local building authority, getting any required permits and inspections, and making sure the finished work is safe and code-compliant.",
        ],
      },
      {
        h: "2. Accounts",
        p: [
          "You must give accurate information when you sign up and keep your password private. You are responsible for everything done with your account.",
          "Guest accounts are free and limited to rectangle decks without material lists, saving or PDF export. Leader and Member accounts get full features with an active subscription, or for free with a valid promo code.",
          "Leaders can invite Members to a team. Everyone on a team can view, edit and export the builds saved by other team members, so only invite people you trust with your customers' information.",
          "We may suspend or remove accounts that break these Terms or misuse the service.",
        ],
      },
      {
        h: "3. Subscriptions and billing",
        p: [
          "Full access for Leader and Member accounts is a monthly auto-renewing subscription. The price is shown on the subscription screen before you buy.",
          "Payment is charged to your Apple ID or Google Play account when you confirm the purchase. The subscription renews automatically each month at the same price unless you cancel at least 24 hours before the end of the current period. Your account is charged for renewal within 24 hours before the period ends.",
          "You can manage or cancel your subscription anytime in your App Store or Google Play account settings. Deleting the app does not cancel a subscription. When a subscription ends, your account returns to guest features; your saved builds are kept and come back if you subscribe again.",
          "Refunds are handled by Apple or Google under their refund policies. We may change the price in the future; you will be told in advance as required by Apple or Google and can cancel before the new price applies.",
          "Promo codes are offered at our discretion, may be limited in number, and can be turned off at any time. Accounts created with a valid promo code are not charged the monthly fee.",
        ],
      },
      {
        h: "4. Your content",
        p: [
          "You keep ownership of the designs, customer names and other information you enter. You give us permission to store, process and display that content only so we can run Deck-It for you and your team.",
          "Do not enter information you do not have the right to share, and do not use Deck-It for anything unlawful.",
        ],
      },
      {
        h: "5. Acceptable use",
        p: ["Do not try to break, overload, reverse-engineer or get around the limits of the app, access other people's accounts or data without permission, or resell the service without our written consent."],
      },
      {
        h: "6. Disclaimer",
        p: [
          'Deck-It is provided "as is" and "as available". To the fullest extent allowed by law, we make no warranties of any kind, including that plans, quantities or measurements are accurate, complete, or suitable for your project, or that the app will be error-free or always available.',
        ],
      },
      {
        h: "7. Limitation of liability",
        p: [
          "To the fullest extent allowed by law, Deck-It and its owners will not be liable for any indirect, incidental, special or consequential damages, or for property damage, injury, lost profits, material costs or construction costs arising from your use of the app or any plan it produces. Our total liability for any claim is limited to the amount you paid us in the 12 months before the claim.",
        ],
      },
      {
        h: "8. Changes and termination",
        p: [
          "We may update the app and these Terms from time to time. If we make important changes we will let you know in the app. Continuing to use Deck-It after changes means you accept them.",
          "You can stop using Deck-It at any time. We may stop offering the service, with reasonable notice where possible.",
        ],
      },
      {
        h: "9. Apple and Google",
        p: [
          "These Terms are between you and Deck-It, not Apple or Google. Apple and Google are not responsible for the app or its content and have no obligation to provide support for it. If you downloaded Deck-It from the App Store, Apple's standard Licensed Application End User License Agreement also applies where these Terms do not cover something.",
        ],
      },
      {
        h: "10. Contact",
        p: ["Questions about these Terms? Contact us using the support email on Deck-It's App Store or Google Play page."],
      },
    ],
  },
  privacy: {
    title: "Privacy Policy",
    intro: "This Privacy Policy explains what information Deck-It collects, how we use it and the choices you have.",
    sections: [
      {
        h: "1. Information we collect",
        p: [
          "Account details: your name, username, email address, optional business name, account level (Leader, Member or guest), any promo code you used, and your password, which is stored only in hashed form.",
          "Your content: deck designs and settings, saved builds, customer names you attach to builds, and team memberships and invitations.",
          "Subscription status: whether your account has an active subscription. Payments are processed by Apple or Google; we never see or store your card details.",
          "We do not use advertising, do not sell your information, and do not collect your location, contacts or photos.",
        ],
      },
      {
        h: "2. How we use it",
        p: [
          "To create and secure your account, let you sign in and reset your password, save and sync your builds, share builds within your team, unlock features for subscribers and promo-code accounts, let the admin manage accounts and promo codes, and provide support.",
        ],
      },
      {
        h: "3. Who we share it with",
        p: [
          "Your team: Leaders and Members on the same team can see each other's saved builds, including customer names.",
          "Service providers that run Deck-It for us: cloud hosting and database storage; an email provider (Resend) to send password-reset codes; and RevenueCat with Apple and Google to process and confirm subscriptions. They may only use your information to provide their service to us.",
          "We may also disclose information if required by law or to protect the safety and rights of our users or others.",
        ],
      },
      {
        h: "4. Storage and security",
        p: [
          "Your data is stored on secure servers. Passwords are hashed, sign-in uses expiring tokens, and password-reset codes are single-use and time-limited. No system is perfectly secure, but we work to protect your information.",
          "Some information, such as your sign-in session and unsaved designs, is also kept on your device.",
        ],
      },
      {
        h: "5. How long we keep it",
        p: [
          "We keep your account and builds while your account is active. When an account is removed it is disabled and no longer accessible; remaining records are kept only as long as needed for security, legal or accounting reasons.",
        ],
      },
      {
        h: "6. Your choices",
        p: [
          "You can view and edit your builds in the app, and cancel your subscription in your App Store or Google Play settings. To access, correct or delete your account and data, contact us and we will respond within a reasonable time.",
        ],
      },
      {
        h: "7. Children",
        p: ["Deck-It is meant for adults planning construction work and is not directed at children under 13. We do not knowingly collect information from children."],
      },
      {
        h: "8. Changes",
        p: ["We may update this policy. If we make important changes we will let you know in the app."],
      },
      {
        h: "9. Contact",
        p: ["Questions about your privacy? Contact us using the support email on Deck-It's App Store or Google Play page."],
      },
    ],
  },
};
