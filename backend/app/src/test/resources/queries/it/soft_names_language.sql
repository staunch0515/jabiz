/*---
id: it.soft_names_language
description: Names of ItSoft rows with the caller's language (17zz61), which the template uses without declaring it
entities: [ItSoft]
results:
  name:     { from: ItSoft.name }
  language: { kind: { type: text, maxLength: 8 } }
permissions: [it.query]
---*/
SELECT s.{{ItSoft.name}} AS name, CAST(:__language AS text) AS language FROM {{ItSoft}} s
