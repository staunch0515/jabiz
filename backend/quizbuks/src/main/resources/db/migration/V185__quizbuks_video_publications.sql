-- Q127 (docs/quizbuks/plans/impl/Q127.md, the requester 2026-12-26): a publication that is one video and its title in
-- up to three languages, with no questions and no reward. It is a publication as the others (review, pause, who can
-- see it, what is set aside), told apart by its form; a taker who watched it long enough is recorded once.
--
-- The publication's table is append-only and sealed: columns are only added, the rows before stay as they were (no
-- form: a quiz or a survey, as every publication until now).
ALTER TABLE qb_publication_version
    ADD COLUMN form varchar(10) CHECK (form IN ('QUIZ', 'VIDEO')),
    -- The video, copied from the sponsor's library when it was picked (the asset it came from is kept beside it).
    ADD COLUMN video varchar(2000),
    ADD COLUMN video_duration_sec numeric(5, 0) CHECK (video_duration_sec > 0),
    ADD COLUMN video_vertical boolean,
    ADD COLUMN video_asset_id varchar(36),
    -- One line under the title, in the base language (the others in translations).
    ADD COLUMN lead varchar(160),
    -- How many takers the sponsor plans to reach: the publication ends when as many watched it.
    ADD COLUMN views_planned numeric(9, 0) CHECK (views_planned > 0),
    -- The quiz draft made from it ("add questions to this video").
    ADD COLUMN questions_quiz_id varchar(36);

-- A video publication pays nothing: its reward method is NONE, which only its own processes write (the integrity
-- seal's digest reads the values, not the constraint: decision D58; as V33 did for CHANNEL).
ALTER TABLE qb_publication_version DROP CONSTRAINT qb_publication_version_reward_method_check;
ALTER TABLE qb_publication_version ADD CONSTRAINT qb_publication_version_reward_method_check
    CHECK (reward_method IN ('PLATFORM', 'SPONSOR_CASH', 'OFFLINE_REDEEM', 'DIGITAL_PRIZE', 'CHANNEL', 'NONE'));

-- The card (an ordinary table): a video publication's has no version, its kind is VIDEO and it carries the planned
-- viewers (changed by a top-up, as the exposures bought are).
ALTER TABLE qb_publication_card DROP CONSTRAINT qb_publication_card_reward_method_check;
ALTER TABLE qb_publication_card ADD CONSTRAINT qb_publication_card_reward_method_check
    CHECK (reward_method IN ('PLATFORM', 'SPONSOR_CASH', 'OFFLINE_REDEEM', 'DIGITAL_PRIZE', 'CHANNEL', 'NONE'));
ALTER TABLE qb_publication_card DROP CONSTRAINT qb_publication_card_kind_check;
ALTER TABLE qb_publication_card ADD CONSTRAINT qb_publication_card_kind_check
    CHECK (kind IN ('QUIZ', 'SURVEY', 'VIDEO'));
ALTER TABLE qb_publication_card ALTER COLUMN version_id DROP NOT NULL;
ALTER TABLE qb_publication_card ADD COLUMN views_planned numeric(9, 0) CHECK (views_planned > 0);
-- The minute's job ends the video publications whose viewers reached the plan: only the cards with one are looked at.
CREATE INDEX qb_publication_card_views_idx ON qb_publication_card (went_on_at)
    WHERE views_planned IS NOT NULL AND status <> 'ENDED';

-- A taker watched a video publication long enough: one row per publication and taker, written once by
-- QB_VIDEO_VIEW_REPORT and never changed. An ordinary table, never written under a publication's, start or wallet
-- lock; ids only (it stays when the taker's account is deleted, as the attempts and the exposures do). No counter row:
-- the viewers of a publication are its rows, counted through the index (many takers at once would wait on one row).
CREATE TABLE qb_video_view (
    view_id        varchar(36)   PRIMARY KEY,
    publication_id varchar(36)   NOT NULL,
    user_id        varchar(128)  NOT NULL,
    publisher_id   varchar(128)  NOT NULL,
    viewed_at      timestamptz   NOT NULL,
    surface        varchar(10)   NOT NULL CHECK (surface IN ('MODE', 'PAGE')),
    counted_sec    numeric(6, 0) NOT NULL CHECK (counted_sec >= 0),
    timer          varchar(10)   CHECK (timer IN ('PLAYER', 'SCREEN')),
    created_at     timestamptz   NOT NULL,
    version        bigint        NOT NULL,
    CONSTRAINT uk_qb_video_view_publication_user UNIQUE (publication_id, user_id)
);
-- The settlement, the end at the planned viewers and the viewers of each day.
CREATE INDEX qb_video_view_publication_idx ON qb_video_view (publication_id, viewed_at);
-- The taker's history and what their home leaves out.
CREATE INDEX qb_video_view_user_idx ON qb_video_view (user_id, viewed_at DESC);
-- The sponsor's figures.
CREATE INDEX qb_video_view_publisher_idx ON qb_video_view (publisher_id, viewed_at);

-- The video of a video publication is a place filled from the library.
ALTER TABLE qb_asset_use DROP CONSTRAINT qb_asset_use_target_check;
ALTER TABLE qb_asset_use ADD CONSTRAINT qb_asset_use_target_check CHECK (target_kind IN ('MATERIAL', 'QUESTION_IMAGE',
    'OPTION_IMAGE', 'QUIZ_COVER', 'QUIZ_INTRO', 'PUBLICATION_COVER', 'PUBLICATION_REDEEM', 'PUBLICATION_DIGITAL',
    'PUBLICATION_REFERRAL', 'PUBLICATION_PRIZE', 'PUBLICATION_VIDEO'));

-- An invited taker who watched an invited video publication.
ALTER TABLE qb_invitation DROP CONSTRAINT qb_invitation_status_check;
ALTER TABLE qb_invitation ADD CONSTRAINT qb_invitation_status_check
    CHECK (status IN ('ADDED', 'QUEUED', 'SENT', 'STARTED', 'ANSWERED', 'BOUNCED', 'VIEWED'));
