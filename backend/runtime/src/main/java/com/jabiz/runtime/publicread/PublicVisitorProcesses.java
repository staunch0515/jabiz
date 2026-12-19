package com.jabiz.runtime.publicread;

import com.jabiz.process.ProcessAccess;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.runtime.check.CheckProblem;
import com.jabiz.runtime.check.PlatformCheck;
import com.jabiz.runtime.process.ProcessRegistry;
import com.jabiz.runtime.process.steps.CancelExternalJob;
import com.jabiz.runtime.process.steps.StartExternalJob;
import com.jabiz.security.MfaRequirement;
import com.jabiz.security.PublicVisitorCaller;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.function.Supplier;

/**
 * The processes anonymous visitors run (decision D100; docs/design/15-public-access.md section 11) and their startup
 * check, every problem at once. A {@code publicVisitor()} process holds its own visitor permission alone
 * ({@link PublicVisitorCaller#permission}) and asks nothing of a signed-in user: no alternative permissions, no second
 * factor, no verified address, no row it acts on. Its rate limits are checked with the others
 * ({@code ProcessAdmissionChecks}: per-address and per-instance required, per-user refused).
 */
@Component
public class PublicVisitorProcesses implements PlatformCheck {

    static final String CATEGORY = "PUBLIC_VISITOR";

    private final Supplier<ProcessRegistry> processes;

    @Autowired
    public PublicVisitorProcesses(ObjectProvider<ProcessRegistry> processes) {
        this((Supplier<ProcessRegistry>) processes::getIfAvailable);
    }

    PublicVisitorProcesses(Supplier<ProcessRegistry> processes) {
        this.processes = processes;
    }

    /**
     * The process a visitor runs under {@code name}: the latest version, declared {@code publicVisitor()} with its
     * permission alone; empty for any other process, so that the entry says nothing about what else exists.
     */
    public Optional<ProcessDefinition<?, ?, ?>> find(String name) {
        ProcessRegistry registry = processes.get();
        if (registry == null || name == null || name.isBlank()) {
            return Optional.empty();
        }
        return registry.findLatest(name).filter(definition -> definition.access() == ProcessAccess.PUBLIC_VISITOR
            && definition.permissions().equals(Set.of(PublicVisitorCaller.permission(definition.name()))));
    }

    @Override
    public List<CheckProblem> check() {
        List<CheckProblem> problems = new ArrayList<>();
        ProcessRegistry registry = processes.get();
        if (registry == null) {
            return problems;
        }
        for (ProcessDefinition<?, ?, ?> definition : registry.all()) {
            if (definition.access() != ProcessAccess.PUBLIC_VISITOR) {
                continue;
            }
            String location = "process " + definition.name() + " v" + definition.version();
            if (!definition.permissions().equals(Set.of(PublicVisitorCaller.permission(definition.name())))) {
                problems.add(CheckProblem.error(CATEGORY, location, "a publicVisitor() process holds its own"
                    + " permission alone (" + PublicVisitorCaller.permission(definition.name()) + "): its callers"
                    + " have no other (decision D100)"));
            }
            if (!definition.alternativePermissions().isEmpty() || definition.mfa() != MfaRequirement.NONE
                || definition.verifiedEmail()) {
                problems.add(CheckProblem.error(CATEGORY, location, "a publicVisitor() process asks nothing of a"
                    + " signed-in user (alternative permissions, a second factor, a verified address): its callers"
                    + " are anonymous visitors (decision D100)"));
            }
            // Every visitor is the one requester: a job type's per-requester limit is one share for all of them.
            definition.steps().stream()
                .filter(step -> step.metadata() instanceof StartExternalJob.Metadata<?>)
                .map(step -> ((StartExternalJob.Metadata<?>) step.metadata()).jobType())
                .distinct()
                .forEach(type -> problems.add(CheckProblem.warning(CATEGORY, location, "starts external job " + type
                    + ": every visitor is the one requester public-visitor, so the type's maxOpenPerRequester is one"
                    + " share for all visitors; limit the jobs by what the input carries (decision D100)")));
            // Cancelling "the operator's own" jobs means any visitor's: one who knows another's job id cancels it.
            definition.steps().stream()
                .filter(step -> step.metadata() instanceof CancelExternalJob.Metadata<?> cancel
                    && cancel.requestedBy() == null)
                .flatMap(step -> ((CancelExternalJob.Metadata<?>) step.metadata()).jobTypes().stream())
                .distinct()
                .forEach(type -> problems.add(CheckProblem.warning(CATEGORY, location, "cancels external job " + type
                    + ": every visitor is the one requester public-visitor, so any visitor may cancel any visitor's"
                    + " job of the type; check a secret the input carries before cancelling (decision D100)")));
            if (definition.actsOn() != null) {
                problems.add(CheckProblem.error(CATEGORY, location, "a publicVisitor() process acts on no row"
                    + " (actsOn): nobody signed in sees the console's row actions (decision D100)"));
            }
        }
        return problems;
    }
}
