-- Q121b (board ㉓, the requester 2026-12-03): a report names what it is about, the publication or its Sponsor (made
-- from one of their publications); the reports before were all of a publication. A new reason, impersonation.
ALTER TABLE qb_report ADD COLUMN subject varchar(20) NOT NULL DEFAULT 'PUBLICATION';
ALTER TABLE qb_report ALTER COLUMN subject DROP DEFAULT;
ALTER TABLE qb_report ADD CONSTRAINT qb_report_subject_check CHECK (subject IN ('PUBLICATION', 'SPONSOR'));
ALTER TABLE qb_report DROP CONSTRAINT qb_report_reason_check;
ALTER TABLE qb_report ADD CONSTRAINT qb_report_reason_check
    CHECK (reason IN ('MISLEADING', 'INAPPROPRIATE', 'REWARD_NOT_GIVEN', 'SPAM', 'MESSAGE', 'IMPERSONATION', 'OTHER'));
-- A caller's open report of a Sponsor is found by the Sponsor.
CREATE INDEX qb_report_reporter_publisher_idx ON qb_report (reporter_id, publisher_id) WHERE status = 'OPEN';
