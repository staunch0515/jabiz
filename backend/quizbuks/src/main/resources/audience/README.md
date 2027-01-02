# Audience conditions

A condition is something a sponsor picks takers by ("city is one of …", "passed at least 3 quizzes on tea in the last 90
days"). There are two kinds, and every page and check treats them alike:

| Kind | Where it is | How to add one |
|---|---|---|
| Takers answer it in their profile (pick one or several, a number, a code) | a row of `qb_audience_rule` | in the administration, 受众规则 → 新增条件. No code. |
| It comes from the profile or is worked out from what takers did | a folder here | write the folder below. Nothing else changes. |

Once there, it is offered, charged for, ordered and priced in the administration, chosen in the sponsors' builder,
counted, filtered in the feed and checked again when an attempt starts.

## Adding a computed condition

One folder, `audience/<key>/`, named by the key (a word of letters and digits, never renamed once used), with three files.

### 1. `condition.json`: what it is

| Field | Meaning |
|---|---|
| `key`, `order` | the folder's name; its place while headquarters set none (tens; ties go by key) |
| `name`, `adminName` | its name in `zh`, `en`, `ja`; `adminName` where the administration needs other words ("their", not "my") |
| `group` | `profile`, `here` (what takers did with this sponsor) or `platform` |
| `source` | `COMPUTED` (has a calculation), or `PROFILE` (the profile's save writes its rows, as `city` and `postal`) |
| `kind` | `OPTIONS`, `RANGE` or `PARAMS`: see below |
| `reads` | every entity the calculation reads, each with the dataset view for one taker (`caller`) and for all (`everybody`) |
| `display` | only for a special picker, such as the postal map: its name in the sponsor pages' `DISPLAYS` and `DISPLAYED` |

- `OPTIONS`: any of some options is enough. `options` (`code`, `name`), or `values` (`template`, `kind`: a template whose
  rows give `kind`, `valueId`, `name`), or `pattern` for an open list. `multiple`: a taker may have several.
- `RANGE`: a number between `min` and `max`, with a `unit`; `atLeast: true` lets the sponsor set only the least.
- `PARAMS`: the sponsor sets several values, each in `params`: `name`, `label`, `type` `NUMBER` (`min`, `max`, `default`,
  `unit`) or `VALUE` (`values`). `summary` is the condition in one line, with `{name}` for each value.

Bounds are required on every number: they are what keeps a condition from naming a single person or reading too much.

### 2. `calculation.sql`: who meets it

One `SELECT`, written once. The build pastes it into the three templates that match takers (`audience.gradle.kts`), so it
runs for one taker and for everybody, and only when a condition of this key is asked about.

- `:at` is the time it is for (never `now()`). Entities and fields are placeholders, as in every template.
- `OPTIONS`: columns `taker`, `code`. `RANGE`: `taker`, `number`. In the group `here` also `owner`, the sponsor it is of.
- `PARAMS`: columns `taker`, `condition`: read the conditions from `asked q` (`q.a_id`, `q.a_params`,
  `WHERE q.a_key = '<key>'`) and give a row for each taker that meets one. See `topicLevel`.
- Do not filter by a taker: for one taker the datasets in `reads` hold only their rows.

### 3. `examples.json`: who does and who does not

A list of `{says, asks, meets, not}`. `asks` is the condition (`options`, or `min` and `max`, or `params`). `meets` and `not`
are lists of takers, each described by facts: `{}` is somebody who did nothing. `AudienceExamplesIT` makes each of them,
and checks both forms of the calculation. The facts it knows:

| Fact | Form |
|---|---|
| `language` | the account's language |
| `attempts` | `[{of: "me" or "other", quiz: "a", "b" or "c", passed, score, daysAgo, state, mayRetake}]`; quiz a is on tea, b on coffee, c on green tea (merged into tea) |
| `lights` | `[{node: "mine" or "scholar", monthsAgo, revoked}]` |
| `awards` | `[{of: "me", "platform" or "other", name, revoked}]` |

A calculation that reads something else needs a new fact there; that and the folder are all there is to write.

## Checking it

```
cd backend && ./gradlew :quizbuks:test --tests '*AudienceExamplesIT' --tests '*AudienceCriteriaTest' --tests '*AudienceCountScaleIT'
```

`AudienceCountScaleIT` asks every computed condition over many takers, so a calculation that is too slow fails it.

## What not to ask

Nothing the law protects specially (APPI 要配慮個人情報: health, creed, criminal record and the like), by answer or by
calculation. Sponsors never see who meets a condition, only a rounded number, and none under 20.
