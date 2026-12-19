package com.jabiz.runtime.process;

import com.jabiz.i18n.MessageCatalog;
import com.jabiz.process.BlockingStep;
import com.jabiz.process.ComputeStep;
import com.jabiz.process.ProcessAccess;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.process.StepDefinition;
import com.jabiz.runtime.check.CheckProblem;
import com.jabiz.runtime.check.PlatformCheck;
import com.jabiz.runtime.process.steps.CallProcess;
import com.jabiz.runtime.process.steps.CheckedStep;
import org.springframework.context.ApplicationContext;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Startup checks of the registered processes (docs/design/06-process.md section 9), category {@code PROCESS}:
 * <ul>
 *   <li>every step is a {@link StepHandler}, {@link ComputeStep} or {@link BlockingStep}, and every step class that
 *       is not declared in place has exactly one bean;</li>
 *   <li>references of platform steps resolve (datasets, templates, called processes, the event publisher);</li>
 *   <li>the call graph is acyclic; calls of deprecated versions are warned about; calls of {@code entryOnly()}
 *       processes are errors, and so are calls of {@code internal()} ones from processes that are not
 *       {@code internal()} themselves (decision D41);</li>
 *   <li>every process declares permissions (a warning in the {@code dev} profile);</li>
 *   <li>a process not listed in the catalog ({@code internal()}, {@code entryOnly()}, {@code subProcessOnly()})
 *       declares no {@code actsOn}: it cannot be offered as an action (decision D41);</li>
 *   <li>the input form schema of every listed process describes all its input (a warning otherwise);</li>
 *   <li>every listed process has its name, its description and the names of its inputs in every language (a
 *       warning otherwise, decision D85).</li>
 * </ul>
 */
@Component
public class ProcessChecks implements PlatformCheck {

    public static final String CATEGORY = "PROCESS";

    private final ProcessRegistry registry;
    private final ApplicationContext beans;
    private final MessageCatalog messages;
    private final boolean development;

    public ProcessChecks(ProcessRegistry registry, ApplicationContext beans, MessageCatalog messages,
        Environment environment) {
        this.registry = registry;
        this.beans = beans;
        this.messages = messages;
        this.development = environment.acceptsProfiles(Profiles.of("dev"));
    }

    /** The platform's processes with alternative permissions, which check both themselves (decision D51). */
    private static final Set<String> PLATFORM_ALTERNATIVES = Set.of(
        com.jabiz.runtime.approval.ApprovalProcesses.DECIDE);

    /** Names whose message keys would mix with the shared names of inputs (decision D85). */
    private static final Set<String> RESERVED_NAMES = Set.of("input", "hint");

    @Override
    public List<CheckProblem> check() {
        List<CheckProblem> problems = new ArrayList<>();
        Map<String, Set<String>> calls = new LinkedHashMap<>();
        for (ProcessDefinition<?, ?, ?> definition : registry.all()) {
            String process = key(definition);
            calls.put(process, new LinkedHashSet<>());
            if (definition.permissions().isEmpty()) {
                String message = "declares no permissions";
                problems.add(development
                    ? CheckProblem.warning(CATEGORY, process, message + " (allowed in the dev profile only)")
                    : CheckProblem.error(CATEGORY, process, message));
            }
            if (!definition.alternativePermissions().isEmpty()
                && !PLATFORM_ALTERNATIVES.contains(definition.name())) {
                // Decision D51: the process itself must decide what each set allows, and check segregation of
                // duties for what it uses - the entry point does neither for it.
                problems.add(CheckProblem.warning(CATEGORY, process, "declares alternative permissions"
                    + " (orPermissions): it must check itself what each set lets a caller do, and segregation of"
                    + " duties for the permissions it uses; declare one set unless that is meant"));
            }
            for (StepDefinition<?, ?> step : definition.steps()) {
                checkStep(definition, step, problems, calls.get(process));
            }
            if (!definition.listed() && definition.actsOn() != null) {
                problems.add(CheckProblem.error(CATEGORY, process, "is " + definition.access()
                    + " (decision D41) and cannot act on " + definition.actsOn().entity()
                    + ": it is never offered as an action; remove actsOn"));
            }
            if (RESERVED_NAMES.contains(definition.name())) {
                problems.add(CheckProblem.error(CATEGORY, process, "is named " + definition.name()
                    + ", which the message keys process.input.<name> and process.hint.<name> use (decision D85)"));
            }
            if (definition.listed()) {
                // Clients build the process form from this schema; what it cannot describe is entered as raw JSON.
                ProcessInputSchemas.Result schema = ProcessInputSchemas.of(definition.inputType());
                for (String unsupported : schema.problems()) {
                    problems.add(CheckProblem.warning(CATEGORY, process,
                        "input form cannot describe " + unsupported + " (entered as raw JSON)"));
                }
                labels(definition, schema.schema(), process).ifPresent(problems::add);
            }
        }
        findCycle(calls).ifPresent(cycle -> problems.add(CheckProblem.error(CATEGORY, cycle.getFirst(),
            "call cycle: " + String.join(" -> ", cycle))));
        return problems;
    }

    /**
     * Decision D85: a listed process is named and described, and so is each of its inputs, in every language;
     * otherwise forms show input codes and the definition's English text. A warning for now.
     */
    private Optional<CheckProblem> labels(ProcessDefinition<?, ?, ?> definition, Map<String, Object> schema,
        String process) {
        String name = definition.name();
        // In the order of the form: the process, its description, its inputs.
        Map<String, java.util.function.Function<Locale, Optional<String>>> texts = new LinkedHashMap<>();
        texts.put("process." + name, locale -> messages.find("process." + name, locale));
        texts.put(ProcessInputLabels.descriptionKey(name),
            locale -> messages.find(ProcessInputLabels.descriptionKey(name), locale));
        for (String path : ProcessInputLabels.paths(schema)) {
            texts.put(ProcessInputLabels.labelKey(name, path),
                locale -> ProcessInputLabels.label(name, path, messages, locale));
        }
        Map<String, List<String>> missing = new LinkedHashMap<>();
        texts.forEach((key, text) -> {
            List<String> languages = messages.supportedLocales().stream()
                .filter(locale -> text.apply(locale).isEmpty()).map(Locale::getLanguage).toList();
            if (!languages.isEmpty()) {
                missing.put(key, languages);
            }
        });
        if (missing.isEmpty()) {
            return Optional.empty();
        }
        int languages = messages.supportedLocales().size();
        List<String> listed = missing.entrySet().stream()
            .map(entry -> entry.getValue().size() == languages ? entry.getKey()
                : entry.getKey() + " [" + String.join(", ", entry.getValue()) + "]")
            .toList();
        return Optional.of(CheckProblem.warning(CATEGORY, process, "has no text for " + String.join(", ", listed)
            + " (decision D85: forms show codes and the definition's text instead; an input may be named by the"
            + " shared process.input.<name>)"));
    }

    private void checkStep(ProcessDefinition<?, ?, ?> definition, StepDefinition<?, ?> step,
        List<CheckProblem> problems, Set<String> calls) {
        String location = key(definition) + " step '" + step.stepName() + "'";
        Class<?> type = step.handlerClass();
        boolean supported = StepHandler.class.isAssignableFrom(type) || ComputeStep.class.isAssignableFrom(type)
            || BlockingStep.class.isAssignableFrom(type);
        if (!supported) {
            problems.add(CheckProblem.error(CATEGORY, location, type.getName()
                + " is neither a StepHandler, a ComputeStep nor a BlockingStep"));
            return;
        }
        if (step.isInline()) {
            return;
        }
        String[] names = beans.getBeanNamesForType(type);
        if (names.length != 1) {
            problems.add(CheckProblem.error(CATEGORY, location, "expected exactly one bean of type "
                + type.getName() + " but found " + names.length));
            return;
        }
        Object bean = beans.getBean(names[0]);
        if (bean instanceof CheckedStep<?> checked) {
            for (String problem : problemsOf(checked, step.metadata())) {
                problems.add(CheckProblem.error(CATEGORY, location, problem));
            }
        }
        if (step.metadata() instanceof CallProcess.Metadata<?> call) {
            CallProcess.resolve(registry, call).ifPresent(target -> {
                calls.add(key(target));
                if (target.access() == ProcessAccess.ENTRY_ONLY) {
                    problems.add(CheckProblem.error(CATEGORY, location, "calls " + key(target)
                        + ", which only its platform entry point runs (entryOnly, decision D41)"));
                }
                if (target.access() == ProcessAccess.APP_PROXY) {
                    problems.add(CheckProblem.error(CATEGORY, location, "calls " + key(target)
                        + ", which only its app proxy runs (appProxy, decision D60)"));
                }
                if (target.access() == ProcessAccess.PUBLIC_VISITOR) {
                    problems.add(CheckProblem.error(CATEGORY, location, "calls " + key(target)
                        + ", which only the public visitor entry runs (publicVisitor, decision D100)"));
                }
                // Only a process the system runs may call a hand-off point. Whether an open process's root runs as the
                // system is not known here; only internal() callers are taken to.
                if (target.access() == ProcessAccess.INTERNAL && definition.access() != ProcessAccess.INTERNAL) {
                    problems.add(CheckProblem.error(CATEGORY, location, "calls " + key(target)
                        + ", which is internal() and runs as the system only, from a process that is "
                        + definition.access() + ": declare the callee subProcessOnly() or the caller internal() "
                        + "(decision D41)"));
                }
                if (target.deprecated()) {
                    problems.add(CheckProblem.warning(CATEGORY, location, "calls deprecated process " + key(target)));
                }
            });
        }
    }

    @SuppressWarnings("unchecked")
    private static <M> List<String> problemsOf(CheckedStep<M> step, Object metadata) {
        // The builder binds a step class to its metadata type, so the metadata is an M.
        return step.problems((M) metadata);
    }

    /** One cycle of the call graph as a path whose first and last node are the same, if there is one. */
    private static Optional<List<String>> findCycle(Map<String, Set<String>> calls) {
        Map<String, Integer> state = new HashMap<>();
        for (String start : calls.keySet()) {
            List<String> path = new ArrayList<>();
            List<String> cycle = visit(start, calls, state, path, new HashSet<>());
            if (cycle != null) {
                return Optional.of(cycle);
            }
        }
        return Optional.empty();
    }

    private static final int VISITING = 1;
    private static final int DONE = 2;

    private static List<String> visit(String node, Map<String, Set<String>> calls, Map<String, Integer> state,
        List<String> path, Set<String> onPath) {
        Integer current = state.get(node);
        if (current != null && current == DONE) {
            return null;
        }
        if (onPath.contains(node)) {
            List<String> cycle = new ArrayList<>(path.subList(path.indexOf(node), path.size()));
            cycle.add(node);
            return cycle;
        }
        state.put(node, VISITING);
        path.add(node);
        onPath.add(node);
        for (String next : calls.getOrDefault(node, Set.of())) {
            List<String> cycle = visit(next, calls, state, path, onPath);
            if (cycle != null) {
                return cycle;
            }
        }
        path.removeLast();
        onPath.remove(node);
        state.put(node, DONE);
        return null;
    }

    private static String key(ProcessDefinition<?, ?, ?> definition) {
        return definition.name() + "@" + definition.version();
    }
}
