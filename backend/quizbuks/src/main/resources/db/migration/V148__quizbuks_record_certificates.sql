-- Q118d (docs/quizbuks/plans/impl/Q118d.md §2.3): a certificate of a third source, an achievement got from the answers
-- (RECORD): it names its award (one certificate an award) and the achievement, and has no lit record, map or node.
-- A node's achievement keeps its certificate through the lit record as before (NODE, its names the achievement's).
ALTER TABLE qb_certificate ADD COLUMN award_id varchar(36);
ALTER TABLE qb_certificate ADD COLUMN achievement_id varchar(36);
ALTER TABLE qb_certificate ADD CONSTRAINT uk_qb_certificate_award UNIQUE (award_id);
ALTER TABLE qb_certificate DROP CONSTRAINT ck_qb_certificate_source;
ALTER TABLE qb_certificate ADD CONSTRAINT ck_qb_certificate_source CHECK (
    subject_kind IN ('USER', 'SPONSOR') AND (
        (source = 'NODE' AND lit_id IS NOT NULL AND tree_id IS NOT NULL AND node_id IS NOT NULL
            AND certificate_names IS NOT NULL AND issuer_name IS NOT NULL AND valid_until IS NULL)
        OR (source = 'RECORD' AND award_id IS NOT NULL AND achievement_id IS NOT NULL AND lit_id IS NULL
            AND certificate_names IS NOT NULL AND issuer_name IS NOT NULL AND valid_until IS NULL)
        OR (source = 'CERTIFICATION' AND subject_kind = 'USER' AND certification IS NOT NULL
            AND certification_version IS NOT NULL AND valid_until IS NOT NULL AND language IS NOT NULL)));
