-- Three languages, package 2 (boards S33i, S5bi): room for the other languages of texts that had one.
--
-- A Sponsor's company or brand: the name they wrote ("你填的", company) is the original, in company_language; the other
-- languages are in company_translations, as the introduction's are ({language: {company: {text, hash, origin,
-- confirmed}}}: hash of the original translated, origin AI or SPONSOR, confirmed for an AI row the Sponsor ticked).
-- company_untranslated: the name is the same in every language (no rows). The change of an approved Sponsor holds the
-- same three (Q119k). Rows written before this migration keep their name as the original: an empty company_language is
-- the onboarding's main language. Append-only table: columns are only added.
ALTER TABLE qb_sponsor_version ADD COLUMN company_language varchar(2);
ALTER TABLE qb_sponsor_version ADD COLUMN company_translations text;
ALTER TABLE qb_sponsor_version ADD COLUMN company_untranslated boolean;
ALTER TABLE qb_sponsor_version ADD COLUMN change_company_language varchar(2);
ALTER TABLE qb_sponsor_version ADD COLUMN change_company_translations text;
ALTER TABLE qb_sponsor_version ADD COLUMN change_company_untranslated boolean;

-- The application draft keeps the box "名字不翻译" (board S5bi, 先保存).
ALTER TABLE qb_sponsor_application_draft ADD COLUMN company_untranslated boolean;

-- An operator's name in the other languages ({language: text}, the shape of the platform's I18nText, without the name's
-- own language), written by whoever edits the operator: no AI, no review.
ALTER TABLE qb_operator ADD COLUMN name_translations text;

-- A benefit's name in other languages, as above; a purchase keeps the offer's as its title's, as it keeps the name
-- (append-only: added only).
ALTER TABLE qb_benefit_offer ADD COLUMN name_translations text;
ALTER TABLE qb_benefit_purchase_version ADD COLUMN title_translations text;

-- The prize's description as the card said it in each language when the attempt finished ({language: text}, from the
-- card's frozen translations), beside the description in the publication's base language.
ALTER TABLE qb_redemption_version ADD COLUMN description_translations text;
ALTER TABLE qb_digital_prize_version ADD COLUMN description_translations text;

-- The AI's names of a company (COMPANY_NAME, the job type qb.ai.company-name): a job that names no quiz, as a website
-- draft's.
ALTER TABLE qb_ai_job DROP CONSTRAINT qb_ai_job_kind_check;
ALTER TABLE qb_ai_job ADD CONSTRAINT qb_ai_job_kind_check CHECK (kind IN ('QUESTIONS', 'COVER', 'TRANSLATION',
    'PUBLICATION_TEXTS', 'TRANSLATION_CHECK', 'SITE_PROFILE', 'COMPANY_NAME'));
ALTER TABLE qb_ai_job DROP CONSTRAINT qb_ai_job_quiz;
ALTER TABLE qb_ai_job ADD CONSTRAINT qb_ai_job_quiz CHECK (quiz_id IS NOT NULL OR kind IN ('SITE_PROFILE',
    'COMPANY_NAME'));
