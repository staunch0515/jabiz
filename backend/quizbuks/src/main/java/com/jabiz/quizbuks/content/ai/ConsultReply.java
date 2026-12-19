package com.jabiz.quizbuks.content.ai;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * The AI consultation's next turn as stored and shown (boards B11, SAI): a question with its options (and, when the
 * person asked for something the platform does not do, the "目前没有" note before it), or the plan of fixed sections:
 * the recommended cases, the concrete steps by area and what the AI made of the business. The fees and the next step
 * are not the AI's: the pages write them from the platform's own words, so no amount is ever the AI's.
 *
 * @param kind         {@value #QUESTION} or {@value #PLAN}
 * @param text         the AI's words before the options or the plan
 * @param notAvailable the "目前没有" note: what the platform does not do and what it does instead; null when none
 * @param options      a question's options (the person may also write their own)
 * @param cases        the recommended cases (their names on the cases page)
 * @param steps        the plan's concrete steps
 */
public record ConsultReply(String kind, String text, String notAvailable, List<String> options, List<String> cases,
    List<Step> steps, String industry, String pain, String summary) {

    public static final String QUESTION = "QUESTION";
    public static final String PLAN = "PLAN";

    /** The areas a step is in; the Sponsor's page gives each its "去做" (none for the reward and the audience). */
    public static final Set<String> AREAS = Set.of("QUIZ", "PUBLICATION", "SKILLS", "REWARD", "AUDIENCE");

    public static final int MAX_OPTIONS = 6;
    public static final int MAX_CASES = 3;
    public static final int MAX_STEPS = 6;
    public static final int TEXT_LENGTH = 1_500;
    public static final int OPTION_LENGTH = 80;
    public static final int CASE_LENGTH = 80;
    public static final int STEP_LENGTH = 600;

    /** One step of the plan. */
    public record Step(String area, String text) {}

    public ConsultReply {
        options = options == null ? List.of() : List.copyOf(options);
        cases = cases == null ? List.of() : List.copyOf(cases);
        steps = steps == null ? List.of() : List.copyOf(steps);
    }

    /**
     * The reply kept within the shapes the pages show: lengths clipped, counts bounded, unknown areas dropped, empty
     * options gone; a plan without a step, or a question without options, is no reply (null). {@code mustPlan}: the
     * person's last free answer, a question is turned down (null) too.
     */
    public static ConsultReply check(ConsultReply reply, boolean mustPlan) {
        if (reply == null || reply.kind() == null || reply.text() == null) {
            return null;
        }
        String kind = reply.kind();
        if (!QUESTION.equals(kind) && !PLAN.equals(kind)) {
            return null;
        }
        if (mustPlan && !PLAN.equals(kind)) {
            return null;
        }
        List<String> options = new ArrayList<>();
        for (String option : reply.options()) {
            String clipped = clip(option, OPTION_LENGTH);
            if (clipped != null && !options.contains(clipped) && options.size() < MAX_OPTIONS) {
                options.add(clipped);
            }
        }
        List<String> cases = new ArrayList<>();
        List<Step> steps = new ArrayList<>();
        if (PLAN.equals(kind)) {
            for (String name : reply.cases()) {
                String clipped = clip(name, CASE_LENGTH);
                if (clipped != null && !cases.contains(clipped) && cases.size() < MAX_CASES) {
                    cases.add(clipped);
                }
            }
            for (Step step : reply.steps()) {
                String text = step == null ? null : clip(step.text(), STEP_LENGTH);
                if (text != null && AREAS.contains(step.area()) && steps.size() < MAX_STEPS) {
                    steps.add(new Step(step.area(), text));
                }
            }
            if (steps.isEmpty()) {
                return null;
            }
            options = List.of();
        } else if (options.isEmpty()) {
            return null;
        }
        String text = clip(reply.text(), TEXT_LENGTH);
        return new ConsultReply(kind, text == null ? "" : text, clip(reply.notAvailable(), TEXT_LENGTH), options,
            cases, steps, clip(reply.industry(), 100), clip(reply.pain(), 200), clip(reply.summary(), 1_000));
    }

    static String clip(String value, int max) {
        if (value == null) {
            return null;
        }
        String stripped = value.strip();
        if (stripped.isEmpty()) {
            return null;
        }
        return stripped.length() <= max ? stripped : stripped.substring(0, max);
    }
}
