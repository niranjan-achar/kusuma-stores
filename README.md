# Kusuma — Bloomed with Love

A Next.js App Router shop for handmade crochet flowers. The public routes are `/`, `/shop` and `/product/[id]`. Use `/admin` for password-only management. The About section follows Happy Customers. The independent photos and graphic assets are documented in [ARTWORK.md](ARTWORK.md).

## Run the local preview

Use Node.js 24 and npm. On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

1. Run `npm ci`.
2. If the workspace does not already have `.env.local`, copy [the example](.env.example) to that filename. Set `ADMIN_PASSWORD` to a unique random value of at least 16 characters. For a new secret run `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Store it privately.
3. Set `LOCAL_DATABASE=1` and leave `DATABASE_URL` and `SITE_URL` blank. Start with `npm run dev -- --hostname 127.0.0.1 --port 3100`. Open [the store](http://127.0.0.1:3100) or [admin](http://127.0.0.1:3100/admin). Run one dev server per workspace.
4. The local preview initializes embedded PostgreSQL (PGlite) in `.local/postgres` from the first migration and [starter data](data/store.json). Images uploaded here are stored in `.local/uploads`. This is independent of the hosted store. Keep the preview bound to loopback. It does not migrate local edits to production or process payments. Customer authentication requires Supabase. No fake sessions, payments or deliveries are generated.

## Production database and authentication

1. Create a Supabase project. Use separate staging and live projects. Apply [001_store.sql](supabase/migrations/001_store.sql) and [002_storage.sql](supabase/migrations/002_storage.sql) once, in that order, in the Supabase SQL editor. Keep the `boutique` schema out of the exposed Data API schemas. Every commerce table has RLS enabled with no browser grants or policies. The Next.js server uses an owner connection for transactions. Protect the database password accordingly.
2. Set `LOCAL_DATABASE=0`. Set `DATABASE_URL` to the project's PostgreSQL URL, with a URL-encoded password. For serverless use the transaction pooler with prepared statements disabled as in [lib/db.ts](lib/db.ts). TLS certificate validation is enabled. If needed supply the project's CA through the host's trusted certificates or the connection string's `sslrootcert`. Use the same credentials for the seed.
3. With the target environment in `.env.local`, run `node --env-file=.env.local scripts/seed.mjs` once. This inserts a single editable store record if absent and preserves existing content. Transactions lock this row when reserving stock. The admin editor rejects a stale version. Orders hold immutable line prices and customer address snapshots.
4. Set `NEXT_PUBLIC_SUPABASE_URL` without a trailing slash and `NEXT_PUBLIC_SUPABASE_ANON_KEY` to the public project URL and anon or publishable key. Set `SUPABASE_SERVICE_ROLE_KEY` only on the server. Enable email/password registration, email verification and a production SMTP service in Supabase Auth. Set its Site URL and allow the exact redirect `https://your-domain/?account`. Profiles are created on first authenticated store use. The API verifies the bearer token using Supabase Auth before accessing any personal data.
5. The `kusuma` bucket serves public product images. Only the server writes through the service role. Do not add anonymous write policies. Upload JPEG, PNG, WebP or AVIF up to 4 MB and 25 megapixels. Files are re-encoded to WebP. Saving an edit switches references. Under Media, unused uploads can be permanently deleted. Bundled starter art stays in the deployment.
6. Set `SITE_URL` to the canonical HTTPS origin without a path or trailing slash. Use a distinct strong `ADMIN_PASSWORD` for every environment. Rotating it invalidates signed eight-hour admin cookies. In production cookies require HTTPS. Keep all variables except the two public Supabase settings out of client bundles. Configure your reverse proxy to replace incoming client IP headers with trusted values. Enforce request-size and rate limits there as well.

## Checkout, payment verification and fulfilment

- Use Razorpay **test** credentials first. Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. Enable automatic capture and create a separate `RAZORPAY_WEBHOOK_SECRET`. Subscribe `https://your-domain/api/webhook` to `payment.captured`, `order.paid`, `refund.processed` and `refund.failed`. Use the same webhook secret on both ends.
- Set a strong random `CRON_SECRET` and schedule your host's scheduler to send an authenticated GET to `/api/maintenance` every minute with the header `Authorization: Bearer <CRON_SECRET>`. Verify a 200 response. Monitor this job. It releases abandoned reservations after 30 minutes, prunes expired rate limits and processes up to 20 notification jobs per invocation. Backlogs require additional invocations. Payments stay disabled locally and when payment or cron secrets are absent.
- Checkout is for Indian addresses, INR, whole-rupee catalogue prices, optional percentage coupons and one flat shipping fee. Free shipping uses the discounted subtotal. The server computes line totals, verifies availability under a lock and sends paise to Razorpay. A captured transaction must match the stored gateway order ID, currency and amount. Browser signatures and raw webhook signatures are checked separately. A late capture is marked **Payment exception** for manual review and a refund if appropriate. Do not ship such orders automatically.
- Mark confirmed orders Preparing, enter an HTTPS tracking link when marking Shipped, then mark Delivered. Cancelling releases stock before shipment. **Cancellation does not issue a refund.** Use the separate full refund action on a captured payment. Repeated requests reuse the order's idempotency key. The refund webhook updates settlement. Check the payment dashboard before retrying an ambiguous response or handling a failed refund. Partial refunds and automatic courier booking are outside this implementation.
- Guests can track with the order UUID and checkout email under Account. Signed-in orders appear in account history. Only authenticated purchasers of a delivered product can submit one review per product. Reviews require admin approval.

See [Razorpay Checkout verification](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/), [webhook validation](https://razorpay.com/docs/webhooks/validate-test/) and [refund retries](https://razorpay.com/blog/payment-gateway-webhooks-india).

## Email and WhatsApp

Set `RESEND_API_KEY` and `RESEND_FROM` to a [Resend](https://resend.com/docs/api-reference/emails/send-email) API key and a sender on your verified domain. Transactional mail is separate from Supabase account confirmation mail.

For WhatsApp Cloud API set `WHATSAPP_PHONE_ID`, `WHATSAPP_TOKEN`, `WHATSAPP_VERSION` (a supported Graph version including the leading v), `WHATSAPP_TEMPLATE` and `WHATSAPP_LANGUAGE` to the approved [Meta template](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-hsm) settings. Use four positional body parameters in this order — order UUID, status, INR total, tracking link or pending text. Only orders with opt-in use WhatsApp. Set the public chat number separately in admin Settings using country code and digits. Social links and WhatsApp chat appear only when supplied.

Jobs retry after five minutes, up to ten attempts. Inspect failed jobs in Overview, fix configuration and retry. Provider acceptance does not guarantee delivery. The newsletter records unique subscriber addresses in Customers. No marketing campaign is sent automatically.

## Admin and launch checklist

- Use Products for descriptions, photos, publishing, featured placement, stock, made-to-order flags, variants and prices. Quick add and product pages default to Standard when available, then fall back to the first available variant. Compare-at shows a crossed-out original price. Coupons support a minimum, percentage, active flag and optional expiry in Indian time. Collections control categories and their order. Changes publish on **Save changes**. Storefront reads are dynamic and open pages refresh on focus or every minute.
- Edit Homepage, Testimonials, Settings and Policies. The seeded prices, shipping, policies, testimonials, portraits and generated product photography are illustrative. Replace them with verified customer permissions, real inventory, approved product images, business contact information and reviewed terms before accepting orders. Keep the hero's left side uncluttered and preview long text on small phones. Cart and wishlist are saved on the current browser. Customers can save items on catalogue cards, open Wishlist beside the header cart and open the floating bag to check out. Proceed to review shows the delivery details and order total before starting Razorpay.
- The catalogue is a versioned JSONB document sized for a boutique store. Admin reports currently load full order history. Add pagination, archival and reporting queries before high-volume use. Schedule backups and test restoration. Set appropriate retention for addresses, order details and enquiries.
- Deploy to a Node.js Next.js host with **all** environment variables set before the build. Run `npm ci`, `npm run check`, `npm test`, `npm run build`, then `npm start` or use the host's Next.js preset. Use one canonical HTTPS origin. Static export is unsupported. Set up the scheduler and webhooks separately. No external project or scheduler is provisioned by this repository.
- On staging verify registration, confirmation, profile editing, image upload, live catalogue changes, valid and invalid coupons, an actual Razorpay test checkout, webhook retries, refunds, shipping, reviews, email and opted-in WhatsApp. Inspect service logs, then switch to separate live keys and webhooks only after sign-off.

## Checks

`npm test` uses isolated PostgreSQL to exercise validation, discounts, shipping, concurrent stock reservation, expiry, payment replay, wrong signatures, refunds and fulfilment transitions. It never contacts a gateway. With the local preview running on 3100 and Chrome installed, use `node scripts/compare.cjs` for screenshots at seven widths and `node scripts/smoke.cjs` for browser and API checks against the unmodified starter catalogue. The latter signs in with the local admin password, uploads and deletes its own test image and verifies that an outdated catalogue version cannot be saved. Screenshots and development state are ignored by Git.



