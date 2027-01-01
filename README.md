# RegoMate website

Static customer website. Node 24 builds twelve allowlisted pages into `dist/`, separates JavaScript from HTML, adds a strict script policy, bundles the pinned Supabase client, and generates page metadata, `robots.txt` and the public sitemap.

## Checks

```sh
npm ci --ignore-scripts
npm run build
npm test
npm audit --audit-level=high
```

The 28 December 2026 dependency refresh replaces Cheerio in the build and artifact checks with the existing pinned JSDOM 30.1.2 DOM library. This removes the affected domutils dependency graph and the old css-what override. JSDOM is a build dependency, not shipped browser code; its parse5 dependency is locked to 8.1.1. The maintainer's [domutils advisory](https://github.com/advisories/GHSA-42h4-gpjh-8xhf) states that Cheerio 1.2.0 cannot use the patched domutils major, and the [parse5 advisory](https://github.com/advisories/GHSA-wp8c-jm64-5g84) identifies 8.1.1 as patched. The build parses only allowlisted local source pages and never executes their scripts. Keep all generated form/security checks and the complete dependency audit enabled.

Netlify must publish `dist`, using the committed `netlify.toml`. Never publish the repository root. The backend lives in the separate private `regomate-backend` repository.

## Configuration

Production needs `API_URL`, `SUPABASE_PUBLIC_URL`, `SUPABASE_PUBLIC_KEY` and `STRIPE_PUBLIC_KEY`. Use only verified **publishable** keys. Never put a service-role, Stripe secret, Twilio token, admin password or print secret in this repository or a browser build.

Deploy previews use separate `PREVIEW_API_URL`, `PREVIEW_SUPABASE_URL`, `PREVIEW_SUPABASE_PUBLIC_KEY` and `PREVIEW_STRIPE_PUBLIC_KEY`. If they are absent, previews display the public design but cannot contact production accounts or providers. Keep previews password protected and excluded from indexing.

## Release order

1. Verify the backend migration and API in an isolated environment with synthetic data. Exercise paid, declined and cancelled Stripe checkout, webhook replay and database failures, two different customer identities, signed SMS STOP/delivery callbacks and a print stub.
2. Deploy backend 2.0 with checkout and the worker disabled. Verify `/ready`, ownership checks, provider modes and recovery queues. Set production public values in Netlify.
3. Deploy this frontend and verify account login/recovery, checkout, order status, cancellation, mobile navigation and script policy in the protected preview.
4. Enable billing only after renewal notices and account emails have been verified. Enable SMS/printing only after the sender and print bridge are tested and duplicate jobs reconciled.
5. After the functioning release is reviewed, remove the production password gate so public pages can be indexed. Keep admin/account authentication and preview protection. Submit `/sitemap.xml` to Search Console and inspect real field performance.

An administrator signs in with an individual Supabase account; the backend requires server-managed `app_metadata.role=regomate_admin`. Never grant this role through browser-editable `user_metadata`. Existing shared credentials in Git history must be retired and rotated wherever reused.

The RegoMate-owned support SMTP setup is saved in production, and its approved reset delivery passed SPF/DKIM/DMARC checks, initially in Yahoo Spam. The versioned [account-email templates](email-templates/README.md) passed three approved Gmail inbox/link tests only in isolated staging; production templates remain unchanged. They are excluded from the public build and require a separate Supabase configuration step. Keep the release closed until payment, advance billing notices and the remaining printer/provider rehearsal pass. General inbox placement is still unverified.

The administrator's Dispatch tab depends on the backend's `launch_printing_and_dispatch` migration and new admin endpoints. It shows actual queued address/sticker payloads and their shared packing reference, then asks the administrator to confirm physical prints before recording posting. It contains no sample orders, sends no dispatch emails and does not initiate reprints. Install and rehearse the matching backend before publishing this version.
