package com.jabiz.quizbuks.audience;

import java.util.List;

/**
 * What a sponsor is told of how many takers match their conditions (docs/quizbuks/plans/Q47-audience.md, D-Q47-5):
 * never a small number, which narrowing the conditions one at a time could tie to a person; under
 * {@link #THRESHOLD} only that it is fewer, otherwise the count rounded down to {@link #STEP}.
 *
 * <p>Q119d: with the conditions' order the page gave, also how many meet the first condition, the first two, and so on
 * ("N left" after each row), each rounded the same way: two neighbouring steps differ by a rounded number only.
 *
 * @param count     the rounded count; null when fewer than the threshold
 * @param fewerThan the threshold when the count is below it; null otherwise
 * @param steps     one a condition named in the order, in that order; none without an order
 */
public record AudienceCount(Long count, Integer fewerThan, List<Step> steps) {

    public static final int THRESHOLD = 20;
    public static final int STEP = 10;

    public AudienceCount {
        steps = steps == null ? List.of() : List.copyOf(steps);
    }

    /** One condition's step: the takers meeting it and every condition before it, rounded. */
    public record Step(String key, Long count, Integer fewerThan) {}

    public static AudienceCount of(long exact) {
        return of(exact, List.of(), List.of());
    }

    /** The rounded count, and the steps of {@code keys} from their exact counts (in the same order). */
    public static AudienceCount of(long exact, List<String> keys, List<Long> steps) {
        List<Step> rounded = new java.util.ArrayList<>();
        for (int i = 0; i < keys.size() && i < steps.size(); i++) {
            long n = steps.get(i);
            rounded.add(n < THRESHOLD ? new Step(keys.get(i), null, THRESHOLD)
                : new Step(keys.get(i), n - n % STEP, null));
        }
        return exact < THRESHOLD ? new AudienceCount(null, THRESHOLD, rounded)
            : new AudienceCount(exact - exact % STEP, null, rounded);
    }
}
