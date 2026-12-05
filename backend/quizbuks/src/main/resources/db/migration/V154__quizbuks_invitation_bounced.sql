-- Q119e (plan docs/quizbuks/plans/impl/Q119e.md §3 B1): an invitation whose mail the receiving server refused on the
-- spot (SMTP 5xx: no such address) is BOUNCED, with when and why. Nothing writes it until the platform reports such a
-- refusal (event jabiz.mail.rejected, Q119e-2); the state, the reason and the Sponsor's filter are here first.
-- A BOUNCED row was never started, so it may be removed like the ones before it.
ALTER TABLE qb_invitation DROP CONSTRAINT qb_invitation_status_check;
ALTER TABLE qb_invitation ADD CONSTRAINT qb_invitation_status_check
    CHECK (status IN ('ADDED', 'QUEUED', 'SENT', 'STARTED', 'ANSWERED', 'BOUNCED'));
ALTER TABLE qb_invitation ADD COLUMN bounced_at timestamptz;
ALTER TABLE qb_invitation ADD COLUMN bounce_reason varchar(200);
