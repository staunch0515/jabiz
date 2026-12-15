/*---
id: qb.app.ledger
description: "The taker's transactions (U-51, U-52), newest first - rewards paid and pending (T1, ⑯ - with the Sponsor who paid them), transfers to their Stripe account or (Q13b) bank account (T1 - which, the bank's name and the number masked), and (Q88b) entry fees paid"
entities: [QbAttempt, QbPublicationCard, QbTransfer, QbSponsor]
datasets:
  QbAttempt: urn:jabiz:dataset:taker:QbAttempt
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbTransfer: urn:jabiz:dataset:taker:QbTransfer
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
params:
  q: { kind: { type: text, maxLength: 100 }, description: Only transactions whose publication's name or quiz title contains this text }
results:
  entryId:       { kind: { type: text, maxLength: 64 } }
  type:          { kind: { type: text, maxLength: 20 } }
  status:        { kind: { type: text, maxLength: 20 } }
  amount:        { kind: { type: monetary, currency: JPY, scale: 0 } }
  occurredAt:    { kind: { type: temporal, role: EVENT_TIME } }
  publicationId: { from: QbAttempt.publicationId }
  name:          { from: QbPublicationCard.name }
  quizTitle:     { from: QbPublicationCard.quizTitle }
  sponsorCompany: { from: QbSponsor.company }
  sponsorAvatar: { from: QbSponsor.avatar }
  method:        { from: QbTransfer.method }
  bankName:      { from: QbTransfer.bankName }
  accountNumber: { from: QbTransfer.accountNumber }
list:
  filters: [type, status, occurredAt, amount]
  sorts:   [occurredAt, amount]
  defaultSort: { field: occurredAt, asc: false }
  key: [entryId]
permissions: [qb.me]
---*/
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3).
-- A reward is COMPLETED once paid (what the taker received: the reward less the commission) and PROCESSING while it
-- waits for its sponsor (the reward before the commission). A transfer (Q6b) is PROCESSING until Stripe made it
-- (review, sending, in doubt), COMPLETED once sent, FAILED when it failed or was rejected (the money is back on the
-- balance) and REVERSED when Stripe reversed it; its amount is what left the balance. A text search finds rewards
-- only (transfers have no publication). The text is found as written: strpos takes it literally.
SELECT
    CAST(m.{{QbAttempt.attemptId}} AS varchar(64)) AS entryId,
    CAST('REWARD' AS varchar(20))                 AS type,
    CAST(CASE WHEN m.{{QbAttempt.rewardStatus}} = 'PAID' THEN 'COMPLETED' ELSE 'PROCESSING' END AS varchar(20))
                                                  AS status,
    CASE WHEN m.{{QbAttempt.rewardStatus}} = 'PAID'
         THEN m.{{QbAttempt.reward}} - coalesce(m.{{QbAttempt.fee}}, 0)
         ELSE m.{{QbAttempt.reward}} END          AS amount,
    coalesce(m.{{QbAttempt.rewardPaidAt}}, m.{{QbAttempt.submittedAt}}) AS occurredAt,
    m.{{QbAttempt.publicationId}}                 AS publicationId,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', CAST(:__language AS text), CAST(c.{{QbPublicationCard.name}} AS text)) AS name,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'quizTitle', CAST(:__language AS text), CAST(c.{{QbPublicationCard.quizTitle}} AS text)) AS quizTitle,
    CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
         ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
             sp.{{QbSponsor.company}}) END AS sponsorCompany,
    sp.{{QbSponsor.avatar}}                       AS sponsorAvatar,
    CAST(NULL AS varchar(20))                     AS method,
    CAST(NULL AS varchar(100))                    AS bankName,
    CAST(NULL AS varchar(7))                      AS accountNumber
FROM {{QbAttempt}} m
JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = m.{{QbAttempt.publicationId}}
LEFT JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = c.{{QbPublicationCard.publisherId}}
WHERE m.{{QbAttempt.rewardStatus}} IN ('PAID', 'PENDING')
  AND m.{{QbAttempt.reward}} > 0
  AND (CAST(:q AS text) IS NULL
       OR strpos(lower(c.{{QbPublicationCard.name}}), lower(CAST(:q AS text))) > 0
       OR strpos(lower(c.{{QbPublicationCard.quizTitle}}), lower(CAST(:q AS text))) > 0
       OR strpos(lower(qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', CAST(:__language AS text), CAST(c.{{QbPublicationCard.name}} AS text))), lower(CAST(:q AS text))) > 0
       OR strpos(lower(qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'quizTitle', CAST(:__language AS text), CAST(c.{{QbPublicationCard.quizTitle}} AS text))), lower(CAST(:q AS text))) > 0)
UNION ALL
SELECT
    CAST(t.{{QbTransfer.transferId}} AS varchar(64)) AS entryId,
    CAST('TRANSFER' AS varchar(20))                 AS type,
    CAST(CASE WHEN t.{{QbTransfer.status}} = 'SENT' THEN 'COMPLETED'
              WHEN t.{{QbTransfer.status}} IN ('FAILED', 'REJECTED') THEN 'FAILED'
              WHEN t.{{QbTransfer.status}} = 'REVERSED' THEN 'REVERSED'
              ELSE 'PROCESSING' END AS varchar(20)) AS status,
    t.{{QbTransfer.amount}}                         AS amount,
    coalesce(t.{{QbTransfer.sentAt}}, t.{{QbTransfer.createdAt}}) AS occurredAt,
    CAST(NULL AS uuid)                              AS publicationId,
    CAST(NULL AS varchar(100))                      AS name,
    CAST(NULL AS varchar(100))                      AS quizTitle,
    CAST(NULL AS varchar(200))                      AS sponsorCompany,
    CAST(NULL AS uuid)                              AS sponsorAvatar,
    t.{{QbTransfer.method}}                         AS method,
    t.{{QbTransfer.bankName}}                       AS bankName,
    t.{{QbTransfer.accountNumber}}                  AS accountNumber
FROM {{QbTransfer}} t
WHERE CAST(:q AS text) IS NULL
UNION ALL
-- Q88b: an entry fee paid at the start of an attempt (COMPLETED at once: nothing is refunded, D-Q88-13); the amount is
-- what left the balance.
SELECT
    CAST('fee:' || m.{{QbAttempt.attemptId}} AS varchar(64)) AS entryId,
    CAST('ENTRY_FEE' AS varchar(20))              AS type,
    CAST('COMPLETED' AS varchar(20))              AS status,
    m.{{QbAttempt.entryFee}}                      AS amount,
    m.{{QbAttempt.startedAt}}                     AS occurredAt,
    m.{{QbAttempt.publicationId}}                 AS publicationId,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', CAST(:__language AS text), CAST(c.{{QbPublicationCard.name}} AS text)) AS name,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'quizTitle', CAST(:__language AS text), CAST(c.{{QbPublicationCard.quizTitle}} AS text)) AS quizTitle,
    CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
         ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
             sp.{{QbSponsor.company}}) END AS sponsorCompany,
    sp.{{QbSponsor.avatar}}                       AS sponsorAvatar,
    CAST(NULL AS varchar(20))                     AS method,
    CAST(NULL AS varchar(100))                    AS bankName,
    CAST(NULL AS varchar(7))                      AS accountNumber
FROM {{QbAttempt}} m
JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = m.{{QbAttempt.publicationId}}
LEFT JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = c.{{QbPublicationCard.publisherId}}
WHERE m.{{QbAttempt.entryFee}} > 0
  AND (CAST(:q AS text) IS NULL
       OR strpos(lower(c.{{QbPublicationCard.name}}), lower(CAST(:q AS text))) > 0
       OR strpos(lower(c.{{QbPublicationCard.quizTitle}}), lower(CAST(:q AS text))) > 0
       OR strpos(lower(qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', CAST(:__language AS text), CAST(c.{{QbPublicationCard.name}} AS text))), lower(CAST(:q AS text))) > 0
       OR strpos(lower(qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'quizTitle', CAST(:__language AS text), CAST(c.{{QbPublicationCard.quizTitle}} AS text))), lower(CAST(:q AS text))) > 0)
