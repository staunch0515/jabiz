-- Q119b (docs/quizbuks/plans/impl/Q119b.md §2): a question's explanation, written by the Sponsor and shown to a Taker
-- on the answers' page once the attempt is finished. Markdown, at most 2,000 characters; none when not written. Only a
-- column is added to the append-only table (D58). Its translations are rows of qb_content_translation as the stem's.
ALTER TABLE qb_question_version ADD COLUMN explanation varchar(2000);
