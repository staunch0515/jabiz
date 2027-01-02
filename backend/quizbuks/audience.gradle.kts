import groovy.json.JsonOutput
import groovy.json.JsonSlurper

/*
 * The audience conditions' plugins (src/main/resources/audience/README.md): each folder of `audience/` is one condition,
 * its calculation written once. This task pastes the calculations and the definitions into the SQL templates that hold a
 * marker line, and lists the definitions for the Java side (`audience/plugins.json`):
 *
 *   -- @audience:columns            the columns of the CTE `asked` (the conditions asked about), from QbPublicationCriterion pc
 *   -- @audience:rows caller        the CTE `mr`: what the caller told and what is worked out of them, of the keys asked
 *   -- @audience:rows everybody     the same of every taker
 *   -- @audience:match              the join condition of `asked a` and `mr m`: the row meets the condition
 *   -- @audience:unmet              the CTE `unmet`: the conditions asked about that no row meets (rows of one taker)
 *   -- @audience:catalog            the CTE `catalog`: every condition, the plugins' and the ones kept as data
 *
 * The entities the pasted text reads are added to the template's header.
 */

fun fail(message: String): Nothing = throw GradleException("audience: $message")

@Suppress("UNCHECKED_CAST")
fun readPlugins(folder: File): List<Map<String, Any?>> = folder.listFiles()!!.filter { it.isDirectory }.map { dir ->
    val file = dir.resolve("condition.json")
    if (!file.isFile) fail("${dir.name} has no condition.json")
    val definition = JsonSlurper().parse(file, "UTF-8") as Map<String, Any?>
    if (definition["key"] != dir.name || !Regex("[a-z][A-Za-z0-9]{1,31}").matches(dir.name)) {
        fail("${dir.name}: the key is the folder's name, a word of letters and digits")
    }
    val calculation = dir.resolve("calculation.sql").takeIf { it.isFile }?.readText()?.trim()
    if ((definition["source"] == "COMPUTED") != (calculation != null)) {
        fail("${dir.name}: a COMPUTED condition has a calculation.sql, the others have none")
    }
    definition + ("calculation" to calculation)
}.sortedBy { (it["order"] as Number).toInt() }

fun literal(text: String) = "'" + text.replace("'", "''") + "'"

/** The definition as the pages and the Java side read it: without what only this task needs. */
fun published(plugin: Map<String, Any?>) = JsonOutput.toJson(plugin.filterKeys { it != "calculation" && it != "reads" })
    .let { json -> Regex("\\\\u([0-9a-f]{4})").replace(json) { it.groupValues[1].toInt(16).toChar().toString() } }

/** A plugin's rows, run only when a condition of its key is asked about (a filter that reads no row of its own). */
fun branch(plugin: Map<String, Any?>): String {
    val key = plugin["key"] as String
    val value = when (plugin["kind"]) {
        "OPTIONS" -> "code"
        "RANGE" -> "number"
        "PARAMS" -> "condition"
        else -> fail("$key: a computed condition is OPTIONS, RANGE or PARAMS")
    }
    fun column(name: String, type: String) = if (value == name) "CAST(x.$name AS $type)" else "CAST(NULL AS $type)"
    val owner = if (plugin["group"] == "here") "x.owner" else "CAST(NULL AS text)"
    return """
        |    -- audience/$key
        |    SELECT x.taker, '$key', ${column("code", "text")}, ${column("number", "numeric")}, $owner, ${column("condition", "text")}
        |    FROM (
        |${(plugin["calculation"] as String).prependIndent("        ")}
        |    ) x
        |    WHERE EXISTS (SELECT 1 FROM asked q WHERE q.a_key = '$key')""".trimMargin()
}

fun rows(computed: List<Map<String, Any?>>): String = """
    |mr AS (
    |    -- What takers told of themselves; a computed condition is never stored.
    |    SELECT pa.{{QbProfileAttribute.userId}} AS m_user, CAST(pa.{{QbProfileAttribute.criterionKey}} AS text) AS m_key,
    |           CAST(pa.{{QbProfileAttribute.valueCode}} AS text) AS m_code, CAST(pa.{{QbProfileAttribute.valueNumber}} AS numeric) AS m_number,
    |           CAST(NULL AS text) AS m_owner, CAST(NULL AS text) AS m_condition
    |    FROM {{QbProfileAttribute}} pa
    |    WHERE pa.{{QbProfileAttribute.criterionKey}} IN (SELECT q.a_key FROM asked q)
    |      AND pa.{{QbProfileAttribute.criterionKey}} NOT IN (${computed.joinToString(", ") { "'${it["key"]}'" }})
    |""".trimMargin() + computed.joinToString("\n") { "    UNION ALL\n" + branch(it) } + "\n)"

val columns = """
    |    SELECT CAST(pc.{{QbPublicationCriterion.criterionId}} AS text) AS a_id, pc.{{QbPublicationCriterion.publicationId}} AS a_publication,
    |           CAST(pc.{{QbPublicationCriterion.criterionKey}} AS text) AS a_key, CAST(pc.{{QbPublicationCriterion.valueCode}} AS text) AS a_code,
    |           pc.{{QbPublicationCriterion.minValue}} AS a_min, pc.{{QbPublicationCriterion.maxValue}} AS a_max,
    |           pc.{{QbPublicationCriterion.measure}} AS a_measure, pc.{{QbPublicationCriterion.publisherId}} AS a_owner,
    |           pc.{{QbPublicationCriterion.params}} AS a_params""".trimMargin()

/** One definition of "meets" for every kind: a parameterised condition by its own row, the others by option or range. */
val match = """
    |    m.m_key = a.a_key AND (m.m_condition = a.a_id
    |        OR ((m.m_owner IS NULL OR m.m_owner = a.a_owner)
    |            AND (m.m_code = a.a_code
    |                 OR (a.a_min IS NOT NULL
    |                     AND CASE a.a_measure
    |                             WHEN 'YEARS_SINCE' THEN EXTRACT(YEAR FROM CAST(:at AS timestamptz) AT TIME ZONE 'UTC') - m.m_number
    |                             ELSE m.m_number END
    |                         BETWEEN a.a_min AND a.a_max))))""".trimMargin()

val unmet = """
    |unmet AS (
    |    -- Within one condition any option or range is enough; one nobody's row answers is not met.
    |    SELECT a.a_publication, a.a_key FROM asked a
    |    EXCEPT
    |    SELECT a.a_publication, a.a_key FROM asked a JOIN mr m ON
    |$match
    |)""".trimMargin()

fun catalog(plugins: List<Map<String, Any?>>): String = """
    |plugin(p_key, p_order, p_definition) AS (VALUES
    |${plugins.joinToString(",\n") { "    (${literal(it["key"] as String)}, ${it["order"]}, ${literal(published(it))})" }}
    |), catalog AS (
    |    -- A plugin without a record is offered, charged for and in its own place.
    |    SELECT CAST(p.p_key AS text) AS k, CAST(p.p_definition AS text) AS definition, coalesce(r.{{QbAudienceRule.enabled}}, true) AS enabled,
    |           coalesce(r.{{QbAudienceRule.billable}}, true) AS billable, coalesce(r.{{QbAudienceRule.sortOrder}}, p.p_order) AS place,
    |           r.{{QbAudienceRule.updatedAt}} AS changed_at, r.{{QbAudienceRule.updatedBy}} AS changed_by
    |    FROM plugin p
    |    LEFT JOIN {{QbAudienceRule}} r ON r.{{QbAudienceRule.ruleKey}} = p.p_key
    |    UNION ALL
    |    -- The conditions kept as data (answerKind): takers answer them in their profile.
    |    SELECT r.{{QbAudienceRule.ruleKey}},
    |           CAST(jsonb_build_object('key', r.{{QbAudienceRule.ruleKey}}, 'group', 'profile', 'source', 'ANSWER',
    |               'kind', r.{{QbAudienceRule.answerKind}}, 'name', CAST(r.{{QbAudienceRule.name}} AS jsonb),
    |               'question', CAST(r.{{QbAudienceRule.question}} AS jsonb), 'options', CAST(coalesce(r.{{QbAudienceRule.options}}, '[]') AS jsonb),
    |               'unit', CAST(r.{{QbAudienceRule.unit}} AS jsonb), 'min', r.{{QbAudienceRule.minValue}}, 'max', r.{{QbAudienceRule.maxValue}},
    |               'codeChars', r.{{QbAudienceRule.codeChars}}) AS text),
    |           r.{{QbAudienceRule.enabled}}, r.{{QbAudienceRule.billable}}, r.{{QbAudienceRule.sortOrder}},
    |           r.{{QbAudienceRule.updatedAt}}, r.{{QbAudienceRule.updatedBy}}
    |    FROM {{QbAudienceRule}} r
    |    WHERE r.{{QbAudienceRule.answerKind}} IS NOT NULL
    |)""".trimMargin()

/** The template with its markers replaced and its header completed; null when it holds none. */
fun generated(file: File, plugins: List<Map<String, Any?>>): String? {
    val text = file.readText()
    if (!text.contains("-- @audience:")) return null
    val computed = plugins.filter { it["calculation"] != null }
    val needed = sortedMapOf<String, String>()
    fun need(entity: String, dataset: String) {
        val urn = "urn:jabiz:dataset:$dataset:$entity"
        if (needed.put(entity, urn).let { it != null && it != urn }) fail("${file.name}: $entity is read through two datasets")
    }
    val body = Regex("(?m)^-- @audience:(.*)$").replace(text) { found ->
        when (val marker = found.groupValues[1].trim()) {
            "columns" -> { need("QbPublicationCriterion", "default"); columns }
            "match" -> match
            "unmet" -> unmet
            "catalog" -> { need("QbAudienceRule", "default"); catalog(plugins) }
            "rows caller", "rows everybody" -> {
                val whose = marker.substringAfter(' ')
                need("QbProfileAttribute", if (whose == "caller") "me" else "default")
                computed.forEach { plugin ->
                    @Suppress("UNCHECKED_CAST")
                    val reads = plugin["reads"] as? Map<String, Map<String, String>> ?: fail("${plugin["key"]} names no reads")
                    reads.forEach { (entity, datasets) -> need(entity, datasets[whose] ?: fail("${plugin["key"]}: $entity has no $whose")) }
                }
                rows(computed)
            }
            else -> fail("${file.name}: no marker $marker")
        }
    }
    val entities = Regex("(?m)^entities: \\[(.*)]$").find(body) ?: fail("${file.name} has no entities line")
    val declared = entities.groupValues[1].split(',').map { it.trim() }.filter { it.isNotEmpty() }
    val datasets = Regex("(?m)^ {2}(Qb\\w+|Sec\\w+|Sys\\w+): (urn:\\S+)$").findAll(body).associate { it.groupValues[1] to it.groupValues[2] }
    needed.forEach { (entity, urn) ->
        if (datasets[entity].let { it != null && it != urn }) fail("${file.name} reads $entity as ${datasets[entity]}, a condition as $urn")
    }
    val missing = needed.filterKeys { it !in declared }
    return body.replaceFirst(entities.value, "entities: [" + (declared + missing.keys).joinToString(", ") + "]")
        .replaceFirst("\ndatasets:\n", "\ndatasets:\n" + missing.map { "  ${it.key}: ${it.value}\n" }.joinToString(""))
}

val resources = file("src/main/resources")
val output = layout.buildDirectory.dir("generated/audience")

val generateAudience = tasks.register("generateAudience") {
    description = "Pastes the audience conditions' calculations and definitions into the SQL templates."
    inputs.dir(resources.resolve("audience")).withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(resources.resolve("queries")).withPathSensitivity(PathSensitivity.RELATIVE)
    outputs.dir(output)
    doLast {
        val target = output.get().asFile
        target.deleteRecursively()
        val plugins = readPlugins(resources.resolve("audience"))
        resources.resolve("queries").walkTopDown().filter { it.extension == "sql" }.forEach { template ->
            generated(template, plugins)?.let { text ->
                target.resolve(template.relativeTo(resources).path).apply { parentFile.mkdirs() }.writeText(text)
            }
        }
        target.resolve("audience").apply { mkdirs() }.resolve("plugins.json")
            .writeText(plugins.joinToString(",\n", "[\n", "\n]\n") { published(it) })
    }
}

tasks.named<ProcessResources>("processResources") {
    // A template with a marker comes from the task, the others as they are; the folders themselves are not shipped.
    from(generateAudience)
    exclude("audience/*/*", "audience/README.md")
    eachFile {
        if (path.startsWith("queries/") && !file.startsWith(output.get().asFile) && file.readText().contains("-- @audience:")) exclude()
    }
}
