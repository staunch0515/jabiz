-- The audience conditions as data (docs/quizbuks/plans/impl/AUDIENCE-PLUGINS.md). qb_audience_rule says of every condition
-- whether sponsors may use it, whether it is charged for and its place; a condition takers answer themselves is now
-- wholly a row of it: its names, what the profile asks (question; the name when none), how it is answered (answer_kind)
-- and its options or bounds. Headquarters add and change these in the administration. A row without an answer_kind is
-- about a condition made by a folder of the code (audience/<key>), which keeps what it is there.
ALTER TABLE qb_audience_rule ADD COLUMN name jsonb;
ALTER TABLE qb_audience_rule ADD COLUMN question jsonb;
ALTER TABLE qb_audience_rule ADD COLUMN answer_kind varchar(8);
ALTER TABLE qb_audience_rule ADD COLUMN options text;
ALTER TABLE qb_audience_rule ADD COLUMN unit jsonb;
ALTER TABLE qb_audience_rule ADD COLUMN min_value numeric(6, 0);
ALTER TABLE qb_audience_rule ADD COLUMN max_value numeric(6, 0);
ALTER TABLE qb_audience_rule ADD COLUMN code_chars varchar(8);
ALTER TABLE qb_audience_rule ADD CONSTRAINT qb_audience_rule_kind_check
    CHECK (answer_kind IN ('SINGLE', 'MULTI', 'NUMBER', 'CODE', 'YEAR'));
ALTER TABLE qb_audience_rule ADD CONSTRAINT qb_audience_rule_definition_check
    CHECK (answer_kind IS NULL OR name IS NOT NULL);
-- A number's bounds, a code's least and most characters, a year's least and most age.
ALTER TABLE qb_audience_rule ADD CONSTRAINT qb_audience_rule_bounds_check
    CHECK ((coalesce(answer_kind, '') IN ('NUMBER', 'CODE', 'YEAR')) = (min_value IS NOT NULL AND max_value IS NOT NULL)
        AND (coalesce(answer_kind, '') = 'CODE') = (code_chars IS NOT NULL) AND (min_value IS NULL OR min_value <= max_value));

-- A condition worked out with parameters (a topic's recent level) keeps them as JSON instead of an option or a range.
ALTER TABLE qb_publication_criterion ADD COLUMN params text;
DO $$
DECLARE c record;
BEGIN
    FOR c IN SELECT conname FROM pg_constraint
             WHERE conrelid = 'qb_publication_criterion'::regclass AND contype = 'c'
               AND pg_get_constraintdef(oid) LIKE '%value_code%'
    LOOP
        EXECUTE format('ALTER TABLE qb_publication_criterion DROP CONSTRAINT %I', c.conname);
    END LOOP;
END $$;
ALTER TABLE qb_publication_criterion ADD CONSTRAINT qb_publication_criterion_value_check
    CHECK (num_nonnulls(value_code, min_value, params) = 1
        AND num_nonnulls(min_value, max_value, measure) IN (0, 3));
-- "Time as a learner" is now worked out in months by its own calculation, a number like the others.
UPDATE qb_publication_criterion SET measure = 'VALUE' WHERE measure = 'MONTHS_SINCE';
ALTER TABLE qb_publication_criterion DROP CONSTRAINT qb_publication_criterion_measure_check;
ALTER TABLE qb_publication_criterion ADD CONSTRAINT qb_publication_criterion_measure_check
    CHECK (measure IN ('VALUE', 'YEARS_SINCE'));

-- The four conditions takers answered until now, as they were (a year of birth, for an age: only age is asked so). Where
-- headquarters set one before, whether it is offered, charged for and where it stands stay as set.
INSERT INTO qb_audience_rule (rule_key, enabled, billable, sort_order, updated_at, updated_by, version, name, question,
    answer_kind, options, unit, min_value, max_value) VALUES
    ('age', true, true, 30, now(), 'qb-setup', 0, '{"zh": "年龄", "en": "Age", "ja": "年齢"}',
     '{"zh": "出生年份", "en": "Year of birth", "ja": "生まれた年"}', 'YEAR',
     NULL,
     '{"zh": "岁", "en": "years", "ja": "歳"}', 13, 100),
    ('gender', true, true, 40, now(), 'qb-setup', 0, '{"zh": "性别", "en": "Gender", "ja": "性別"}',
     NULL, 'SINGLE',
     '[{"code": "FEMALE", "name": {"zh": "女", "en": "Female", "ja": "女性"}}, {"code": "MALE", "name": {"zh": "男", "en": "Male", "ja": "男性"}}, {"code": "OTHER", "name": {"zh": "其他", "en": "Other", "ja": "その他"}}, {"code": "NO_ANSWER", "name": {"zh": "不回答", "en": "Prefer not to say", "ja": "回答しない"}}]',
     NULL, NULL, NULL),
    ('occupation', true, true, 60, now(), 'qb-setup', 0, '{"zh": "职业", "en": "Occupation", "ja": "職業"}',
     NULL, 'SINGLE',
     '[{"code": "STUDENT", "name": {"zh": "学生", "en": "Student", "ja": "学生"}}, {"code": "EMPLOYEE", "name": {"zh": "公司职员", "en": "Company employee", "ja": "会社員"}}, {"code": "CIVIL_SERVANT", "name": {"zh": "公务员", "en": "Public servant", "ja": "公務員"}}, {"code": "SELF_EMPLOYED", "name": {"zh": "自营业者", "en": "Self-employed", "ja": "自営業"}}, {"code": "PART_TIME", "name": {"zh": "兼职", "en": "Part-time", "ja": "パート・アルバイト"}}, {"code": "HOMEMAKER", "name": {"zh": "家庭主妇/主夫", "en": "Homemaker", "ja": "専業主婦・主夫"}}, {"code": "RETIRED", "name": {"zh": "退休", "en": "Retired", "ja": "退職"}}, {"code": "OTHER", "name": {"zh": "其他", "en": "Other", "ja": "その他"}}]',
     NULL, NULL, NULL),
    ('interest', true, true, 70, now(), 'qb-setup', 0, '{"zh": "兴趣", "en": "Interests", "ja": "興味・関心"}',
     NULL, 'MULTI',
     '[{"code": "FOOD", "name": {"zh": "美食", "en": "Food", "ja": "グルメ"}}, {"code": "TEA", "name": {"zh": "茶", "en": "Tea", "ja": "お茶"}}, {"code": "TRAVEL", "name": {"zh": "旅行", "en": "Travel", "ja": "旅行"}}, {"code": "TECHNOLOGY", "name": {"zh": "科技", "en": "Technology", "ja": "テクノロジー"}}, {"code": "CULTURE", "name": {"zh": "文化艺术", "en": "Arts and culture", "ja": "文化・芸術"}}, {"code": "SPORTS", "name": {"zh": "运动", "en": "Sports", "ja": "スポーツ"}}, {"code": "FASHION", "name": {"zh": "时尚", "en": "Fashion", "ja": "ファッション"}}, {"code": "BEAUTY", "name": {"zh": "美容", "en": "Beauty", "ja": "美容"}}, {"code": "FINANCE", "name": {"zh": "理财投资", "en": "Money and investing", "ja": "お金・投資"}}, {"code": "PARENTING", "name": {"zh": "育儿", "en": "Parenting", "ja": "子育て"}}, {"code": "GAMES", "name": {"zh": "游戏", "en": "Games", "ja": "ゲーム"}}, {"code": "MUSIC", "name": {"zh": "音乐", "en": "Music", "ja": "音楽"}}, {"code": "BOOKS", "name": {"zh": "读书", "en": "Books", "ja": "読書"}}, {"code": "OUTDOORS", "name": {"zh": "户外", "en": "Outdoors", "ja": "アウトドア"}}, {"code": "PETS", "name": {"zh": "宠物", "en": "Pets", "ja": "ペット"}}]',
     NULL, NULL, NULL)
ON CONFLICT (rule_key) DO UPDATE SET name = excluded.name, question = excluded.question,
    answer_kind = excluded.answer_kind, options = excluded.options, unit = excluded.unit,
    min_value = excluded.min_value, max_value = excluded.max_value;
