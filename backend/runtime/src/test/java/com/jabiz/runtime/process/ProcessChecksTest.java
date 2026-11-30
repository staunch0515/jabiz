package com.jabiz.runtime.process;

import com.jabiz.process.BlockingStep;
import com.jabiz.process.NoMetadata;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.process.StepImplementation;
import com.jabiz.runtime.check.CheckProblem;
import com.jabiz.runtime.process.steps.CallProcess;
import com.jabiz.runtime.process.steps.EventPublisher;
import com.jabiz.runtime.process.steps.PublishEvent;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.context.support.StaticApplicationContext;
import org.springframework.core.ResolvableType;
import org.springframework.mock.env.MockEnvironment;
import reactor.core.publisher.Mono;

import java.util.List;
import java.util.function.Consumer;

import com.jabiz.i18n.MessageCatalog;

import java.util.Locale;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

class ProcessChecksTest {

    record Out(long seq) {}

    /** Implements no execution method: no executor supports it. */
    static final class UnsupportedStep implements StepImplementation<NoMetadata, ProcessContext> {}

    static final class MarkStep implements StepHandler<NoMetadata, ProcessContext> {
        @Override
        public Mono<Void> execute(NoMetadata metadata, ProcessContext ctx) {
            return Mono.empty();
        }
    }

    static final class SleepStep implements BlockingStep<NoMetadata, ProcessContext> {
        @Override
        public void run(NoMetadata metadata, ProcessContext ctx) {}
    }

    private static ProcessDefinition<String, Out, ProcessContext> process(String name, int version,
        Consumer<ProcessDefinitionBuilder<String, Out, ProcessContext>> steps) {
        return ProcessDefinition.define(name, version, String.class, Out.class, ProcessContext.class, pb -> {
            pb.contextFactory((start, in) -> new ProcessContext(start))
                .outputMapper(ctx -> new Out(ctx.processSeqId()));
            steps.accept(pb);
        });
    }

    /** The texts of {@code POST_IT} (zh and en, {@code ProcessInputLabelsTest}). */
    private static final MessageCatalog MESSAGES = new MessageCatalog(List.of("processlabels/messages"),
        List.of(Locale.CHINESE, Locale.ENGLISH), Locale.ENGLISH, ProcessChecksTest.class.getClassLoader());

    /** The problems apart from missing texts (decision D85), which {@link #labelProblems} looks at. */
    private static List<CheckProblem> check(boolean development, ProcessDefinition<?, ?, ?>... definitions) {
        return checkAll(development, definitions).stream()
            .filter(problem -> !problem.message().contains("decision D85")).toList();
    }

    private static List<CheckProblem> labelProblems(ProcessDefinition<?, ?, ?>... definitions) {
        return checkAll(false, definitions).stream()
            .filter(problem -> problem.message().contains("decision D85")).toList();
    }

    private static List<CheckProblem> checkAll(boolean development, ProcessDefinition<?, ?, ?>... definitions) {
        StaticListableBeanFactory declared = new StaticListableBeanFactory();
        for (int i = 0; i < definitions.length; i++) {
            declared.addBean("process" + i, definitions[i]);
        }
        ProcessRegistry registry = new ProcessRegistry(
            declared.getBeanProvider(ResolvableType.forClass(ProcessDefinition.class)));
        StaticApplicationContext beans = new StaticApplicationContext();
        beans.registerSingleton("mark", MarkStep.class);
        beans.getBeanFactory().registerSingleton("call", new CallProcess<>(registry, null));
        beans.refresh();
        beans.getBeanFactory().registerSingleton("publish",
            new PublishEvent<>(beans.getBeanProvider(EventPublisher.class)));
        MockEnvironment environment = new MockEnvironment();
        if (development) {
            environment.setActiveProfiles("dev");
        }
        return new ProcessChecks(registry, beans, MESSAGES, environment).check();
    }

    record Line(String accountCode, java.math.BigDecimal amount) {}

    record Posting(String reference, List<Line> entries, String note) {}

    @Test
    void aListedProcessWithoutTextsIsWarnedOfOnceWithWhatIsMissing() {
        ProcessDefinition<Posting, Out, ProcessContext> posting = ProcessDefinition.define("POST_IT", 1,
            Posting.class, Out.class, ProcessContext.class, pb -> pb
                .permissions("post.run")
                .contextFactory((start, in) -> new ProcessContext(start))
                .outputMapper(ctx -> new Out(ctx.processSeqId()))
                .step("Mark", MarkStep.class, NoMetadata.INSTANCE));
        assertThat(labelProblems(posting)).singleElement().satisfies(problem -> {
            assertThat(problem.severity()).isEqualTo(CheckProblem.Severity.WARNING);
            assertThat(problem.location()).isEqualTo("POST_IT@1");
            // Missing in every language: named once; missing in some: with those languages.
            assertThat(problem.message()).startsWith("has no text for process.POST_IT.description [en], "
                + "process.POST_IT.input.entries [en], process.POST_IT.input.entries.accountCode, "
                + "process.POST_IT.input.entries.amount [en], process.POST_IT.input.note (decision D85");
        });
        ProcessDefinition<Posting, Out, ProcessContext> internal = posting.asInternal();
        assertThat(labelProblems(internal)).isEmpty();
        ProcessDefinition<String, Out, ProcessContext> reserved = process("input", 1, pb -> pb
            .permissions("input.run").step("Mark", MarkStep.class, NoMetadata.INSTANCE));
        assertThat(checkAll(false, reserved).stream()
            .filter(problem -> problem.severity() == CheckProblem.Severity.ERROR)).singleElement().satisfies(problem -> {
            assertThat(problem.severity()).isEqualTo(CheckProblem.Severity.ERROR);
            assertThat(problem.message()).contains("process.input.<name>");
        });
    }

    @Test
    void wellFormedProcessesPass() {
        ProcessDefinition<String, Out, ProcessContext> child = process("CHILD", 1, pb -> pb
            .permissions("child.run")
            .step("Mark", MarkStep.class, NoMetadata.INSTANCE));
        ProcessDefinition<String, Out, ProcessContext> parent = process("PARENT", 1, pb -> pb
            .permissions("parent.run")
            .compute("Inline", (metadata, ctx) -> {})
            .step("Call", CallProcess.latest("CHILD", ctx -> "x", "child")));

        assertThat(check(false, child, parent)).isEmpty();
    }

    @Test
    void unsupportedStepTypesAndMissingBeansAreErrors() {
        ProcessDefinition<String, Out, ProcessContext> definition = process("P", 1, pb -> pb
            .permissions("p.run")
            .step("Unsupported", UnsupportedStep.class, NoMetadata.INSTANCE)
            .step("Sleep", SleepStep.class, NoMetadata.INSTANCE));

        assertThat(check(false, definition)).extracting(CheckProblem::location, CheckProblem::message)
            .containsExactly(
                tuple("P@1 step 'Unsupported'",
                    UnsupportedStep.class.getName() + " is neither a StepHandler, a ComputeStep nor a BlockingStep"),
                tuple("P@1 step 'Sleep'",
                    "expected exactly one bean of type " + SleepStep.class.getName() + " but found 0"));
    }

    @Test
    void missingPermissionsAreErrorsExceptInDevelopment() {
        ProcessDefinition<String, Out, ProcessContext> definition = process("OPEN", 1, pb -> pb
            .step("Mark", MarkStep.class, NoMetadata.INSTANCE));

        assertThat(check(false, definition)).singleElement().satisfies(problem -> {
            assertThat(problem.severity()).isEqualTo(CheckProblem.Severity.ERROR);
            assertThat(problem.message()).isEqualTo("declares no permissions");
        });
        assertThat(check(true, definition)).singleElement()
            .extracting(CheckProblem::severity).isEqualTo(CheckProblem.Severity.WARNING);
    }

    @Test
    void callCyclesAndUnknownTargetsAreErrors() {
        ProcessDefinition<String, Out, ProcessContext> a = process("A", 1, pb -> pb
            .permissions("a").step("Call B", CallProcess.of("B", 1, ctx -> "x", null)));
        ProcessDefinition<String, Out, ProcessContext> b = process("B", 1, pb -> pb
            .permissions("b").step("Call A", CallProcess.latest("A", ctx -> "x", null)));
        ProcessDefinition<String, Out, ProcessContext> c = process("C", 1, pb -> pb
            .permissions("c").step("Call nothing", CallProcess.of("NOPE", 3, ctx -> "x", null)));

        assertThat(check(false, a, b, c)).extracting(CheckProblem::message).containsExactlyInAnyOrder(
            "calls unknown process NOPE@3",
            "call cycle: A@1 -> B@1 -> A@1");
    }

    @Test
    void selfCallIsACycle() {
        ProcessDefinition<String, Out, ProcessContext> loop = process("LOOP", 1, pb -> pb
            .permissions("l").step("Again", CallProcess.of("LOOP", 1, ctx -> "x", null)));

        assertThat(check(false, loop)).extracting(CheckProblem::message).containsExactly("call cycle: LOOP@1 -> LOOP@1");
    }

    @Test
    void callingADeprecatedVersionIsAWarning() {
        ProcessDefinition<String, Out, ProcessContext> old = process("OLD", 1, pb -> pb
            .permissions("o").deprecated().step("Mark", MarkStep.class, NoMetadata.INSTANCE));
        ProcessDefinition<String, Out, ProcessContext> caller = process("CALLER", 1, pb -> pb
            .permissions("c").step("Call old", CallProcess.of("OLD", 1, ctx -> "x", null)));

        assertThat(check(false, old, caller)).singleElement().satisfies(problem -> {
            assertThat(problem.severity()).isEqualTo(CheckProblem.Severity.WARNING);
            assertThat(problem.message()).isEqualTo("calls deprecated process OLD@1");
        });
    }

    @Test
    void publishingNeedsAnEventPublisher() {
        ProcessDefinition<String, Out, ProcessContext> definition = process("EMIT", 1, pb -> pb
            .permissions("e").step("Emit", PublishEvent.of("order.created", ctx -> "payload")));

        assertThat(check(false, definition)).extracting(CheckProblem::message).containsExactly(
            "publishes order.created but no EventPublisher is configured");
    }

    @Test
    void eventTypesMustBeNames() {
        ProcessDefinition<String, Out, ProcessContext> definition = process("EMIT", 1, pb -> pb
            .permissions("e").step("Emit", PublishEvent.of("order created!", ctx -> "payload")));

        assertThat(check(false, definition)).extracting(CheckProblem::message).contains(
            "event type 'order created!' must match [A-Za-z0-9._:-]{1,100}");
    }

    @Test
    void processesLeftOutOfTheCatalogCannotActOnAnEntity() {
        ProcessDefinition<String, Out, ProcessContext> internal = process("HAND_OFF", 1, pb -> pb
            .permissions("h.run").internal().actsOn("Story", "storyId")
            .step("Mark", MarkStep.class, NoMetadata.INSTANCE));
        ProcessDefinition<String, Out, ProcessContext> entry = process("AT_ENTRY", 1, pb -> pb
            .permissions("e.run").entryOnly().actsOn("Story", "storyId")
            .step("Mark", MarkStep.class, NoMetadata.INSTANCE));
        ProcessDefinition<String, Out, ProcessContext> child = process("UNDER", 1, pb -> pb
            .permissions("u.run").subProcessOnly().actsOn("Story", "storyId")
            .step("Mark", MarkStep.class, NoMetadata.INSTANCE));
        ProcessDefinition<String, Out, ProcessContext> listed = process("LISTED", 1, pb -> pb
            .permissions("l.run").actsOn("Story", "storyId")
            .step("Mark", MarkStep.class, NoMetadata.INSTANCE));

        assertThat(check(false, internal, entry, child, listed))
            .filteredOn(problem -> problem.message().contains("D41"))
            .extracting(CheckProblem::severity, CheckProblem::location, CheckProblem::message)
            .containsExactly(
                tuple(CheckProblem.Severity.ERROR, "HAND_OFF@1", "is INTERNAL (decision D41) and cannot act on "
                    + "Story: it is never offered as an action; remove actsOn"),
                tuple(CheckProblem.Severity.ERROR, "AT_ENTRY@1", "is ENTRY_ONLY (decision D41) and cannot act on "
                    + "Story: it is never offered as an action; remove actsOn"),
                tuple(CheckProblem.Severity.ERROR, "UNDER@1", "is SUB_PROCESS_ONLY (decision D41) and cannot act on "
                    + "Story: it is never offered as an action; remove actsOn"));
    }

    @Test
    void callingAnEntryOnlyProcessIsAnError() {
        ProcessDefinition<String, Out, ProcessContext> entry = process("AT_ENTRY", 1, pb -> pb
            .permissions("e.run").entryOnly().step("Mark", MarkStep.class, NoMetadata.INSTANCE));
        ProcessDefinition<String, Out, ProcessContext> under = process("UNDER", 1, pb -> pb
            .permissions("u.run").subProcessOnly().step("Mark", MarkStep.class, NoMetadata.INSTANCE));
        ProcessDefinition<String, Out, ProcessContext> caller = process("CALLER", 1, pb -> pb
            .permissions("c.run")
            .step("Call entry", CallProcess.of("AT_ENTRY", 1, ctx -> "x", null))
            .step("Call under", CallProcess.of("UNDER", 1, ctx -> "x", null)));

        assertThat(check(false, entry, under, caller)).extracting(CheckProblem::location, CheckProblem::message)
            .containsExactly(tuple("CALLER@1 step 'Call entry'",
                "calls AT_ENTRY@1, which only its platform entry point runs (entryOnly, decision D41)"));
    }

    @Test
    void callingAnAppProxysProcessIsAnError() {
        ProcessDefinition<String, Out, ProcessContext> proxied = process("PROXIED", 1, pb -> pb
            .appProxy("shop").step("Mark", MarkStep.class, NoMetadata.INSTANCE));
        ProcessDefinition<String, Out, ProcessContext> caller = process("CALLER", 1, pb -> pb
            .permissions("c.run").step("Call", CallProcess.of("PROXIED", 1, ctx -> "x", null)));

        assertThat(check(false, proxied, caller)).extracting(CheckProblem::location, CheckProblem::message)
            .containsExactly(tuple("CALLER@1 step 'Call'",
                "calls PROXIED@1, which only its app proxy runs (appProxy, decision D60)"));
        assertThat(proxied.permissions()).containsExactly("app-proxy.shop");
        assertThat(proxied.listed()).isFalse();
    }

    @Test
    void onlyInternalProcessesCallInternalOnes() {
        ProcessDefinition<String, Out, ProcessContext> handOff = process("HAND_OFF", 1, pb -> pb
            .permissions("h.run").internal().step("Mark", MarkStep.class, NoMetadata.INSTANCE));
        ProcessDefinition<String, Out, ProcessContext> consumer = process("CONSUMER", 1, pb -> pb
            .permissions("c.run").internal().step("Call", CallProcess.of("HAND_OFF", 1, ctx -> "x", null)));
        ProcessDefinition<String, Out, ProcessContext> open = process("OPEN", 1, pb -> pb
            .permissions("o.run").step("Call", CallProcess.of("HAND_OFF", 1, ctx -> "x", null)));
        ProcessDefinition<String, Out, ProcessContext> entry = process("AT_ENTRY", 1, pb -> pb
            .permissions("e.run").entryOnly().step("Call", CallProcess.of("HAND_OFF", 1, ctx -> "x", null)));
        ProcessDefinition<String, Out, ProcessContext> under = process("UNDER", 1, pb -> pb
            .permissions("u.run").subProcessOnly()
            .step("Call", CallProcess.of("HAND_OFF", 1, ctx -> "x", null)));

        assertThat(check(false, handOff, consumer, open, entry, under))
            .extracting(CheckProblem::severity, CheckProblem::location)
            .containsExactly(
                tuple(CheckProblem.Severity.ERROR, "OPEN@1 step 'Call'"),
                tuple(CheckProblem.Severity.ERROR, "AT_ENTRY@1 step 'Call'"),
                tuple(CheckProblem.Severity.ERROR, "UNDER@1 step 'Call'"));
        assertThat(check(false, handOff, open)).singleElement().extracting(CheckProblem::message)
            .isEqualTo("calls HAND_OFF@1, which is internal() and runs as the system only, from a process that is "
                + "OPEN: declare the callee subProcessOnly() or the caller internal() (decision D41)");
    }

    /** Decision D51: alternative permissions are the platform's; an application process using them is warned of. */
    @Test
    void anApplicationProcessWithAlternativePermissionsIsWarnedOf() {
        ProcessDefinition<String, Out, ProcessContext> app = process("APP_EITHER", 1, pb -> pb
            .permissions("app.one").orPermissions("app.other")
            .step("Mark", MarkStep.class, NoMetadata.INSTANCE));
        ProcessDefinition<String, Out, ProcessContext> platform = process("APPROVAL_DECIDE", 1, pb -> pb
            .permissions("approval.decide").orPermissions("security.protected-change.decide")
            .step("Mark", MarkStep.class, NoMetadata.INSTANCE));
        assertThat(check(false, app, platform)).singleElement().satisfies(problem -> {
            assertThat(problem.severity()).isEqualTo(CheckProblem.Severity.WARNING);
            assertThat(problem.location()).contains("APP_EITHER");
            assertThat(problem.message()).contains("orPermissions");
        });
    }
}
