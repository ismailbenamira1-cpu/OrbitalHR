# Company signature package for review

These four files are the candidate Terms, Privacy Notice, Data Processing Agreement and security schedule. The review manifest fingerprints the exact files. The Terms reserve a Founding place at free trial signup for the first ten eligible companies. The Privacy Notice and security schedule document the Stockholm database, Ohio backup runner and EU encrypted backup storage.

## Confirm before publication

- Record the applicable AWS account agreement and transfer safeguards for the Ohio runner.
- Record the retention periods for closed-account authentication identifiers and operator records, and for OrbitalHR billing and accounting records. Identify separate provider retention where applicable.
- Record the successful scheduled backup, production-archive restore in isolation, and separate protected recovery-key copy.
- Approve these exact versions after filling the security schedule from that evidence. Refresh the fingerprints after any edit.

## Publication and activation

1. Copy `terms.html` and `privacy.html` under `public/legal/releases/commercial-2026-12-09-v4/`. Copy `agreement.md` and `security-schedule.md` under `public/legal/company-onboarding/commercial-dpa-2026-12-09-v3/`. Keep the previously published versions available to preserve the historical record.
2. Deploy the files and compare the four served SHA-256 fingerprints against the approved package. Set the production legal release JSON and `COMPANY_SIGNATURE_PACKAGE_JSON` from the approved fingerprints.
3. Coordinate the legal registry change with the Cloudflare deployment. The runtime expects exactly one approved, effective legal release and one approved, effective DPA release. Replace the active registry entries and register the approved pair and schedule hash in `company_enrollment.signature_releases`. Existing signed records remain linked to their original versions. Verify how current users are prompted to acknowledge the new release.
4. Verify the complete signature and checkout flow with fictional company information through the designated staging deployment and Stripe sandbox. After release verification, enable company onboarding and the authorized billing flags. Confirm eligibility using a verified work email and the company’s own declarations.
