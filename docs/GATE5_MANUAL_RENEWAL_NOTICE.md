# Founding renewal notice — controlled MVP procedure

Status: staging runbook; production use requires legal notice-period approval and launch signoff.

1. Review incomplete billing_transition_tasks in the staging Supabase dashboard. Verify the account is active, not held, has 12 distinct paid founding invoices, and the subscription and due date match Stripe sandbox. Never create a synthetic task for a real customer.
2. Verify the billing contact through the account owner and Stripe customer binding. Do not assume an employee roster email is a billing contact.
3. Send the approved transactional notice from the authorized support mailbox, using the actual renewal date, CAD 149/month plus applicable taxes, cancellation instructions and support contact. Send promptly after payment 12; the 24-hour code guard is a technical minimum, not legal approval. If required notice cannot be met, escalate before renewal; do not mark notice complete.
4. Keep message ID, recipient, sent UTC timestamp, template version, subscription/task reference and delivery evidence in a restricted operator record outside the public repository. A sent-folder entry alone does not prove delivery. If delivery cannot be verified, leave notice_sent_at null. Never record fictional delivery.
5. Only an authorized operator may record the verified timestamp on the exact pending task using the Supabase dashboard, after rechecking account and subscription. Do not overwrite an existing timestamp. Never expose privileged credentials. The database field is an operator attestation, not independently verified delivery.
6. Review maintenance reports. If errors, needsNotice or needsReview are nonzero, investigate before renewal. If the price cannot be changed safely, do not charge a higher price without required notice; resolve the next renewal manually with customer communication and documented approval. Do not alter invoice history.
7. Verify Stripe price, unchanged cycle anchor and no proration; verify completed_at and the next paid invoice. Retain evidence under the approved retention policy.

## Staging deployment checklist
- Confirm GitHub regression and build success on the exact deployed commit.
- Deploy workers/billing-maintenance/wrangler.toml from the staging branch only, using the existing Cloudflare account and free plan limits.
- Set STRIPE_SECRET_KEY (sandbox only) and BILLING_STAGING_SERVICE_ROLE_KEY (staging only) as Worker secrets, not plaintext vars or repository files.
- Verify workers.dev and preview URLs disabled; cron */15 * * * *; no production bindings.
- Before enabling cron, review all pending tasks and unstarted founding reservations; maintenance can release eligible reservations.
- Observe one scheduled execution and verify aggregate report and unchanged existing subscription. Never fabricate notice evidence to exercise the worker.
- Actual month-13 billing remains a separate end-to-end test.
