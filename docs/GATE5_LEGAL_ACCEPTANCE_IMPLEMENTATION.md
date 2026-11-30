# Legal acceptance implementation — staged specification
Not activated. Existing sandbox commercial consent remains unchanged.

## Required release contract
Publish immutable approved Privacy Notice and Terms snapshots with version identifiers and SHA-256 digests. Privacy notice acknowledgement is distinct from contractual agreement and is not blanket employee consent. DPA is separately executed by an authorized customer representative before real workforce onboarding.

## Proposed database design
Create an operator-managed legal_releases registry (release identifier, terms digest, privacy digest, effective timestamp, approved status). Create append-only legal_acceptances (user UUID, organization UUID, release identifier, terms accepted, privacy acknowledged, server timestamp, unique user/organization/release). Separate restricted DPA execution register with organization, version, authorized signatory and execution timestamp; keep signed documents private. Enable RLS; no direct anonymous or authenticated writes. Server validates verified owner mapping and exact current approved release, never trusts client timestamp or organization ID. Preserve historical evidence and restrict retention/access.

## Checkout integration
Before prepare_allocated_attempt or any Stripe request, live checkout must verify the approved release and durable acceptance for the authenticated owner. Fail closed if missing, stale or unavailable. Existing founding-12-standard-v1 commercial consent remains separate and unchanged for reconciliation. UI must show accessible immutable document links and explicit unchecked agreement/acknowledgement controls. No draft acceptance. Do not automatically apply new terms to existing subscriptions.

## Acceptance tests
Missing/stale release, forged organization, unauthenticated request, missing DPA for real-data onboarding, failed acceptance write, cross-account read/write, duplicate retry, release change between offer and checkout, valid acceptance and sandbox regression. Confirm no Stripe request on rejection. Verify exact approved bytes and timestamps. Review concurrency and release activation transaction.

## Current state
Existing checkout records commercial plan consent through record_billing_acceptance; it does not record approved privacy/terms acceptance. LEGAL_APPROVED remains false. This specification does not create tables or activate legal terms. Authenticated staging closure and unpaid checkout rehearsal deferred due to fetch failure and email rate limit. Founder incident readiness confirmed. Qualified legal review and vendor diligence remain open.
