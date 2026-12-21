package com.jabiz.quizbuks.content;

import com.jabiz.entity.Violation;
import com.jabiz.param.ParamValues;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.LoadParams;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import static com.jabiz.quizbuks.content.QuizEditing.INPUT;
import static com.jabiz.quizbuks.content.QuizEditing.OUTPUT;
import static com.jabiz.quizbuks.content.QuizEditing.QUESTIONS;
import static com.jabiz.quizbuks.content.QuizEditing.key;
import static com.jabiz.quizbuks.content.QuizEditing.list;
import static com.jabiz.quizbuks.content.QuizEditing.number;
import static com.jabiz.quizbuks.content.QuizEditing.quiz;

/**
 * The groups of a quiz's questions (QB0-QB4, docs/quizbuks/plans/impl/QB-QUESTION-BANK.md §2.2): making, renaming,
 * ordering and deleting groups (rule 5: a group's questions become ungrouped), moving questions into a group, and
 * confirming questions the AI wrote (rule 8). Like every content process, each takes the quiz's lock, checks the
 * revision the page saw ({@code baseRevision}) and raises it; the groups are the quiz's own column, so the version
 * made next keeps them as they are then (rule 2).
 */
public final class QuestionGroupProcesses {

    public static final String CREATE = "QB_QUESTION_GROUP_CREATE";
    public static final String RENAME = "QB_QUESTION_GROUP_RENAME";
    public static final String REORDER = "QB_QUESTION_GROUP_REORDER";
    public static final String DELETE = "QB_QUESTION_GROUP_DELETE";
    /** Moves questions into a group, or out of every group. */
    public static final String SET = "QB_QUESTION_GROUP_SET";
    /** Confirms questions the AI wrote (rule 8). */
    public static final String CONFIRM = "QB_QUESTION_CONFIRM";

    private static final String LIMITS = "groupLimits";

    public record CreateInput(@NotNull UUID quizId,
        @NotNull @Size(max = ContentLimits.GROUP_NAME_LENGTH * 2) String name, Long baseRevision) {}

    public record RenameInput(@NotNull UUID quizId, @NotNull UUID groupId,
        @NotNull @Size(max = ContentLimits.GROUP_NAME_LENGTH * 2) String name, Long baseRevision) {}

    /** @param groupIds every group of the quiz, in the new order */
    public record ReorderInput(@NotNull UUID quizId,
        @NotNull @Size(max = ContentLimits.MAX_GROUPS_TECH) List<@NotNull UUID> groupIds, Long baseRevision) {}

    public record GroupRef(@NotNull UUID quizId, @NotNull UUID groupId, Long baseRevision) {}

    /** @param groupId the quiz's group they go into; empty takes them out of every group */
    public record SetInput(@NotNull UUID quizId,
        @NotEmpty @Size(max = QuestionBatchProcesses.MAX_BATCH) List<@NotNull UUID> questionIds,
        @NotNull @Size(max = 36) String groupId, Long baseRevision) {}

    public record ConfirmInput(@NotNull UUID quizId,
        @NotEmpty @Size(max = QuestionBatchProcesses.MAX_BATCH) List<@NotNull UUID> questionIds, Long baseRevision) {}

    private QuestionGroupProcesses() {}

    /** The refusal of a group that is not one of the quiz's (rule 1). */
    static Violation unknownGroup(String field, Object groupId) {
        return new Violation(field, ContentCodes.GROUP_UNKNOWN, "The quiz has no group " + groupId,
            Map.of("groupId", String.valueOf(groupId)));
    }

    private static <I> ProcessDefinition<I, EditOutput, ProcessContext> define(String name, Class<I> type,
        String description, java.util.function.Function<I, UUID> quizOf, boolean questions, boolean limits,
        java.util.function.Consumer<ProcessContext> compute) {
        return ProcessDefinition.define(name, 1, type, EditOutput.class, ProcessContext.class, pb -> {
            pb.description(description)
                .permissions(QbPermissions.CONTENT_WRITE)
                .requiresVerifiedEmail()
                .steps(CallerChecks::refuseBanned)
                .contextFactory((start, input) -> QuizEditing.start(start, input, quizOf.apply(input)))
                .outputMapper(ctx -> ctx.get(OUTPUT, EditOutput.class))
                .steps(QuizEditing::lockAndLoad);
            if (questions) {
                pb.steps(b -> QuizEditing.loadAll(b, "Load the questions", QbContent.QUESTION, QUESTIONS));
            }
            if (limits) {
                pb.step("Load the limit of groups", LoadParams.<ProcessContext>optional(ProcessContext::opTime, LIMITS,
                    QuizBankLimits.PARAMS));
            }
            pb.compute(description, (metadata, ctx) -> compute.accept(ctx));
        });
    }

    public static ProcessDefinition<CreateInput, EditOutput, ProcessContext> create() {
        return define(CREATE, CreateInput.class, "Adds a group of questions to a quiz.", CreateInput::quizId, false,
            true, QuestionGroupProcesses::create);
    }

    static void create(ProcessContext ctx) {
        CreateInput input = ctx.get(INPUT, CreateInput.class);
        EntityInstance quiz = quiz(ctx);
        if (!QuizEditing.current(ctx, quiz, input.baseRevision())) {
            return;
        }
        List<QuestionGroups.Group> groups = new ArrayList<>(QuestionGroups.parse(quiz.get("questionGroups")));
        int max = QuizBankLimits.maxGroups(ctx.get(LIMITS, ParamValues.class));
        if (groups.size() >= max) {
            ctx.reject(new Violation("name", ContentCodes.GROUP_TOO_MANY, "A quiz has at most " + max + " groups",
                Map.of("max", max)));
            return;
        }
        List<Violation> problems = QuestionGroups.nameProblems(input.name(), groups, null);
        if (!problems.isEmpty()) {
            problems.forEach(ctx::reject);
            return;
        }
        String id = QuestionGroups.newId(quiz.id(), number(quiz.get("revision")) + 1, groups.size());
        groups.add(new QuestionGroups.Group(id, QuestionGroups.normalized(input.name())));
        QuizEditing.touch(ctx, quiz, groupsValue(groups), UUID.fromString(id), List.of());
    }

    public static ProcessDefinition<RenameInput, EditOutput, ProcessContext> rename() {
        return define(RENAME, RenameInput.class, "Renames a group of a quiz's questions.", RenameInput::quizId,
            false, false, QuestionGroupProcesses::rename);
    }

    static void rename(ProcessContext ctx) {
        RenameInput input = ctx.get(INPUT, RenameInput.class);
        EntityInstance quiz = quiz(ctx);
        if (!QuizEditing.current(ctx, quiz, input.baseRevision())) {
            return;
        }
        List<QuestionGroups.Group> groups = new ArrayList<>(QuestionGroups.parse(quiz.get("questionGroups")));
        String id = input.groupId().toString();
        QuestionGroups.Group group = QuestionGroups.find(groups, id);
        if (group == null) {
            ctx.reject(unknownGroup("groupId", id));
            return;
        }
        List<Violation> problems = QuestionGroups.nameProblems(input.name(), groups, id);
        if (!problems.isEmpty()) {
            problems.forEach(ctx::reject);
            return;
        }
        String name = QuestionGroups.normalized(input.name());
        if (name.equals(group.name())) {
            QuizEditing.unchanged(ctx, quiz, input.groupId(), List.of());
            return;
        }
        groups.set(groups.indexOf(group), new QuestionGroups.Group(id, name));
        QuizEditing.touch(ctx, quiz, groupsValue(groups), input.groupId(), List.of());
    }

    public static ProcessDefinition<ReorderInput, EditOutput, ProcessContext> reorder() {
        return define(REORDER, ReorderInput.class, "Puts the groups of a quiz's questions in a new order.",
            ReorderInput::quizId, false, false, QuestionGroupProcesses::reorder);
    }

    static void reorder(ProcessContext ctx) {
        ReorderInput input = ctx.get(INPUT, ReorderInput.class);
        EntityInstance quiz = quiz(ctx);
        if (!QuizEditing.current(ctx, quiz, input.baseRevision())) {
            return;
        }
        List<QuestionGroups.Group> groups = QuestionGroups.parse(quiz.get("questionGroups"));
        Set<String> given = new HashSet<>();
        input.groupIds().forEach(id -> given.add(id.toString()));
        Set<String> known = new HashSet<>();
        groups.forEach(group -> known.add(group.id()));
        if (input.groupIds().size() != groups.size() || !given.equals(known)) {
            ctx.reject(new Violation("groupIds", ContentCodes.ORDER_MISMATCH, "The order names every group of the "
                + "quiz once", Map.of()));
            return;
        }
        List<QuestionGroups.Group> ordered = new ArrayList<>();
        input.groupIds().forEach(id -> ordered.add(QuestionGroups.find(groups, id)));
        if (ordered.equals(groups)) {
            QuizEditing.unchanged(ctx, quiz, null, List.of());
            return;
        }
        QuizEditing.touch(ctx, quiz, groupsValue(ordered), null, List.of());
    }

    public static ProcessDefinition<GroupRef, EditOutput, ProcessContext> delete() {
        return define(DELETE, GroupRef.class, "Deletes a group of a quiz's questions; its questions become "
            + "ungrouped.", GroupRef::quizId, true, false, QuestionGroupProcesses::delete);
    }

    static void delete(ProcessContext ctx) {
        GroupRef input = ctx.get(INPUT, GroupRef.class);
        EntityInstance quiz = quiz(ctx);
        if (!QuizEditing.current(ctx, quiz, input.baseRevision())) {
            return;
        }
        List<QuestionGroups.Group> groups = new ArrayList<>(QuestionGroups.parse(quiz.get("questionGroups")));
        String id = input.groupId().toString();
        QuestionGroups.Group group = QuestionGroups.find(groups, id);
        if (group == null) {
            ctx.reject(unknownGroup("groupId", id));
            return;
        }
        // Rule 5: deleting a group deletes no question; they become ungrouped.
        for (EntityInstance question : list(ctx, QUESTIONS)) {
            if (id.equals(text(question.get("groupId")))) {
                Map<String, Object> values = new LinkedHashMap<>();
                values.put("groupId", null);
                ctx.changes().update(QbContent.QUESTION, question.id(), question.version(), values);
            }
        }
        groups.remove(group);
        QuizEditing.touch(ctx, quiz, groupsValue(groups), input.groupId(), List.of());
    }

    public static ProcessDefinition<SetInput, EditOutput, ProcessContext> set() {
        return define(SET, SetInput.class, "Moves questions of a quiz into one of its groups, or out of every group.",
            SetInput::quizId, true, false, QuestionGroupProcesses::set);
    }

    static void set(ProcessContext ctx) {
        SetInput input = ctx.get(INPUT, SetInput.class);
        EntityInstance quiz = quiz(ctx);
        if (!QuizEditing.current(ctx, quiz, input.baseRevision())) {
            return;
        }
        String groupId = input.groupId().isBlank() ? null : input.groupId().strip();
        if (groupId != null
            && QuestionGroups.find(QuestionGroups.parse(quiz.get("questionGroups")), groupId) == null) {
            ctx.reject(unknownGroup("groupId", groupId));
            return;
        }
        List<EntityInstance> chosen = known(ctx, input.questionIds());
        if (chosen == null) {
            return;
        }
        boolean changed = false;
        for (EntityInstance question : chosen) {
            if (!Objects.equals(text(question.get("groupId")), groupId)) {
                Map<String, Object> values = new LinkedHashMap<>();
                values.put("groupId", groupId);
                ctx.changes().update(QbContent.QUESTION, question.id(), question.version(), values);
                changed = true;
            }
        }
        if (changed) {
            QuizEditing.touch(ctx, quiz, Map.of(), null, List.of());
        } else {
            QuizEditing.unchanged(ctx, quiz, null, List.of());
        }
    }

    public static ProcessDefinition<ConfirmInput, EditOutput, ProcessContext> confirm() {
        return define(CONFIRM, ConfirmInput.class, "Confirms questions of a quiz the AI wrote.",
            ConfirmInput::quizId, true, false, QuestionGroupProcesses::confirm);
    }

    static void confirm(ProcessContext ctx) {
        ConfirmInput input = ctx.get(INPUT, ConfirmInput.class);
        EntityInstance quiz = quiz(ctx);
        if (!QuizEditing.current(ctx, quiz, input.baseRevision())) {
            return;
        }
        List<EntityInstance> chosen = known(ctx, input.questionIds());
        if (chosen == null) {
            return;
        }
        boolean changed = false;
        for (EntityInstance question : chosen) {
            if (Boolean.TRUE.equals(question.get("aiUnconfirmed"))) {
                Map<String, Object> values = new LinkedHashMap<>();
                values.put("aiUnconfirmed", null);
                ctx.changes().update(QbContent.QUESTION, question.id(), question.version(), values);
                changed = true;
            }
        }
        if (changed) {
            QuizEditing.touch(ctx, quiz, Map.of(), null, List.of());
        } else {
            QuizEditing.unchanged(ctx, quiz, null, List.of());
        }
    }

    /** The named questions of the quiz, each once; null (and refused) when one is not the quiz's. */
    private static List<EntityInstance> known(ProcessContext ctx, List<UUID> ids) {
        List<EntityInstance> questions = list(ctx, QUESTIONS);
        List<EntityInstance> found = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < ids.size(); i++) {
            EntityInstance question = QuizEditing.find(questions, ids.get(i));
            if (question == null) {
                ctx.reject(QuizEditing.notInQuiz("questionIds[" + i + "]", ids.get(i)));
            } else if (seen.add(key(question.id()))) {
                found.add(question);
            }
        }
        return ctx.hasViolations() ? null : found;
    }

    private static Map<String, Object> groupsValue(List<QuestionGroups.Group> groups) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("questionGroups", QuestionGroups.format(groups));
        return values;
    }

    private static String text(Object value) {
        return value == null || value.toString().isBlank() ? null : value.toString();
    }
}
