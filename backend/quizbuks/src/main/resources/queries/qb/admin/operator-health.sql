/*---
id: qb.admin.operator-health
description: "What is wrong with the operators' structure (F-S1), one row a problem: no default operator (sponsors cannot sign up), a sponsor no operator looks after, an active operator without exactly one own sponsor, an active operator with fewer than two members who can review (holding QB_OPERATOR and not kept from approvals by a published separation-of-duties rule; its own sponsor's publications then have nobody to review them); empty when all is well"
entities: [QbSponsor, QbSponsorOperator, QbOperator, QbOperatorMember, SecUserRole, SecRole, SecRolePermission, SysSodRule]
datasets:
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorOperator: urn:jabiz:dataset:default:QbSponsorOperator
  QbOperator: urn:jabiz:dataset:default:QbOperator
  QbOperatorMember: urn:jabiz:dataset:default:QbOperatorMember
results:
  checkCode:    { kind: { type: text, maxLength: 30 } }
  operatorId:   { kind: { type: text, maxLength: 36 } }
  operatorName: { kind: { type: text, maxLength: 200 } }
  sponsorId:    { kind: { type: text, maxLength: 128 } }
  found:        { kind: { type: numeric, precision: 9, scale: 0 } }
list:
  sorts: [checkCode]
  defaultSort: { field: checkCode, asc: true }
  key: [checkCode, operatorId, sponsorId]
permissions: [qb.admin.operators.read]
---*/
-- One statement, one snapshot. The daily job QB_OPERATOR_CHECK_RUN asks headquarters when it returns anything; the
-- operators' page shows the same rows.
-- NO_DEFAULT_OPERATOR: no active default operator, so nobody can sign up as a sponsor; found is 0.
SELECT CAST('NO_DEFAULT_OPERATOR' AS varchar(30)) AS checkCode,
       CAST(NULL AS varchar(36)) AS operatorId,
       CAST(NULL AS varchar(200)) AS operatorName,
       CAST(NULL AS varchar(128)) AS sponsorId,
       CAST(0 AS numeric) AS found
WHERE NOT EXISTS (SELECT 1 FROM {{QbOperator}} d
                  WHERE d.{{QbOperator.defaultForNew}} AND d.{{QbOperator.status}} = 'ACTIVE')
UNION ALL
-- NO_OPERATOR: a sponsor (any onboarding) without an assignment; found is 0.
SELECT CAST('NO_OPERATOR' AS varchar(30)),
       CAST(NULL AS varchar(36)),
       CAST(NULL AS varchar(200)),
       CAST(s.{{QbSponsor.userId}} AS varchar(128)),
       CAST(0 AS numeric)
FROM {{QbSponsor}} s
WHERE NOT EXISTS (SELECT 1 FROM {{QbSponsorOperator}} a WHERE a.{{QbSponsorOperator.userId}} = s.{{QbSponsor.userId}})
UNION ALL
-- DIRECT_SPONSOR: an active operator whose own sponsors (fixed assignments) are not exactly one; found is how many.
SELECT CAST('DIRECT_SPONSOR' AS varchar(30)),
       CAST(o.{{QbOperator.operatorId}} AS varchar(36)),
       CAST(o.{{QbOperator.name}} AS varchar(200)),
       CAST(NULL AS varchar(128)),
       CAST((SELECT count(*) FROM {{QbSponsorOperator}} a
              WHERE a.{{QbSponsorOperator.operatorId}} = o.{{QbOperator.operatorId}}
                AND a.{{QbSponsorOperator.fixed}}) AS numeric)
FROM {{QbOperator}} o
WHERE o.{{QbOperator.status}} = 'ACTIVE'
  AND (o.{{QbOperator.directSponsorId}} IS NULL
       OR (SELECT count(*) FROM {{QbSponsorOperator}} a
            WHERE a.{{QbSponsorOperator.operatorId}} = o.{{QbOperator.operatorId}}
              AND a.{{QbSponsorOperator.fixed}}) <> 1)
UNION ALL
-- FEW_REVIEWERS: an active operator with fewer than two current members who can review; found is how many. One who
-- can review holds QB_OPERATOR (the role that decides reviews) and no enabled role gives them a permission that an
-- enabled separation-of-duties rule in effect keeps apart from approval.decide (qb.sod.security-administration: the
-- super administrator; the platform then refuses their decisions, 18 section 4.3). An unpublished rule keeps nobody
-- out, so the two-account setup, which leaves the rules unpublished, still counts its super administrator. The lead
-- counts: two who can review are then always one besides the lead, who decides the lead's own sponsor's publications.
SELECT CAST('FEW_REVIEWERS' AS varchar(30)),
       CAST(o.{{QbOperator.operatorId}} AS varchar(36)),
       CAST(o.{{QbOperator.name}} AS varchar(200)),
       CAST(NULL AS varchar(128)),
       CAST(r.reviewers AS numeric)
FROM {{QbOperator}} o
CROSS JOIN LATERAL (
    SELECT count(*) AS reviewers
    FROM {{QbOperatorMember}} m
    WHERE m.{{QbOperatorMember.operatorId}} = o.{{QbOperator.operatorId}}
      AND m.{{QbOperatorMember.removedAt}} IS NULL
      AND EXISTS (SELECT 1 FROM {{SecUserRole}} ur JOIN {{SecRole}} sr ON sr.{{SecRole.roleId}} = ur.{{SecUserRole.roleId}}
                   WHERE ur.{{SecUserRole.userId}} = m.{{QbOperatorMember.userId}}
                     AND sr.{{SecRole.roleCode}} = 'QB_OPERATOR' AND sr.{{SecRole.enabled}})
      AND NOT EXISTS (
          SELECT 1
          FROM {{SysSodRule}} sod
          CROSS JOIN LATERAL (
              SELECT ARRAY(SELECT btrim(p) FROM unnest(string_to_array(sod.{{SysSodRule.leftPermissions}}, ',')) p)
                         AS lefts,
                     ARRAY(SELECT btrim(p) FROM unnest(string_to_array(sod.{{SysSodRule.rightPermissions}}, ',')) p)
                         AS rights
          ) sides
          WHERE sod.{{SysSodRule.enabled}}
            AND EXISTS (SELECT 1
                        FROM {{SecUserRole}} ur
                        JOIN {{SecRole}} sr ON sr.{{SecRole.roleId}} = ur.{{SecUserRole.roleId}}
                        JOIN {{SecRolePermission}} rp ON rp.{{SecRolePermission.roleId}} = sr.{{SecRole.roleId}}
                        WHERE ur.{{SecUserRole.userId}} = m.{{QbOperatorMember.userId}}
                          AND sr.{{SecRole.enabled}}
                          AND ('approval.decide' = ANY(sides.rights) AND rp.{{SecRolePermission.permission}} = ANY(sides.lefts)
                               OR 'approval.decide' = ANY(sides.lefts)
                                  AND rp.{{SecRolePermission.permission}} = ANY(sides.rights))))
) r
WHERE o.{{QbOperator.status}} = 'ACTIVE' AND r.reviewers < 2
