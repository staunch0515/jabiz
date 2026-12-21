-- QB0-QB6 (docs/quizbuks/plans/impl/QB-QUESTION-BANK.md): groups of a quiz's questions and the draw by group. Only
-- columns are added to the append-only tables (D58).
-- The groups of a quiz, in their order: a JSON list of {"id","name"}; none without groups. A version keeps them in its
-- snapshot (written only when there are any, so the hashes of the versions before stay as they were).
ALTER TABLE qb_quiz_version ADD COLUMN question_groups text;
-- The group a question is in (one at most, QB0 rule 1; none is ungrouped), and whether the AI wrote it and the sponsor
-- has not confirmed it yet (rule 8: a version does not keep such a question); none (as every question so far) is
-- confirmed.
ALTER TABLE qb_question_version ADD COLUMN group_id varchar(36);
ALTER TABLE qb_question_version ADD COLUMN ai_unconfirmed boolean;
-- A publication's draw by group: how many questions of each group (JSON {"<group>":n,"UNGROUPED":m}), frozen with the
-- policy and copied to the card; its pick_count is then their sum (as the draw by difficulty, F-S7).
ALTER TABLE qb_publication_version ADD COLUMN pick_by_group text;
ALTER TABLE qb_publication_card ADD COLUMN pick_by_group text;
