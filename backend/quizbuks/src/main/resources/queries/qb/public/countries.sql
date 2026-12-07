/*---
id: qb.public.countries
description: >-
  Every country by its code with its name in each language, for the welcome step at the sign-up link, before the
  account exists (T3, board ㉟b; platform 17zz46)
access: public
cacheSeconds: 3600
timeoutMs: 2000
entities: [QbCountry]
datasets:
  QbCountry: urn:jabiz:dataset:public:QbCountry
results:
  code: { from: QbCountry.code }
  name: { from: QbCountry.name }
list:
  sorts: [code]
  defaultSort: { field: code, asc: true }
  key: [code]
---*/
SELECT
    c.{{QbCountry.code}} AS code,
    c.{{QbCountry.name}} AS name
FROM {{QbCountry}} c
