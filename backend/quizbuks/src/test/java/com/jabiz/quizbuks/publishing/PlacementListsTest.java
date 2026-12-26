package com.jabiz.quizbuks.publishing;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * S11q: every list a Taker or a visitor reads leaves a link-only publication out. A template of the App or the public
 * pages that keeps invited publications out of a list (its cards' {@code audience = 'PUBLIC'}) is such a list, and so
 * must say {@code placement = 'FEED'} too; the start page ({@code qb.app.publication}, {@code publication-tiers}) and
 * the share page are reached by the link, and read the audience otherwise, so they are not lists. LinkOnlyIT runs the
 * lists themselves.
 */
class PlacementListsTest {

    static final List<Path> ROOTS = List.of(Path.of("src/main/resources/queries/qb/app"),
        Path.of("src/main/resources/queries/qb/public"));
    static final Pattern LISTS_PUBLIC = Pattern.compile("QbPublicationCard\\.audience}} = 'PUBLIC'(?!\\s*\\n\\s*OR)");
    static final Pattern FEED_ONLY = Pattern.compile("QbPublicationCard\\.placement}} = 'FEED'");

    /** The templates the requester's lists come from, each checked to say it (the search's count, the maps). */
    static final List<String> LISTS = List.of("app/feed.sql", "app/search-sponsors.sql", "app/sponsor-contrib.sql",
        "app/sponsor-tier-locked.sql", "app/platform-gates.sql", "app/sponsor-past-publications.sql",
        "app/tree-upcoming.sql", "app/criterion-sponsors.sql", "public/certificate-earned.sql",
        "public/sponsor-page-publications.sql");

    /**
     * Not lists: a Sponsor's own notice about one of its publications (the inbox and its badge) is the Sponsor's
     * deliberate message, as handing out the link is; it reaches whom it always did.
     */
    static final List<String> NOT_LISTS = List.of("inbox.sql", "inbox-unread.sql");

    @Test
    void everyListOfPublicCardsLeavesTheLinkOnlyOnesOut() throws IOException {
        for (Path root : ROOTS) {
            try (Stream<Path> files = Files.list(root)) {
                for (Path file : files.filter(f -> f.toString().endsWith(".sql"))
                    .filter(f -> !NOT_LISTS.contains(f.getFileName().toString())).toList()) {
                    String sql = Files.readString(file);
                    if (LISTS_PUBLIC.matcher(sql).find()) {
                        assertThat(FEED_ONLY.matcher(sql).find()).as(file + " lists public cards").isTrue();
                    }
                }
            }
        }
    }

    @Test
    void theNamedListsSayIt() throws IOException {
        for (String list : LISTS) {
            Path file = Path.of("src/main/resources/queries/qb").resolve(list);
            assertThat(FEED_ONLY.matcher(Files.readString(file)).find()).as(list).isTrue();
        }
    }

    /** The lists that count or name what is answered: a video publication has nothing to answer and stays out. */
    static final List<String> ANSWERED_ONLY = List.of("app/search-sponsors.sql", "app/sponsor-contrib.sql",
        "app/sponsor-tier-locked.sql", "app/platform-gates.sql", "app/tree-upcoming.sql",
        "public/certificate-earned.sql");

    /**
     * Q127 (package C): the takers' pages show a video publication where publications are listed (the home, a
     * Sponsor's page and its past ones, the way to a Sponsor's questions); the lists about answering leave it out.
     * A list named in neither is a new one: decide which it is.
     */
    @Test
    void theListsAboutAnsweringLeaveVideoPublicationsOutAndTheOthersListThem() throws IOException {
        for (String list : LISTS) {
            Path file = Path.of("src/main/resources/queries/qb").resolve(list);
            boolean leavesOut = Files.readString(file).contains("QbPublicationCard.kind}} <> 'VIDEO'");
            assertThat(leavesOut).as(list).isEqualTo(ANSWERED_ONLY.contains(list));
        }
    }

    @Test
    void theStartPageAndTheSharePageDoNot() throws IOException {
        for (String page : List.of("app/publication.sql", "app/publication-tiers.sql", "public/publication.sql")) {
            Path file = Path.of("src/main/resources/queries/qb").resolve(page);
            assertThat(Files.readString(file)).as(page).doesNotContain("QbPublicationCard.placement}}");
        }
    }
}
