/*---
id: qb.operator.recruits
description: >-
  Q124 (board O1, plan §1.9): who passed the gate quiz of becoming a Sponsor with one of the caller's operator's push
  codes since a moment, the latest first. Before applying only the name in their profile; once they applied to this
  operator (their assignment is the operator's), their company, when they applied, their review and their user id (the
  page's "Review"). Run only by QB_OPERATOR_RECRUITS, which gives the moment from the server's clock (the window is a
  limit, not the page's choice): its permission is the platform's own.
entities: [QbOperatorMember, QbOperatorPushCode, QbBecomeSponsorPass, QbProfile, QbSponsorOperator, QbSponsor]
datasets:
  QbOperatorMember: urn:jabiz:dataset:operator:QbOperatorMember
  QbOperatorPushCode: urn:jabiz:dataset:default:QbOperatorPushCode
  QbBecomeSponsorPass: urn:jabiz:dataset:operator:QbBecomeSponsorPass
  QbProfile: urn:jabiz:dataset:default:QbProfile
  QbSponsorOperator: urn:jabiz:dataset:default:QbSponsorOperator
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
params:
  since: { kind: { type: temporal, role: EVENT_TIME }, required: true, description: The first moment of the window }
results:
  name:         { from: QbProfile.displayName }
  passedAt:     { from: QbBecomeSponsorPass.passedAt }
  appliedAt:    { from: QbSponsor.submittedAt }
  reviewStatus: { from: QbSponsor.reviewStatus }
  company:      { from: QbSponsor.company }
  sponsorId:    { from: QbSponsor.userId }
personal: [name, company]
permissions: [qb.play.system]
---*/
-- The operator is the caller's own membership; the passes are read through the operator's entry scope as well (a pass
-- by another operator's code is not in the dataset). Nothing of a person who has not applied to this operator but the
-- name in their profile: no address, picture or user id (an operator reads no taker's profile, D-Q48-4; plan §1.9 and
-- board O1 list them by name). The company, the application and the review come from the Sponsors' dataset, limited to
-- the operator's own Sponsors, and only for an assignment to this operator: someone who passed by its code but was
-- assigned elsewhere (the code stopped and they fell back to the platform's operator) shows the name only.
WITH me AS (
    SELECT m.{{QbOperatorMember.operatorId}} AS operator_id FROM {{QbOperatorMember}} m
    WHERE m.{{QbOperatorMember.removedAt}} IS NULL LIMIT 1
), codes AS (
    SELECT c.{{QbOperatorPushCode.code}} AS code
    FROM {{QbOperatorPushCode}} c JOIN me ON c.{{QbOperatorPushCode.operatorId}} = me.operator_id
)
SELECT
    coalesce(p.{{QbProfile.displayName}}, s.{{QbSponsor.contactName}}) AS name,
    x.{{QbBecomeSponsorPass.passedAt}}  AS passedAt,
    s.{{QbSponsor.submittedAt}}         AS appliedAt,
    s.{{QbSponsor.reviewStatus}}        AS reviewStatus,
    s.{{QbSponsor.company}}             AS company,
    s.{{QbSponsor.userId}}              AS sponsorId
FROM {{QbBecomeSponsorPass}} x
JOIN codes ON codes.code = x.{{QbBecomeSponsorPass.pushCode}}
LEFT JOIN {{QbProfile}} p ON p.{{QbProfile.userId}} = x.{{QbBecomeSponsorPass.userId}}
LEFT JOIN {{QbSponsorOperator}} so ON so.{{QbSponsorOperator.userId}} = x.{{QbBecomeSponsorPass.userId}}
    AND so.{{QbSponsorOperator.operatorId}} = (SELECT operator_id FROM me)
LEFT JOIN {{QbSponsor}} s ON s.{{QbSponsor.userId}} = so.{{QbSponsorOperator.userId}}
    AND s.{{QbSponsor.submittedAt}} IS NOT NULL
WHERE x.{{QbBecomeSponsorPass.passedAt}} >= :since
