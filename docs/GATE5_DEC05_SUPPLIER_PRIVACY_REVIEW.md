# Supplier privacy review — 2026-12-05
Public documentation review only; not account-level contractual approval or legal signoff.

- Supabase: https://supabase.com/legal/customer-resources/data-processing-addendum — published DPA and subprocessor authorization framework. Confirm applicability, transfer safeguards and retention for production account.
- Cloudflare: https://www.cloudflare.com/en-gb/cloudflare-customer-scc/ — published transfer clauses; confirm governing DPA and Pages/Turnstile coverage.
- Stripe: https://stripe.com/legal/dpa — processor/controller roles; verify live account agreement and minimize billing metadata.
- Brevo: https://help.brevo.com/hc/en-us/articles/15403782599570-Where-can-I-find-the-Data-Processing-Agreement-DPA — DPA located in terms; actual terms and account applicability pending. https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan — 300 sends/day, shared capacity risk. Restrict to authentication; no roster contents. Verify click tracking disabled, message retention, subprocessor and transfer terms.
- Google Drive: https://support.google.com/policies/answer/9581826/privacy-help-center — consumer Drive has no DPA. Current encrypted backup copy is not approved for future customer data. Verify hash, restricted access, key separation; assess contractual compatibility and deletion before further customer-data backups. Do not upload plaintext. No paid upgrade authorized.

Comprehensive MFA audit deferred by founder; material security gaps remain release blockers. Public source review partial, account-level clearance pending. No live checkout or real customer onboarding activation. Next: synthetic incident response exercise and billing safeguards while unresolved supplier issues are tracked.
