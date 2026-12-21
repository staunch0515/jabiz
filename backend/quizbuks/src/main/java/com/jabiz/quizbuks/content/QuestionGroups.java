package com.jabiz.quizbuks.content;

import com.jabiz.entity.Violation;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * The groups a sponsor sorts a quiz's questions into (QB0, docs/quizbuks/plans/impl/QB-QUESTION-BANK.md §1): an
 * ordered list of an id and one name (rule 3: not translated, never shown to takers), kept on the quiz
 * ({@code QbQuiz.questionGroups}) and in each version's snapshot; a question is in one of them or in none (rule 1).
 * A publication may draw by group ({@link #parseQuotas}): how many of each group, the ungrouped questions under
 * {@link #UNGROUPED}.
 */
public final class QuestionGroups {

    /** The key of the questions in no group, in a draw by group and in the bank's filter. */
    public static final String UNGROUPED = "UNGROUPED";
    /** The longest stored draw by group: up to the technical ceiling of groups and the ungrouped, four digits each. */
    public static final int QUOTAS_LENGTH = (ContentLimits.MAX_GROUPS_TECH + 1) * (36 + 10);

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final TypeReference<List<Map<String, Object>>> LIST = new TypeReference<>() {};
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {};

    /** One group: its id (a UUID as text) and its name. */
    public record Group(String id, String name) {
        public Group {
            Objects.requireNonNull(id, "id must not be null");
            Objects.requireNonNull(name, "name must not be null");
        }
    }

    private QuestionGroups() {}

    /** The groups stored on a quiz (none for null or blank), in their order. */
    public static List<Group> parse(Object json) {
        if (json == null || json.toString().isBlank()) {
            return List.of();
        }
        List<Group> groups = new ArrayList<>();
        for (Map<String, Object> g : JSON.readValue(json.toString(), LIST)) {
            groups.add(new Group(String.valueOf(g.get("id")), String.valueOf(g.get("name"))));
        }
        return List.copyOf(groups);
    }

    /** The groups as stored: a JSON list of {@code id} and {@code name}; null for none. */
    public static String format(List<Group> groups) {
        if (groups == null || groups.isEmpty()) {
            return null;
        }
        List<Map<String, Object>> list = new ArrayList<>();
        for (Group group : groups) {
            Map<String, Object> g = new LinkedHashMap<>();
            g.put("id", group.id());
            g.put("name", group.name());
            list.add(g);
        }
        return JSON.writeValueAsString(list);
    }

    /** The group with this id among {@code groups}, or null. */
    public static Group find(List<Group> groups, Object id) {
        if (id == null) {
            return null;
        }
        String key = id.toString();
        return groups.stream().filter(group -> group.id().equals(key)).findFirst().orElse(null);
    }

    /** A name as kept: its white space at both ends removed. */
    public static String normalized(String name) {
        return name == null ? "" : name.strip();
    }

    /**
     * Why {@code name} cannot name a group among {@code groups} (the group {@code self} excepted, when renaming it):
     * blank, too long, or another group's name already (compared as kept, ignoring case). None when it can.
     */
    public static List<Violation> nameProblems(String name, List<Group> groups, String self) {
        String kept = normalized(name);
        if (kept.isEmpty()) {
            return List.of(new Violation("name", ContentCodes.GROUP_NAME_BLANK, "A group has a name", Map.of()));
        }
        if (kept.codePointCount(0, kept.length()) > ContentLimits.GROUP_NAME_LENGTH) {
            return List.of(new Violation("name", ContentCodes.GROUP_NAME_TOO_LONG, "A group's name is at most "
                + ContentLimits.GROUP_NAME_LENGTH + " characters", Map.of("max", ContentLimits.GROUP_NAME_LENGTH)));
        }
        boolean taken = groups.stream().anyMatch(group -> !group.id().equals(self)
            && group.name().equalsIgnoreCase(kept));
        if (taken) {
            return List.of(new Violation("name", ContentCodes.GROUP_NAME_TAKEN, "The quiz has a group named " + kept
                + " already", Map.of("name", kept)));
        }
        return List.of();
    }

    /**
     * The id of a new group of the quiz, derived from the quiz and its revision (each write is its own revision): the
     * same input gives the same id, so the scenarios' snapshots do not change from run to run.
     */
    public static String newId(Object quizId, long revision, int index) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            digest.update(("qb.question-group|" + quizId + "|" + revision + "|" + index)
                .getBytes(StandardCharsets.UTF_8));
            ByteBuffer bytes = ByteBuffer.wrap(digest.digest());
            long high = (bytes.getLong() & ~0xF000L) | 0x4000L;
            long low = (bytes.getLong() & 0x3FFFFFFFFFFFFFFFL) | 0x8000000000000000L;
            return new UUID(high, low).toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** The key a question's group has in a draw: its group's id, or {@link #UNGROUPED}. */
    public static String keyOf(String groupId) {
        return groupId == null || groupId.isBlank() ? UNGROUPED : groupId;
    }

    /** The draw as stored: the groups with a non-zero count, in the order given; null for none. */
    public static String formatQuotas(Map<String, Integer> quotas) {
        Map<String, Integer> canonical = canonical(quotas);
        return canonical.isEmpty() ? null : JSON.writeValueAsString(canonical);
    }

    /** The draw stored (none for null or blank): each group's count, in the order stored. */
    public static Map<String, Integer> parseQuotas(Object json) {
        if (json == null || json.toString().isBlank()) {
            return Map.of();
        }
        Map<String, Integer> quotas = new LinkedHashMap<>();
        JSON.readValue(json.toString(), MAP).forEach((group, count) -> quotas.put(group,
            count instanceof Number n ? n.intValue() : Integer.parseInt(String.valueOf(count))));
        return canonical(quotas);
    }

    /** The groups with a non-zero count, in the order given. */
    public static Map<String, Integer> canonical(Map<String, Integer> quotas) {
        if (quotas == null || quotas.isEmpty()) {
            return Map.of();
        }
        Map<String, Integer> canonical = new LinkedHashMap<>();
        quotas.forEach((group, count) -> {
            if (group != null && count != null && count != 0) {
                canonical.put(group, count);
            }
        });
        return Collections.unmodifiableMap(canonical);
    }

    /** The draw's total: how many questions each taker is given. */
    public static int total(Map<String, Integer> quotas) {
        return quotas.values().stream().mapToInt(Integer::intValue).sum();
    }
}
