package com.jabiz.quizbuks.it;

import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.sponsorpackage.PackageImportProcesses;
import com.jabiz.runtime.process.steps.CallProcess;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;

/**
 * Q119l: {@code QB_PACKAGE_IMPORT_START} and {@code _STEP} are {@code subProcessOnly()} (only the first launch runs them,
 * acting as a Sponsor). The tests of their rules reach them through these test-only relays, which run them as
 * sub-processes of a top-level process of the Sponsor's: what the first launch's step does, with the caller's token.
 */
@TestConfiguration
public class PackageImportRelays {

    static final String START = "IT_QB_PACKAGE_IMPORT_START";
    static final String STEP = "IT_QB_PACKAGE_IMPORT_STEP";

    private static final String IN = "in";
    private static final String OUT = "out";

    /** The relay of a package import process (the process itself is refused by the process API). */
    static String relayOf(String process) {
        return switch (process) {
            case PackageImportProcesses.START -> START;
            case PackageImportProcesses.STEP -> STEP;
            default -> process;
        };
    }

    @Bean
    ProcessDefinition<PackageImportProcesses.StartInput, PackageImportProcesses.ImportView, ProcessContext>
        itPackageImportStartRelay() {
        return relay(START, PackageImportProcesses.START, PackageImportProcesses.StartInput.class,
            PackageImportProcesses.ImportView.class);
    }

    @Bean
    ProcessDefinition<PackageImportProcesses.StepInput, PackageImportProcesses.StepOutput, ProcessContext>
        itPackageImportStepRelay() {
        return relay(STEP, PackageImportProcesses.STEP, PackageImportProcesses.StepInput.class,
            PackageImportProcesses.StepOutput.class);
    }

    private static <I, O> ProcessDefinition<I, O, ProcessContext> relay(String name, String target, Class<I> input,
        Class<O> output) {
        return ProcessDefinition.define(name, 1, input, output, ProcessContext.class, pb -> pb
            .permissions(QbPermissions.CONTENT_WRITE)
            .requiresVerifiedEmail()
            .contextFactory((start, in) -> {
                ProcessContext ctx = new ProcessContext(start);
                ctx.put(IN, in);
                return ctx;
            })
            .outputMapper(ctx -> ctx.get(OUT, output))
            .step("Run " + target, CallProcess.<ProcessContext>of(target, 1, ctx -> ctx.get(IN), OUT)));
    }
}
