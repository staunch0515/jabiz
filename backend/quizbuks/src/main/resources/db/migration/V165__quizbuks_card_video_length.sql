-- P13 (2026-12): the card keeps how long its video is for every video the sponsor gave a length for, not only the one
-- to watch before answering (watching first is no longer required, Q121b; the App's pages show the length). From now
-- on the version's snapshot keeps every video's durationSec (QuizSnapshots) and PublicationEditing.cardVideo freezes
-- it on the card, or the shared video's (F-S12). The card is an ordinary table: the cards made before this are filled
-- here, from what was known when their version was saved. A length that cannot be told for certain stays none; none is
-- ever guessed.
--
-- 1. A shared video on the card (and no video to watch, which would have taken the card): its length, which every
--    shared video has (qb_shared_video.duration_sec is required and never changes).
UPDATE qb_publication_card c
SET video_duration_sec = s.duration_sec
FROM qb_shared_video s
WHERE c.video_duration_sec IS NULL
  AND c.video IS NOT NULL
  AND NOT c.watch_required
  AND s.shared_video_id = c.shared_video_id;

-- 2. Otherwise the card's video is one of its version's video materials. The snapshots kept the length of the video to
--    watch only, so each other video material's length is read from the quiz's draft as it stood when the version was
--    saved: the latest change made by then of each base-language video material of the quiz with the same address (a
--    snapshot keeps the base materials with the draft's address); when several such materials stood, they must all
--    have the same length. Which material's player the card shows cannot be told in SQL (VideoEmbeds), so a card is
--    filled only when every video material of its version has a known length and they are all the same; any other
--    card stays none.
WITH version AS (
    SELECT c.publication_id, v.quiz_id, v.created_time, CAST(v.content AS jsonb) AS content
    FROM qb_publication_card c
    JOIN qb_quiz_version_version v ON v.version_id = c.version_id
        AND v.version_no = (SELECT min(w.version_no) FROM qb_quiz_version_version w WHERE w.version_id = c.version_id)
    WHERE c.video_duration_sec IS NULL
      AND c.video IS NOT NULL
      AND (c.shared_video_id IS NULL OR c.watch_required)
),
video AS (
    SELECT s.publication_id, COALESCE(
        CASE WHEN jsonb_typeof(m.material -> 'durationSec') = 'number'
            THEN CAST(m.material ->> 'durationSec' AS numeric(5, 0)) END,
        (SELECT CASE WHEN count(*) > 0 AND count(*) = count(mv.duration_sec)
                      AND count(DISTINCT mv.duration_sec) = 1 THEN min(mv.duration_sec) END
         FROM qb_material_version mv
         WHERE mv.quiz_id = s.quiz_id
           AND mv.kind = 'VIDEO_LINK'
           AND mv.variant_of IS NULL
           AND mv.url = m.material ->> 'url'
           AND mv.created_time <= s.created_time
           AND NOT mv.is_deleted
           AND NOT EXISTS (
               SELECT 1 FROM qb_material_version later
               WHERE later.material_id = mv.material_id
                 AND later.version_no > mv.version_no
                 AND later.created_time <= s.created_time))) AS duration_sec
    FROM version s
    CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(s.content -> 'materials') = 'array' THEN s.content -> 'materials'
            ELSE '[]'::jsonb END) AS m(material)
    WHERE m.material ->> 'kind' = 'VIDEO_LINK'
      AND m.material ->> 'url' IS NOT NULL
),
known AS (
    SELECT publication_id, min(duration_sec) AS duration_sec
    FROM video
    GROUP BY publication_id
    HAVING count(*) = count(duration_sec) AND count(DISTINCT duration_sec) = 1
)
UPDATE qb_publication_card c
SET video_duration_sec = k.duration_sec
FROM known k
WHERE c.publication_id = k.publication_id
  AND c.video_duration_sec IS NULL;
