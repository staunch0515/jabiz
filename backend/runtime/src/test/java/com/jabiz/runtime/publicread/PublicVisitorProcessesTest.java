package com.jabiz.runtime.publicread;

import com.jabiz.process.NoMetadata;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.runtime.check.CheckProblem;
import com.jabiz.runtime.process.ProcessRegistry;
import com.jabiz.security.MfaRequirement;
import com.jabiz.security.PublicVisitorCaller;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.core.ResolvableType;

import java.util.List;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;

/** The processes anonymous visitors run and their startup check (decision D100), every problem at once. */
class PublicVisitorProcessesTest {

    record In(String value) {}

    private static ProcessDefinition<In, In, ProcessContext> process(String name,
        Consumer<ProcessDefinitionBuilder<In, In, ProcessContext>> declarations) {
        return ProcessDefinition.define(name, 1, In.class, In.class, ProcessContext.class, pb -> {
            pb.contextFactory((start, input) -> new ProcessContext(start))
                .outputMapper(ctx -> new In("x"))
                .compute("Nothing", (NoMetadata metadata, ProcessContext ctx) -> { });
            declarations.accept(pb);
        });
    }

    private static PublicVisitorProcesses visitors(ProcessDefinition<?, ?, ?>... definitions) {
        StaticListableBeanFactory declared = new StaticListableBeanFactory();
        for (int i = 0; i < definitions.length; i++) {
            declared.addBean("process" + i, definitions[i]);
        }
        ProcessRegistry registry = new ProcessRegistry(
            declared.getBeanProvider(ResolvableType.forClass(ProcessDefinition.class)));
        return new PublicVisitorProcesses(() -> registry);
    }

    private static List<String> messages(List<CheckProblem> problems) {
        return problems.stream().map(p -> p.severity() + " " + p.location() + ": " + p.message()).toList();
    }

    @Test
    void aVisitorProcessHoldsItsOwnPermissionAlone() {
        ProcessDefinition<In, In, ProcessContext> quote = process("QUOTE", ProcessDefinitionBuilder::publicVisitor);
        assertThat(quote.permissions()).containsExactly("public-process.QUOTE");
        assertThat(quote.access().listed()).isFalse();
        assertThat(PublicVisitorCaller.permission("QUOTE")).isEqualTo("public-process.QUOTE");
    }

    @Test
    void onlyTheLatestVisitorProcessIsFound() {
        PublicVisitorProcesses visitors = visitors(
            process("QUOTE", ProcessDefinitionBuilder::publicVisitor),
            process("OPEN", pb -> pb.permissions("public-process.OPEN")),
            process("SHARED", pb -> pb.publicVisitor().permissions("other.permission")));
        assertThat(visitors.find("QUOTE")).isPresent();
        assertThat(visitors.find("OPEN")).isEmpty();
        assertThat(visitors.find("SHARED")).isEmpty();
        assertThat(visitors.find("NOBODY")).isEmpty();
        assertThat(visitors.find("")).isEmpty();
        assertThat(visitors.find(null)).isEmpty();
        assertThat(visitors(process("QUOTE", ProcessDefinitionBuilder::publicVisitor)).check()).isEmpty();
    }

    @Test
    void everyProblemIsReportedAtOnce() {
        List<String> problems = messages(visitors(
            process("SHARED", pb -> pb.publicVisitor().permissions("other.permission")),
            process("SIGNED_IN", pb -> pb.publicVisitor().requiresMfa(MfaRequirement.ALWAYS)),
            process("VERIFIED", pb -> pb.publicVisitor().requiresVerifiedEmail()),
            process("OPEN", pb -> pb.permissions("p"))).check());
        assertThat(problems).containsExactlyInAnyOrder(
            "ERROR process SHARED v1: a publicVisitor() process holds its own permission alone"
                + " (public-process.SHARED): its callers have no other (decision D100)",
            "ERROR process SIGNED_IN v1: a publicVisitor() process asks nothing of a signed-in user (alternative"
                + " permissions, a second factor, a verified address): its callers are anonymous visitors (decision"
                + " D100)",
            "ERROR process VERIFIED v1: a publicVisitor() process asks nothing of a signed-in user (alternative"
                + " permissions, a second factor, a verified address): its callers are anonymous visitors (decision"
                + " D100)");
    }

    @Test
    void startingOrCancellingExternalJobsIsWarnedAbout() {
        // Every visitor is the one requester: per-requester limits and "own jobs" are shared by all (decision D100).
        List<String> problems = messages(visitors(process("CONSULT", pb -> pb.publicVisitor()
            .step("Start", com.jabiz.runtime.process.steps.StartExternalJob.<ProcessContext>of("it.consult",
                ctx -> java.util.Map.of()))
            .step("Cancel", com.jabiz.runtime.process.steps.CancelExternalJob.<ProcessContext>of("it.consult",
                ctx -> "job"))))
            .check());
        assertThat(problems).hasSize(2)
            .anyMatch(p -> p.startsWith("WARNING process CONSULT v1: starts external job it.consult:"))
            .anyMatch(p -> p.startsWith("WARNING process CONSULT v1: cancels external job it.consult:"));
    }

    @Test
    void theCallerIsKnownByItsActorAndItsOnePermission() {
        var request = new com.jabiz.context.RequestContext(PublicVisitorCaller.ACTOR, null, java.util.Locale.ENGLISH,
            "r", java.util.Set.of(), java.util.Set.of("public-process.QUOTE"));
        assertThat(PublicVisitorCaller.of(request)).contains(new PublicVisitorCaller("QUOTE"));
        assertThat(PublicVisitorCaller.of(new com.jabiz.context.RequestContext("user-1", null,
            java.util.Locale.ENGLISH, "r", java.util.Set.of(), java.util.Set.of("public-process.QUOTE")))).isEmpty();
        assertThat(PublicVisitorCaller.of(new com.jabiz.context.RequestContext(PublicVisitorCaller.ACTOR, null,
            java.util.Locale.ENGLISH, "r", java.util.Set.of(), java.util.Set.of("public-process.")))).isEmpty();
        assertThat(PublicVisitorCaller.of(null)).isEmpty();
    }
}
