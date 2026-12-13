/*---
id: qb.system.become-sponsor-grants-due
description: >-
  Q124: the Sponsors whose grant of becoming a Sponsor is still to be made (the items of the daily job
  qb.become-sponsor-grant-retry): approved, not banned, a pass of the gate quiz (recorded, or of the publication the parameter
  qb.become-sponsor.publication names), and no onboarding lot yet. The approval's event grants it at once; this catches what it missed (a ban at the
  approval lifted since, a failed delivery).
entities: [SysParam, QbAttempt, QbBecomeSponsorPass, QbSponsor, QbUserBan, QbFeeCreditGrant]
datasets:
  SysParam: urn:jabiz:dataset:now:SysParam
  QbAttempt: urn:jabiz:dataset:default:QbAttempt
  QbBecomeSponsorPass: urn:jabiz:dataset:default:QbBecomeSponsorPass
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbUserBan: urn:jabiz:dataset:default:QbUserBan
  QbFeeCreditGrant: urn:jabiz:dataset:default:QbFeeCreditGrant
results:
  sponsorId: { from: QbSponsor.userId }
list:
  sorts: [sponsorId]
  defaultSort: { field: sponsorId, asc: true }
  key: [sponsorId]
permissions: [qb.fee.system]
---*/
-- The same rule as fee.GatePassGrants#due, which the item runs again under the Sponsor's wallet lock. A pass made
-- while the grants were off is listed and grants nothing (the item says OFF): rare, as the switch is on from the
-- launch. The lot's key is the onboarding's, shared with the operator's manual grant (at most one of them).
WITH param AS (
    SELECT lower(btrim(max(CAST(p.{{SysParam.value}} AS text)))) AS value
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} = 'qb.become-sponsor.publication'
)
SELECT s.{{QbSponsor.userId}} AS sponsorId
FROM {{QbSponsor}} s, param
WHERE param.value IS NOT NULL
  AND s.{{QbSponsor.reviewStatus}} = 'APPROVED'
  AND (EXISTS (SELECT 1 FROM {{QbBecomeSponsorPass}} r WHERE r.{{QbBecomeSponsorPass.userId}} = s.{{QbSponsor.userId}})
       OR EXISTS (SELECT 1 FROM {{QbAttempt}} a
                  WHERE a.{{QbAttempt.userId}} = s.{{QbSponsor.userId}} AND a.{{QbAttempt.passed}}
                    AND a.{{QbAttempt.round}} IS NOT NULL
                    AND CAST(a.{{QbAttempt.publicationId}} AS text) = param.value))
  AND NOT EXISTS (SELECT 1 FROM {{QbFeeCreditGrant}} g
                  WHERE g.{{QbFeeCreditGrant.sponsorId}} = s.{{QbSponsor.userId}}
                    AND g.{{QbFeeCreditGrant.sourceKey}} = 'onboarding')
  AND NOT EXISTS (SELECT 1 FROM {{QbUserBan}} b
                  WHERE CAST(b.{{QbUserBan.userId}} AS text) = s.{{QbSponsor.userId}} AND b.{{QbUserBan.banned}})
