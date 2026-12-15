package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.content.TakerTextCheck;
import com.jabiz.quizbuks.content.TakerTextExceptions;
import com.jabiz.quizbuks.content.TakerTextRules;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The three languages, package 4: the startup check {@link TakerTextCheck} over the real templates. No finding is
 * reported beyond the exceptions, every exception still names a finding (package 3 deletes what it fixes), and the
 * list of pending ones only shrinks.
 */
class TakerTextCheckIT extends QbItSupport {

    /** The size of {@link TakerTextExceptions#PENDING_PACKAGE_3} when written: lower it as entries go, never raise. */
    static final int PENDING_MAX = 119;

    @Autowired
    TakerTextCheck check;

    @Test
    void noTemplateATakerReadsPicksALanguageItself() {
        assertThat(check.check()).isEmpty();
        assertThat(check.findings()).isNotEmpty();
    }

    @Test
    void everyExceptionStillNamesAFinding() {
        Set<String> found = check.findings().stream().map(TakerTextRules.Finding::key).collect(Collectors.toSet());
        List<String> stale = new ArrayList<>();
        TakerTextExceptions.ALLOWED.keySet().stream().filter(k -> !found.contains(k)).forEach(stale::add);
        TakerTextExceptions.PENDING_PACKAGE_3.keySet().stream().filter(k -> !found.contains(k)).forEach(stale::add);
        assertThat(stale).as("exceptions that no longer match a finding: delete them").isEmpty();
    }

    @Test
    void thePendingListOnlyShrinks() {
        assertThat(TakerTextExceptions.PENDING_PACKAGE_3).hasSizeLessThanOrEqualTo(PENDING_MAX);
        assertThat(TakerTextExceptions.ALLOWED.keySet()).allMatch(k -> k.startsWith("qb.public.legal-"));
    }
}
