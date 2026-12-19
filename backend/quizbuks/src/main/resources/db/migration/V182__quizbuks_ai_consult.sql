-- The AI consultation (需求方 2026-12-18; boards B11, B12 of the business site's canvas, SAI of the Sponsor's canvas).
--
-- Ordinary tables, never append-only: a Sponsor's consultations are deleted with their account (platform decision
-- D62) and every consultation after a year (RetentionPolicy). Written by the consultation's processes and the AI job's
-- outcomes only (every change audited by the platform); ids only, no foreign keys (as the AI help's).

-- One consultation: a business-site visitor's (a random key their browser keeps and the hash of the round's secret,
-- nothing else of them) or a Sponsor's; what the AI made of it, for the administrators' page.
CREATE TABLE qb_ai_consult (
    consult_id       varchar(36)    PRIMARY KEY,
    channel          varchar(10)    NOT NULL CHECK (channel IN ('VISITOR', 'SPONSOR')),
    sponsor_id       varchar(128),
    visitor_key      varchar(36),
    token_hash       varchar(64),
    language         varchar(5)     NOT NULL,
    answers          numeric(4, 0)  NOT NULL CHECK (answers >= 0),
    status           varchar(10)    NOT NULL CHECK (status IN ('OPEN', 'PLANNED')),
    industry         varchar(100),
    pain             varchar(200),
    summary          varchar(1000),
    became_sponsor   boolean        NOT NULL,
    created_at       timestamptz    NOT NULL,
    last_activity_at timestamptz    NOT NULL,
    version          bigint         NOT NULL,
    CHECK (channel <> 'SPONSOR' OR (sponsor_id IS NOT NULL AND visitor_key IS NULL AND token_hash IS NULL
        AND NOT became_sponsor)),
    CHECK (channel <> 'VISITOR' OR (sponsor_id IS NULL AND visitor_key IS NOT NULL AND token_hash IS NOT NULL))
);
-- The administrators' page (newest first, the week's figures) and the retention.
CREATE INDEX qb_ai_consult_created_idx ON qb_ai_consult (created_at DESC);
-- A Sponsor's own consultations (their drawer; the erasure).
CREATE INDEX qb_ai_consult_sponsor_idx ON qb_ai_consult (sponsor_id, created_at DESC) WHERE sponsor_id IS NOT NULL;
-- One visitor's rounds (B12 "同一访客另有 1 轮"; the "became a Sponsor" mark).
CREATE INDEX qb_ai_consult_visitor_idx ON qb_ai_consult (visitor_key) WHERE visitor_key IS NOT NULL;

-- A consultation's messages in order: the AI's (its JSON document) and the person's answers (with their job).
CREATE TABLE qb_ai_consult_message (
    message_id  varchar(36)     PRIMARY KEY,
    consult_id  varchar(36)     NOT NULL,
    sponsor_id  varchar(128),
    seq         numeric(4, 0)   NOT NULL CHECK (seq >= 1),
    role        varchar(10)     NOT NULL CHECK (role IN ('AI', 'PERSON')),
    body        varchar(16000)  NOT NULL,
    job_id      varchar(36),
    ai_job_id   varchar(36),
    job_status  varchar(10)     CHECK (job_status IN ('QUEUED', 'ANSWERED', 'FAILED')),
    created_at  timestamptz     NOT NULL,
    version     bigint          NOT NULL,
    CONSTRAINT uk_qb_ai_consult_message_seq UNIQUE (consult_id, seq)
);
-- The erasure of a Sponsor's messages.
CREATE INDEX qb_ai_consult_message_sponsor_idx ON qb_ai_consult_message (sponsor_id) WHERE sponsor_id IS NOT NULL;
-- The answer an AI job's outcome finds.
CREATE INDEX qb_ai_consult_message_job_idx ON qb_ai_consult_message (job_id) WHERE job_id IS NOT NULL;
-- The retention.
CREATE INDEX qb_ai_consult_message_created_idx ON qb_ai_consult_message (created_at);

-- A Sponsor's consultation is an AI job of their own (CONSULT, the job type qb.ai.consult), charged to their AI credit
-- as every request: it names no quiz, and an answered one ends ANSWERED (nothing waits for the Sponsor's review).
ALTER TABLE qb_ai_job DROP CONSTRAINT qb_ai_job_kind_check;
ALTER TABLE qb_ai_job ADD CONSTRAINT qb_ai_job_kind_check CHECK (kind IN ('QUESTIONS', 'COVER', 'TRANSLATION',
    'PUBLICATION_TEXTS', 'TRANSLATION_CHECK', 'SITE_PROFILE', 'COMPANY_NAME', 'SKILL_TEXTS', 'CONSULT'));
ALTER TABLE qb_ai_job DROP CONSTRAINT qb_ai_job_quiz;
ALTER TABLE qb_ai_job ADD CONSTRAINT qb_ai_job_quiz CHECK (quiz_id IS NOT NULL OR kind IN ('SITE_PROFILE',
    'COMPANY_NAME', 'SKILL_TEXTS', 'CONSULT'));
ALTER TABLE qb_ai_job DROP CONSTRAINT qb_ai_job_status_check;
ALTER TABLE qb_ai_job ADD CONSTRAINT qb_ai_job_status_check CHECK (status IN ('QUEUED', 'READY', 'FAILED',
    'CANCELLED', 'ACCEPTED', 'DISCARDED', 'EXPIRED', 'ANSWERED'));
