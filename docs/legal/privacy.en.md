---
title: Privacy policy
version: "2"
status: draft
effective_date: null
---

## Who we are

The controller of your personal data is **[to be completed: operator name]**, **[to be completed: operator identification details and address]**. Contact for personal data: **[to be completed: contact e-mail address]**. This draft describes what the Montaro app does today and has not yet been reviewed by a lawyer.

## What data we collect

- **Account:** e-mail address, display name, chosen language, password (kept only as a hash, never in clear text), the accepted terms version and the acceptance date. With two-step verification we keep the TOTP secret encrypted and the recovery codes (as hashes). If you sign up with Google or Apple, we receive your e-mail address (with Apple, sometimes a private relay address) and your name from the provider.
- **Sessions and security:** a session token (kept only as a hash), the creation and last-use time, the browser or device (user agent) and a truncated IP address (only the prefix, not the full address), so you can see and end your sessions.
- **Your content:** recorded activities and GPX tracks, trip plans, saved trails and collections, reviews and reports, activity journal, gear, groups, photos, notification settings and privacy zones.
- **Photos:** they are re-encoded from pixels on upload, so EXIF metadata (including GPS coordinates) is not kept.
- **Payments (supporter plan, if you use it):** subscription status and payment identifiers. Card details are processed by the payment provider, not by us.
- **Mobile notifications:** a device identifier for sending push notifications, only if you turn them on.
- **Technical data:** server logs for operation and security. Passwords, tokens, e-mail addresses and coordinates are removed from logs, and error reports go through the same filter.
- **Cookies and local data:** see the Cookie policy. We do not use analytics or advertising cookies.

## Why we use the data

- To provide your account and the app's features: sign-in, saving activities and plans, showing them on the map (performance of a contract).
- To send necessary e-mails: address confirmation, password reset, account deletion confirmation, data export (performance of a contract).
- To send push notifications and let you share your position with the people you choose, only if you turn these features on (consent, which you can withdraw at any time).
- For security, abuse prevention and rate limiting (legitimate interest).
- To meet legal obligations, for example accounting rules for payments.

We do not sell your data and we do not use it for advertising.

## Location and activities

- Location and activities are **private by default**. Nothing becomes visible to anyone else without an explicit action from you.
- Your position is used on your device for the map and navigation. It reaches the server only if you record an activity, save it or start live sharing.
- With live sharing, people who have the link see your position while sharing is active. Positions are permanently deleted 24 hours after sharing ends.
- You can create **privacy zones** (radius of 200, 500 or 1000 m) around places such as your home.
- Features that need coordinates from an external service (for example weather) send the coordinates of the requested place, not your account.

## How long we keep data

- Account data and your content: as long as you have the account.
- Sessions: they expire 30 days after last use or when you end them.
- Account deletion: you request it in the settings; it takes effect after 30 days, during which you can cancel it. After that your data is deleted from all modules of the app.
- Data export: the generated file is available for 7 days and then deleted; you can request one export every 24 hours.
- Database backups are kept for about 4 weeks (weekly full copies, plus archiving of changes from the last 7 days). Deleted data disappears from them as the copies expire.
- Legal obligations (for example accounting records): for the period required by law **[to be completed: retention period]**.

## Your rights

Under the GDPR you have the right to:

- **access** your data and get a copy: you can request a data **export** in the account settings;
- **rectification**: you can edit your profile in the app;
- **erasure**: you can request account deletion in the settings;
- **restriction** of processing and **objection** to processing based on legitimate interest;
- **portability**: the export is in a structured format;
- **withdraw consent** at any time for features based on it (notifications, position sharing);
- **lodge a complaint** with the supervisory authority: the National Supervisory Authority for Personal Data Processing (ANSPDCP, Romania).

For any request write to us at the contact address above.

## Providers and transfers

We use providers that process data on our behalf. The list below reflects what runs today; it may change (for example when moving to a self-hosted server), and the new version of this policy will reflect it. Final providers and place of processing: **[to be completed: final list of providers, country and safeguards for transfers outside the EEA]**.

- **Database:** MongoDB Atlas or MongoDB on our own server.
- **Hosting:** Render (temporary) and, after the move, a rented server (most likely Hetzner).
- **File and map storage:** Cloudflare R2 (photos, map tiles).
- **Sign-in with an external account:** Google and Apple, only if you choose that method.
- **E-mail:** an SMTP provider **[to be completed: e-mail provider]**.
- **Mobile push notifications:** the Expo service, only if you turn notifications on.
- **Payments:** Stripe, only for the supporter plan.
- **AI search:** the text of your question is sent to the language-model provider (Anthropic), only when you use that feature; we do not send your account or e-mail address.
- **Weather:** Open-Meteo and MET Norway receive the coordinates of the place you request a forecast for.
- **Error reports:** GlitchTip, without request bodies, cookies, e-mail addresses or coordinates.
- **Device and sports platform integrations** (Strava, Garmin, Polar, Suunto, Coros, Wahoo): only if you connect your account yourself; you can disconnect at any time.

With the providers that process our data we conclude or use data processing agreements in line with the GDPR.

## Contact

Questions and requests about your personal data: **[to be completed: contact e-mail address]**. About cookies: the Cookie policy.
