-- Boards S13t, S13bt: a Sponsor's map, its nodes and achievements are written in the Sponsor's language and translated
-- to the others. translations keeps every translation with the hash of the original it was made from
-- ({language: {field: {text, hash}}}, as a publication's; fields name, description and, a node's, certificate), which
-- the editor reads to mark the ones whose original changed. name, description and certificate_names keep what Takers
-- read: the original and the translations made from the present original (tree.SkillTexts). Rows written before keep
-- their texts; their other languages become translations of the original they were written beside when next saved.
ALTER TABLE qb_tree_version ADD COLUMN translations text;
ALTER TABLE qb_tree_node_def ADD COLUMN translations text;
-- A node granting an achievement issues its certificate under the achievement's name unless the Sponsor gave the
-- certificate a name of its own (S13t 「证书上的名称」, empty: the achievement's); certificate_own marks that one, which
-- is translated like the node's other texts. Who gets a certificate does not change.
ALTER TABLE qb_tree_node_def ADD COLUMN certificate_own boolean NOT NULL DEFAULT FALSE;
ALTER TABLE qb_achievement ADD COLUMN translations text;

-- The AI's translations of a Sponsor's map or achievements (SKILL_TEXTS, the job type qb.ai.translate): a job that
-- names no quiz, as a website draft's.
ALTER TABLE qb_ai_job DROP CONSTRAINT qb_ai_job_kind_check;
ALTER TABLE qb_ai_job ADD CONSTRAINT qb_ai_job_kind_check CHECK (kind IN ('QUESTIONS', 'COVER', 'TRANSLATION',
    'PUBLICATION_TEXTS', 'TRANSLATION_CHECK', 'SITE_PROFILE', 'COMPANY_NAME', 'SKILL_TEXTS'));
ALTER TABLE qb_ai_job DROP CONSTRAINT qb_ai_job_quiz;
ALTER TABLE qb_ai_job ADD CONSTRAINT qb_ai_job_quiz CHECK (quiz_id IS NOT NULL OR kind IN ('SITE_PROFILE',
    'COMPANY_NAME', 'SKILL_TEXTS'));
