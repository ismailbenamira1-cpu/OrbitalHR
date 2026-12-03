# Renewal release interlock — proposed staging acceptance criteria

Do not enable external founding checkout until the following is verified. Existing subscriptions must not be modified for this rehearsal.

- Use a separate synthetic sandbox customer and subscription. Verify a Stripe-side finite founding term or equivalent automatic stop before payment 13, independent of maintenance availability.
- Verify exactly 12 successful CAD99 monthly payments; failed payments must not count. A calendar-only schedule is insufficient unless failed-payment behavior is explicitly resolved.
- Before renewal, verify notice delivery and legally approved notice interval, cancellation status, account binding, current price and paid invoice count.
- If any check fails, retain the automatic stop; do not silently extend, charge CAD149, or mark notice delivered. Communicate interruption and obtain any required customer authorization before resuming.
- Verify successful transition to CAD149 without proration or duplicate invoice, and test worker outage, late notice, failed payment, cancellation and replay.
- Record actual sandbox evidence and review contractual consistency before enabling live checkout. Manual review is supplementary, not an independent Stripe-side guarantee.

Status: proposed acceptance criteria only; no Stripe mutation or production deployment performed.
