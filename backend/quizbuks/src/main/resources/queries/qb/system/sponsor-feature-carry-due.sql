/*---
id: qb.system.sponsor-feature-carry-due
description: >-
  Q125 (the requester 2026-12-13, decision 3): the Sponsors whose reward methods and features are still to be carried
  over, with what each could use when it is listed (the items of the job qb.sponsor-feature-carry;
  QB_SPONSOR_FEATURE_CARRY opens them once)
entities: [QbSponsorFeatureCarry, QbSponsor, QbSponsorRewardMethods, SysParam, QbTree, QbTreeNode, QbTreeLit, QbTreeLitRevocation]
datasets:
  QbSponsorFeatureCarry: urn:jabiz:dataset:default:QbSponsorFeatureCarry
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorRewardMethods: urn:jabiz:dataset:default:QbSponsorRewardMethods
  SysParam: urn:jabiz:dataset:now:SysParam
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeLit: urn:jabiz:dataset:default:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:default:QbTreeLitRevocation
results:
  userId:   { from: QbSponsorFeatureCarry.userId }
  features: { kind: { type: text, maxLength: 200 } }
list:
  sorts: [userId]
  defaultSort: { field: userId, asc: true }
  key: [userId]
permissions: [qb.sponsor.system]
---*/
-- What a Sponsor could actually use before applications came in, by the rules then in force (the coordinator's ruling on
-- Q125: nothing a Sponsor uses now is taken away):
--   * a reward method: (the parameter qb.reward.default-methods (missing: PLATFORM, as the processes read it outside a
--     first-launch system) or the Sponsor's own setting (a blank one: PLATFORM), unless its gate is one of those that
--     hold the method back once set - qb.tree.gate.platform-kudos-node, cash-node - and it is set), or its gate is
--     open: the gate names a node in effect of an active platform template Sponsors light and the Sponsor lit that node
--     in the template or a copy of it, not revoked (tree.SponsorGates). The Kudos switch is not read: it stays the one
--     switch that holds PLATFORM back for everybody;
--   * AI: the gate qb.tree.gate.ai-node unset (absent or blank), or open to the Sponsor as above;
--   * the two benefit roles: the person lit the node qb.tree.gate.benefit-*-node names on an active platform map
--     Takers light, not revoked (tree.TreeGates).
-- Only an approved Sponsor could use anything: one whose onboarding is in review or was refused is listed with nothing
-- (DONE, carried 0) and applies like a new Sponsor once approved.
-- The parameters are read at the server's clock. A Sponsor carried is DONE and no longer listed.
WITH params AS (
    SELECT
        max(CASE WHEN p.{{SysParam.paramKey}} = 'qb.reward.default-methods' THEN p.{{SysParam.value}} END) AS p_methods
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} = 'qb.reward.default-methods'),
due AS (
    SELECT c.{{QbSponsorFeatureCarry.userId}} AS d_user
    FROM {{QbSponsorFeatureCarry}} c
    WHERE c.{{QbSponsorFeatureCarry.status}} = 'PENDING'),
item(feature, ord, gate, held_when_set, open_when_unset, taker_gate) AS (
    VALUES ('PLATFORM', 1, CAST('qb.tree.gate.platform-kudos-node' AS text), true, false, false),
           ('OFFLINE_REDEEM', 2, 'qb.tree.gate.offline-redeem-node', false, false, false),
           ('DIGITAL_PRIZE', 3, 'qb.tree.gate.digital-prize-node', false, false, false),
           ('SPONSOR_CASH', 4, 'qb.tree.gate.cash-node', true, false, false),
           ('BENEFIT_SPONSOR', 5, 'qb.tree.gate.benefit-sponsor-node', false, false, true),
           ('BENEFIT_PROVIDER', 6, 'qb.tree.gate.benefit-provider-node', false, false, true),
           ('AI', 7, 'qb.tree.gate.ai-node', false, true, false)),
gate_value AS (
    SELECT i.feature, i.ord, i.gate, i.held_when_set, i.open_when_unset, i.taker_gate,
           btrim(coalesce(CAST(g.{{SysParam.value}} AS text), '')) <> '' AS gate_set,
           CASE WHEN g.{{SysParam.value}} ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                THEN split_part(g.{{SysParam.value}}, '/', 1) END AS g_tree,
           CASE WHEN g.{{SysParam.value}} ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                THEN split_part(g.{{SysParam.value}}, '/', 2) END AS g_node
    FROM item i
    LEFT JOIN {{SysParam}} g ON g.{{SysParam.paramKey}} = i.gate),
-- The gates naming a node that can be lit to open them: Sponsor gates on an active platform template Sponsors light,
-- the benefit gates on an active platform map Takers light; the node in effect.
gate_node AS (
    SELECT v.feature, v.g_tree, v.g_node, v.taker_gate
    FROM gate_value v
    JOIN {{QbTree}} t ON CAST(t.{{QbTree.treeId}} AS text) = v.g_tree
    JOIN {{QbTreeNode}} tn ON tn.{{QbTreeNode.treeId}} = v.g_tree AND tn.{{QbTreeNode.nodeId}} = v.g_node
    WHERE t.{{QbTree.ownerKind}} = 'PLATFORM' AND t.{{QbTree.status}} = 'ACTIVE' AND tn.{{QbTreeNode.active}}
      AND t.{{QbTree.subjectKind}} = CASE WHEN v.taker_gate THEN 'TAKER' ELSE 'SPONSOR' END),
opened AS (
    SELECT DISTINCT d.d_user, gn.feature
    FROM due d
    JOIN gate_node gn ON true
    JOIN {{QbTreeLit}} l ON l.{{QbTreeLit.subjectId}} = d.d_user AND l.{{QbTreeLit.nodeId}} = gn.g_node
        AND l.{{QbTreeLit.subjectKind}} = CASE WHEN gn.taker_gate THEN 'USER' ELSE 'SPONSOR' END
    JOIN {{QbTree}} lt ON CAST(lt.{{QbTree.treeId}} AS text) = l.{{QbTreeLit.treeId}}
    WHERE (CAST(lt.{{QbTree.treeId}} AS text) = gn.g_tree
           OR (NOT gn.taker_gate AND lt.{{QbTree.templateTreeId}} = gn.g_tree))
      AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r
                      WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))),
given AS (
    SELECT d.d_user, btrim(x) AS feature
    FROM due d CROSS JOIN params, regexp_split_to_table(coalesce(params.p_methods, 'PLATFORM'), ',') AS x
    UNION
    SELECT d.d_user, btrim(y) AS feature
    FROM due d
    JOIN {{QbSponsorRewardMethods}} m ON m.{{QbSponsorRewardMethods.userId}} = d.d_user,
         regexp_split_to_table(CASE WHEN btrim(coalesce(m.{{QbSponsorRewardMethods.methods}}, '')) = '' THEN 'PLATFORM'
                                    ELSE m.{{QbSponsorRewardMethods.methods}} END, ',') AS y),
usable AS (
    SELECT d.d_user, v.feature, v.ord
    FROM due d CROSS JOIN gate_value v
    WHERE EXISTS (SELECT 1 FROM {{QbSponsor}} sp
                  WHERE sp.{{QbSponsor.userId}} = d.d_user AND sp.{{QbSponsor.reviewStatus}} = 'APPROVED')
      AND (EXISTS (SELECT 1 FROM opened o WHERE o.d_user = d.d_user AND o.feature = v.feature)
       OR (v.open_when_unset AND NOT v.gate_set)
       OR (NOT v.taker_gate AND NOT v.open_when_unset AND v.feature <> 'AI'
           AND NOT (v.held_when_set AND v.gate_set)
           AND EXISTS (SELECT 1 FROM given gv WHERE gv.d_user = d.d_user AND gv.feature = v.feature))))
SELECT
    CAST(d.d_user AS varchar(128)) AS userId,
    coalesce((SELECT string_agg(u.feature, ',' ORDER BY u.ord) FROM usable u WHERE u.d_user = d.d_user), '')
        AS features
FROM due d
