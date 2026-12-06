-- Q119q (board S19c): a custom item's short name, by language, shown where the item is named (the items' list, the
-- editor's title, the uses) while the question stays what takers are asked. The items made before get their question
-- as the name, cut to the name's length (30), language by language; the Sponsor shortens it in the editor.
ALTER TABLE qb_sponsor_criterion ADD COLUMN name jsonb;
UPDATE qb_sponsor_criterion c
SET name = coalesce((SELECT jsonb_object_agg(q.key, left(q.value, 30)) FROM jsonb_each_text(c.question) q),
    '{}'::jsonb);
ALTER TABLE qb_sponsor_criterion ALTER COLUMN name SET NOT NULL;
