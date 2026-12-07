-- Q119r (board S11 「加条件」): more criteria. A city is an option of the city list, its country first ("CN:上海"),
-- and a platform achievement its id: both longer than the 32 an option had, so the option columns take 64. The
-- criterion "tenure" (months since becoming a scholar) is a range read as the months since a month, so a condition's
-- measure may be MONTHS_SINCE. Both tables are ordinary (not append-only).
ALTER TABLE qb_profile_attribute ALTER COLUMN value_code TYPE varchar(64);
ALTER TABLE qb_publication_criterion ALTER COLUMN value_code TYPE varchar(64);
ALTER TABLE qb_publication_criterion DROP CONSTRAINT qb_publication_criterion_measure_check;
ALTER TABLE qb_publication_criterion ADD CONSTRAINT qb_publication_criterion_measure_check
    CHECK (measure IN ('VALUE', 'YEARS_SINCE', 'MONTHS_SINCE'));
