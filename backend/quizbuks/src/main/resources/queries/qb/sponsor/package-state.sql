/*---
id: qb.sponsor.package-state
description: >-
  F-C4 (Q119l: the package's own columns removed with the package): how many knowledge maps the account may have
  (the maps page) and above how many bytes a quiz file's export asks first
entities: [SysParam]
datasets:
  SysParam: urn:jabiz:dataset:now:SysParam
results:
  maxTrees:             { kind: { type: numeric, precision: 9, scale: 0 } }
  confirmBytes:         { kind: { type: numeric, precision: 15, scale: 0 } }
permissions: [qb.sponsor.me]
---*/
-- One row. The rules are the processes' (QB_TREE_CREATE counts the maps): this is for the page. A parameter not set
-- (before setup) or not a whole number gives its declared value.
SELECT
    coalesce((SELECT CAST(max(v.{{SysParam.value}}) AS numeric) FROM {{SysParam}} v
              WHERE v.{{SysParam.paramKey}} = 'qb.tree.sponsor.max-trees' AND v.{{SysParam.value}} ~ '^[0-9]{1,9}$'),
             10) AS maxTrees,
    coalesce((SELECT CAST(max(v.{{SysParam.value}}) AS numeric) FROM {{SysParam}} v
              WHERE v.{{SysParam.paramKey}} = 'qb.package.confirm-bytes' AND v.{{SysParam.value}} ~ '^[0-9]{1,15}$'),
             104857600) AS confirmBytes
