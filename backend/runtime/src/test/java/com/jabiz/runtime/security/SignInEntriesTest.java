package com.jabiz.runtime.security;

import com.jabiz.runtime.check.CheckProblem;
import com.jabiz.runtime.web.JabizWebProperties;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/** Sign-in entries and their startup check (docs/design/10-security.md section 15; decision D36 item 1). */
class SignInEntriesTest {

    private static SignInEntries.Config config(List<String> accepted, Boolean registration, List<String> granted,
        Boolean verified, String appPath) {
        return new SignInEntries.Config(accepted, registration, granted, verified, appPath, null, null);
    }

    private static SignInEntries.Config sessions(List<String> accepted, Duration ttl, Duration idle,
        String persistence) {
        return new SignInEntries.Config(accepted, null, null, null, null,
            new SignInEntries.SessionConfig(ttl, idle, persistence), null);
    }

    @Test
    void withoutConfigurationTheAdministrationAcceptsEveryRole() {
        SignInEntries entries = new SignInEntries(Map.of(), false, null);

        SignInEntries.Entry admin = entries.find(null).orElseThrow();
        assertThat(admin.name()).isEqualTo("admin");
        assertThat(admin.accepts("ANYTHING")).isTrue();
        assertThat(admin.requireVerifiedEmail()).isFalse();
        assertThat(entries.find("admin")).contains(admin);
        assertThat(entries.find("portal")).isEmpty();
        assertThat(entries.all()).containsExactly(admin);
        assertThat(entries.check()).isEmpty();
        // An entry that is not configured accepts nobody (default deny).
        assertThat(entries.resolve("portal").accepts("CUSTOMER")).isFalse();
        assertThat(entries.resolve(null)).isEqualTo(admin);
    }

    @Test
    void configuredEntriesAndAnOverriddenAdministration() {
        SignInEntries entries = new SignInEntries(Map.of(
            "portal", config(List.of("CUSTOMER"), true, List.of("CUSTOMER"), true, "/portal/"),
            "admin", config(List.of("ADMIN", "CLERK"), null, null, null, null)), true, () -> List.of("CUSTOMER",
            "ADMIN", "CLERK"));

        SignInEntries.Entry portal = entries.find("portal").orElseThrow();
        assertThat(portal).isEqualTo(new SignInEntries.Entry("portal", Set.of("CUSTOMER"), true, Set.of("CUSTOMER"),
            true, "/portal/"));
        assertThat(portal.accepts("ADMIN")).isFalse();
        SignInEntries.Entry admin = entries.find(null).orElseThrow();
        assertThat(admin.accepts("ADMIN")).isTrue();
        assertThat(admin.accepts("CUSTOMER")).isFalse();
        assertThat(admin.appPath()).isEqualTo("/");
        assertThat(entries.check()).isEmpty();
    }

    @Test
    void everyProblemIsReportedAtOnce() {
        SignInEntries entries = new SignInEntries(Map.of(
            "Bad_Name", config(List.of("A"), null, null, null, null),
            "nobody", config(List.of(), null, null, null, null),
            "loose", config(List.of("A"), true, List.of("B"), null, "portal"),
            "empty", config(List.of("A"), true, List.of(), null, "/x/../y"),
            "wild", config(List.of("*"), true, List.of("*"), null, "/")), false, () -> List.of("A"));

        List<String> errors = entries.check().stream().filter(CheckProblem::isError)
            .map(p -> p.location() + ": " + p.message()).toList();
        assertThat(errors).anySatisfy(e -> assertThat(e).startsWith("jabiz.security.entries.Bad_Name: the name"));
        assertThat(errors).anySatisfy(e -> assertThat(e).contains("nobody: accepted-roles is empty"));
        assertThat(errors).anySatisfy(e -> assertThat(e).contains("loose: registration role B is not among"));
        assertThat(errors).anySatisfy(e -> assertThat(e).contains("loose: app-path must be an absolute path"));
        assertThat(errors).anySatisfy(e -> assertThat(e).contains("empty: self-registration is on, but "
            + "registration-roles is empty"));
        assertThat(errors).anySatisfy(e -> assertThat(e).contains("empty: app-path"));
        assertThat(errors).anySatisfy(e -> assertThat(e).contains("wild: registration-roles cannot be *"));

        List<String> warnings = entries.check().stream().filter(p -> !p.isError()).map(CheckProblem::message)
            .toList();
        // Mail is off while entries let people register; role B does not exist.
        assertThat(warnings).anySatisfy(w -> assertThat(w).contains("jabiz.mail.enabled"));
        assertThat(warnings).anySatisfy(w -> assertThat(w).isEqualTo("role B does not exist (yet)"));
        // Only entries without errors are offered; the administration is still there.
        assertThat(entries.all()).extracting(SignInEntries.Entry::name).containsExactly("admin");
    }

    @Test
    void registeredUsersMustNotReachTheAdministration() {
        // Unconfigured, the administration accepts every role: an error while anyone may register.
        SignInEntries open = new SignInEntries(Map.of(
            "portal", config(List.of("CUSTOMER"), true, List.of("CUSTOMER"), true, "/")), true, null);
        assertThat(open.check()).filteredOn(CheckProblem::isError).singleElement().satisfies(p -> {
            assertThat(p.location()).isEqualTo("jabiz.security.entries.admin.accepted-roles");
            assertThat(p.message()).contains("accepts every role while entry portal lets people register");
        });

        // Configured, it must not accept a role a registration grants.
        SignInEntries overlapping = new SignInEntries(Map.of(
            "portal", config(List.of("CUSTOMER"), true, List.of("CUSTOMER"), true, "/"),
            "admin", config(List.of("ADMIN", "CUSTOMER"), null, null, null, null)), true, null);
        assertThat(overlapping.check()).filteredOn(CheckProblem::isError).singleElement().satisfies(p ->
            assertThat(p.message()).isEqualTo("the administration accepts CUSTOMER, which entry portal grants to "
                + "whoever registers"));

        // The administration never lets people register itself: they would register straight into it.
        SignInEntries selfRegistering = new SignInEntries(Map.of(
            "admin", config(List.of("ADMIN"), true, List.of("ADMIN"), null, null)), true, null);
        assertThat(selfRegistering.check()).filteredOn(CheckProblem::isError).singleElement().satisfies(p -> {
            assertThat(p.location()).isEqualTo("jabiz.security.entries.admin.self-registration");
            assertThat(p.message()).isEqualTo("the administration entry cannot allow self-registration");
        });

        // Without registration, or with the administration's own roles only, there is nothing to report.
        assertThat(new SignInEntries(Map.of("portal", config(List.of("CUSTOMER"), false, null, true, "/")), true,
            null).check()).isEmpty();
        assertThat(new SignInEntries(Map.of(
            "portal", config(List.of("CUSTOMER"), true, List.of("CUSTOMER"), true, "/"),
            "admin", config(List.of("ADMIN"), null, null, null, null)), true, null).check()).isEmpty();
    }

    @Test
    void entriesSetTheirOwnSessionsOrHaveTheGlobalOnes() {
        SignInEntries.Session global = new SignInEntries.Session(Duration.ofHours(4), Duration.ofMinutes(20),
            SignInEntries.Persistence.TAB);
        SignInEntries entries = new SignInEntries(Map.of(
            "app", sessions(List.of("PLAYER"), Duration.ofDays(30), Duration.ZERO, "device"),
            "shop", sessions(List.of("SELLER"), null, Duration.ofHours(1), null),
            "kiosk", config(List.of("KIOSK"), null, null, null, null)), false, null, global);

        assertThat(entries.session("app")).isEqualTo(new SignInEntries.Session(Duration.ofDays(30), Duration.ZERO,
            SignInEntries.Persistence.DEVICE));
        assertThat(entries.session("app").idleEnds()).isFalse();
        assertThat(entries.session("shop")).isEqualTo(new SignInEntries.Session(Duration.ofHours(4),
            Duration.ofHours(1), SignInEntries.Persistence.TAB));
        assertThat(entries.session("kiosk")).isEqualTo(global);
        // The administration, unconfigured, and an entry that went away: the global settings.
        assertThat(entries.session(null)).isEqualTo(global);
        assertThat(entries.session("gone")).isEqualTo(global);
        assertThat(entries.check()).isEmpty();
        assertThat(SignInEntries.Persistence.DEVICE.value()).isEqualTo("device");
    }

    @Test
    void theAdministrationNeverKeepsSessionsOnTheDeviceAndLifetimesAreBounded() {
        SignInEntries entries = new SignInEntries(Map.of(
            "admin", sessions(List.of("ADMIN"), null, null, "DEVICE"),
            "long", sessions(List.of("A"), Duration.ofDays(91), null, null),
            "none", sessions(List.of("A"), Duration.ZERO, null, null),
            "back", sessions(List.of("A"), null, Duration.ofMinutes(-1), null),
            "odd", sessions(List.of("A"), Duration.ofDays(90), null, "disk")), false, null);

        List<String> errors = entries.check().stream().filter(CheckProblem::isError)
            .map(p -> p.location() + ": " + p.message()).toList();
        assertThat(errors).anySatisfy(e -> assertThat(e).isEqualTo("jabiz.security.entries.admin: session.persistence "
            + "cannot be device for the administration entry: its sessions stay in the tab"));
        assertThat(errors).anySatisfy(e -> assertThat(e).startsWith("jabiz.security.entries.long: "
            + "session.refresh-token-ttl must be positive and at most 90 days"));
        assertThat(errors).anySatisfy(e -> assertThat(e).startsWith("jabiz.security.entries.none: "
            + "session.refresh-token-ttl must be positive"));
        assertThat(errors).anySatisfy(e -> assertThat(e).startsWith("jabiz.security.entries.back: "
            + "session.idle-timeout must not be negative"));
        assertThat(errors).anySatisfy(e -> assertThat(e).isEqualTo("jabiz.security.entries.odd: session.persistence "
            + "must be tab or device, not 'disk'"));
        assertThat(errors).hasSize(5);
        // Nor does the administration end its idle lock.
        assertThat(new SignInEntries(Map.of("admin", sessions(List.of("ADMIN"), null, Duration.ZERO, null)), false,
            null).check()).singleElement().satisfies(p -> {
                assertThat(p.isError()).isTrue();
                assertThat(p.message()).isEqualTo("session.idle-timeout cannot be 0 for the administration entry: "
                    + "its sessions end when idle");
            });
        // None of them is offered; the configured administration is not either (requests for it are refused).
        assertThat(entries.all()).isEmpty();
        // 90 days is the bound itself; the global lifetime is not bound (the administration has always used it).
        assertThat(new SignInEntries(Map.of("ok", sessions(List.of("A"), Duration.ofDays(90), null, "device")), false,
            null, new SignInEntries.Session(Duration.ofDays(120), Duration.ofMinutes(15),
                SignInEntries.Persistence.TAB)).check()).isEmpty();
    }

    @Test
    void longSessionsNeverAcceptEveryRole() {
        SignInEntries entries = new SignInEntries(Map.of(
            "kept", sessions(List.of("*"), null, null, "device"),
            "awake", sessions(List.of("A", "*"), null, Duration.ZERO, null),
            "plain", sessions(List.of("*"), null, null, null)), false, null);

        assertThat(entries.check()).filteredOn(CheckProblem::isError).extracting(p -> p.location() + ": "
            + p.message()).containsExactlyInAnyOrder(
                "jabiz.security.entries.kept: accepted-roles cannot be * for an entry with long sessions "
                    + "(persistence device or idle-timeout 0): list its roles",
                "jabiz.security.entries.awake: accepted-roles cannot be * for an entry with long sessions "
                    + "(persistence device or idle-timeout 0): list its roles");
        assertThat(entries.all()).extracting(SignInEntries.Entry::name).containsExactlyInAnyOrder("admin", "plain");
        assertThat(entries.session("plain").longLived()).isFalse();
        assertThat(new SignInEntries.Session(Duration.ofDays(1), Duration.ZERO, SignInEntries.Persistence.TAB)
            .longLived()).isTrue();
        assertThat(new SignInEntries.Session(Duration.ofDays(1), Duration.ofMinutes(15),
            SignInEntries.Persistence.DEVICE).longLived()).isTrue();
    }

    @Test
    void aMailedLinkNeverSignsInToTheAdministrationNorToAnEntryTakingEveryRole() {
        SignInEntries entries = new SignInEntries(Map.of(
            "admin", emailLink(List.of("ADMIN")),
            "wild", emailLink(List.of("A", "*")),
            "portal", emailLink(List.of("A"))), false, null);

        assertThat(entries.check()).filteredOn(CheckProblem::isError).extracting(p -> p.location() + ": "
            + p.message()).containsExactlyInAnyOrder(
                "jabiz.security.entries.admin: email-link cannot be on for the administration entry or an entry "
                    + "accepting every role",
                "jabiz.security.entries.wild: email-link cannot be on for the administration entry or an entry "
                    + "accepting every role");
        assertThat(entries.all()).extracting(SignInEntries.Entry::name).containsExactly("portal");
        assertThat(entries.find("portal").orElseThrow().emailLink()).isTrue();
        // Off unless said.
        assertThat(new SignInEntries(Map.of("plain", config(List.of("A"), null, null, null, null)), false, null)
            .find("plain").orElseThrow().emailLink()).isFalse();
    }

    @Test
    void theAdministrationsUsersNeverAskForTheDeletionOfTheirAccountThemselves() {
        SignInEntries entries = new SignInEntries(Map.of(
            "admin", accountDeletion(List.of("ADMIN")),
            "wild", accountDeletion(List.of("A", "*")),
            "portal", accountDeletion(List.of("A"))), false, null);

        assertThat(entries.check()).filteredOn(CheckProblem::isError).extracting(p -> p.location() + ": "
            + p.message()).containsExactlyInAnyOrder(
                "jabiz.security.entries.admin: account-deletion cannot be on for the administration entry or an entry"
                    + " accepting every role",
                "jabiz.security.entries.wild: account-deletion cannot be on for the administration entry or an entry"
                    + " accepting every role");
        assertThat(entries.find("portal").orElseThrow().accountDeletion()).isTrue();
        // Off unless said.
        assertThat(new SignInEntries(Map.of("plain", config(List.of("A"), null, null, null, null)), false, null)
            .find("plain").orElseThrow().accountDeletion()).isFalse();
    }

    private static SignInEntries.Config accountDeletion(List<String> accepted) {
        return new SignInEntries.Config(accepted, null, null, null, null, null, null, null, true);
    }

    private static SignInEntries.Config accountDeletion(List<String> accepted, Boolean on, Duration coolingOff) {
        return new SignInEntries.Config(accepted, null, null, null, null, null, null, null, on, null, null,
            coolingOff);
    }

    @Test
    void eachEntryMaySetItsOwnWaitingPeriodBeforeADeletionAndFallsBackToTheGlobalOne() {
        MockEnvironment environment = new MockEnvironment()
            .withProperty("jabiz.security.account-deletion.cooling-off", "P10D")
            .withProperty("jabiz.security.entries.admin.accepted-roles", "ADMIN")
            .withProperty("jabiz.security.entries.sponsor.accepted-roles", "SPONSOR")
            .withProperty("jabiz.security.entries.sponsor.account-deletion", "true")
            .withProperty("jabiz.security.entries.sponsor.account-deletion-cooling-off", "30d")
            .withProperty("jabiz.security.entries.taker.accepted-roles", "TAKER")
            .withProperty("jabiz.security.entries.taker.account-deletion", "true");
        SignInEntries entries = new SignInEntries(environment, null);

        assertThat(entries.check()).filteredOn(CheckProblem::isError).isEmpty();
        assertThat(entries.accountDeletionCoolingOff("sponsor")).isEqualTo(Duration.ofDays(30));
        assertThat(entries.accountDeletionCoolingOff("taker")).isEqualTo(Duration.ofDays(10));
        // Where users cannot ask (the administration, an entry that went away): the global value.
        assertThat(entries.accountDeletionCoolingOff(null)).isEqualTo(Duration.ofDays(10));
        assertThat(entries.accountDeletionCoolingOff("gone")).isEqualTo(Duration.ofDays(10));
        assertThat(entries.accountDeletionCoolingOff()).isEqualTo(Duration.ofDays(10));
        // Unconfigured, the global value is 14 days.
        assertThat(new SignInEntries(new MockEnvironment(), null).accountDeletionCoolingOff("x"))
            .isEqualTo(Duration.ofDays(14));
    }

    @Test
    void anAdministratorsRequestWaitsTheLongestPeriodOfTheEntriesTheUserMayAskAt() {
        SignInEntries entries = new SignInEntries(Map.of(
            "sponsor", accountDeletion(List.of("SPONSOR"), true, Duration.ofDays(30)),
            "taker", accountDeletion(List.of("TAKER"), true, Duration.ofDays(7)),
            "staff", accountDeletion(List.of("STAFF"), null, null)), false, null,
            SignInEntries.Session.DEFAULT, Duration.ofDays(14));

        assertThat(entries.accountDeletionCoolingOffFor(Set.of("SPONSOR", "TAKER"))).isEqualTo(Duration.ofDays(30));
        // Never shorter than the global value: a shorter entry does not shorten it.
        assertThat(entries.accountDeletionCoolingOffFor(Set.of("TAKER"))).isEqualTo(Duration.ofDays(14));
        assertThat(entries.accountDeletionCoolingOffFor(Set.of("STAFF"))).isEqualTo(Duration.ofDays(14));
        assertThat(entries.accountDeletionCoolingOffFor(Set.of())).isEqualTo(Duration.ofDays(14));
    }

    @Test
    void aWaitingPeriodMustBePositiveAtMostAYearAndOnlyWhereUsersMayAsk() {
        SignInEntries entries = new SignInEntries(Map.of(
            "zero", accountDeletion(List.of("A"), true, Duration.ZERO),
            "long", accountDeletion(List.of("A"), true, Duration.ofDays(366)),
            "off", accountDeletion(List.of("A"), null, Duration.ofDays(30)),
            "year", accountDeletion(List.of("A"), true, Duration.ofDays(365))), false, null,
            SignInEntries.Session.DEFAULT, Duration.ofDays(-1));

        assertThat(entries.check()).filteredOn(CheckProblem::isError).extracting(p -> p.location() + ": "
            + p.message()).containsExactlyInAnyOrder(
                "jabiz.security.entries.zero: account-deletion-cooling-off must be positive and at most 365 days, not"
                    + " PT0S",
                "jabiz.security.entries.long: account-deletion-cooling-off must be positive and at most 365 days, not"
                    + " PT8784H",
                "jabiz.security.account-deletion.cooling-off: must be positive and at most 365 days, not PT-24H");
        // Entries with errors are not offered.
        assertThat(entries.find("zero")).isEmpty();
        assertThat(entries.find("year")).isPresent();
    }

    @Test
    void aPeriodWhereUsersMayNotAskIsAWarningAndWaitsUnused() {
        SignInEntries entries = new SignInEntries(Map.of(
            "off", accountDeletion(List.of("A"), null, Duration.ofDays(30)),
            "off-too-long", accountDeletion(List.of("A"), false, Duration.ofDays(400))), false, null,
            SignInEntries.Session.DEFAULT, Duration.ofDays(14));

        // An application sets its period once and turns the deletion on per deployment (decision D88).
        assertThat(entries.check()).filteredOn(p -> !p.isError()).extracting(p -> p.location() + ": " + p.message())
            .contains("jabiz.security.entries.off: account-deletion-cooling-off is set, but account-deletion is not "
                + "on: the period applies once it is");
        assertThat(entries.find("off")).isPresent();
        assertThat(entries.accountDeletionCoolingOff("off")).isEqualTo(Duration.ofDays(14));
        assertThat(entries.accountDeletionCoolingOffFor(Set.of("A"))).isEqualTo(Duration.ofDays(14));
        // The bounds stay errors even where it is off.
        assertThat(entries.check()).filteredOn(CheckProblem::isError).extracting(p -> p.location() + ": "
            + p.message()).containsExactly("jabiz.security.entries.off-too-long: account-deletion-cooling-off must be "
                + "positive and at most 365 days, not PT9600H");
        assertThat(entries.find("off-too-long")).isEmpty();
    }

    private static SignInEntries.Config linkTtl(List<String> accepted, Boolean emailLink, Duration ttl) {
        return new SignInEntries.Config(accepted, null, null, null, null, null, emailLink, null, null, null, null,
            null, ttl);
    }

    @Test
    void eachEntryMaySetHowLongItsMailedSignInLinkHoldsAndFallsBackToTheGlobalOne() {
        MockEnvironment environment = new MockEnvironment()
            .withProperty("jabiz.security.email-link.ttl", "PT20M")
            .withProperty("jabiz.security.entries.admin.accepted-roles", "ADMIN")
            .withProperty("jabiz.security.entries.sponsor.accepted-roles", "SPONSOR")
            .withProperty("jabiz.security.entries.sponsor.email-link", "true")
            .withProperty("jabiz.security.entries.sponsor.email-link-ttl", "30m")
            .withProperty("jabiz.security.entries.taker.accepted-roles", "TAKER")
            .withProperty("jabiz.security.entries.taker.email-link", "true");
        SignInEntries entries = new SignInEntries(environment, null);

        assertThat(entries.check()).filteredOn(CheckProblem::isError).isEmpty();
        assertThat(entries.emailLinkTtl("sponsor")).isEqualTo(Duration.ofMinutes(30));
        assertThat(entries.emailLinkTtl("taker")).isEqualTo(Duration.ofMinutes(20));
        // Where nobody signs in by link (the administration, an entry that went away): the global value.
        assertThat(entries.emailLinkTtl(null)).isEqualTo(Duration.ofMinutes(20));
        assertThat(entries.emailLinkTtl("gone")).isEqualTo(Duration.ofMinutes(20));
        assertThat(entries.emailLinkTtl()).isEqualTo(Duration.ofMinutes(20));
        // Unconfigured, the global value is 15 minutes.
        assertThat(new SignInEntries(new MockEnvironment(), null).emailLinkTtl("x")).isEqualTo(Duration.ofMinutes(15));
    }

    @Test
    void anEntrysLinkLifetimeMustBePositiveAtMostADayAndWarnsWhereNoLinkIsMailed() {
        SignInEntries entries = new SignInEntries(Map.of(
            "zero", linkTtl(List.of("A"), true, Duration.ZERO),
            "long", linkTtl(List.of("A"), true, Duration.ofHours(25)),
            "day", linkTtl(List.of("A"), true, Duration.ofDays(1)),
            "off", linkTtl(List.of("A"), null, Duration.ofMinutes(30))), false, null);

        assertThat(entries.check()).filteredOn(CheckProblem::isError).extracting(p -> p.location() + ": "
            + p.message()).containsExactlyInAnyOrder(
                "jabiz.security.entries.zero: email-link-ttl must be positive and at most 24 hours, not PT0S",
                "jabiz.security.entries.long: email-link-ttl must be positive and at most 24 hours, not PT25H");
        assertThat(entries.check()).filteredOn(p -> !p.isError()).extracting(p -> p.location() + ": " + p.message())
            .contains("jabiz.security.entries.off: email-link-ttl is set, but email-link is not on: the lifetime "
                + "applies once it is");
        // Entries with errors are not offered; one that mails no link has the global value.
        assertThat(entries.find("zero")).isEmpty();
        assertThat(entries.emailLinkTtl("day")).isEqualTo(Duration.ofDays(1));
        assertThat(entries.emailLinkTtl("off")).isEqualTo(Duration.ofMinutes(15));
    }

    @Test
    void oneContinueNeedsSignInByLinkAndWarnsWithoutRegistration() {
        SignInEntries entries = new SignInEntries(Map.of(
            "app", new SignInEntries.Config(List.of("A"), true, List.of("A"), null, "/app/", null, true, null, null,
                null, true),
            "bare", new SignInEntries.Config(List.of("A"), null, null, null, null, null, null, null, null, null, true),
            "closed", new SignInEntries.Config(List.of("A"), null, null, null, null, null, true, null, null, null,
                true),
            "admin", config(List.of("ADMIN"), null, null, null, null)), true, () -> List.of("A", "ADMIN"));

        assertThat(entries.find("app").orElseThrow().unifiedSignIn()).isTrue();
        assertThat(entries.find("bare")).isEmpty();
        assertThat(entries.check()).filteredOn(CheckProblem::isError).extracting(CheckProblem::location,
            CheckProblem::message).containsExactly(org.assertj.core.groups.Tuple.tuple("jabiz.security.entries.bare",
                "unified-sign-in needs email-link: its \"continue\" mails a link"));
        assertThat(entries.check()).filteredOn(problem -> !problem.isError()).extracting(CheckProblem::location,
            CheckProblem::message).contains(org.assertj.core.groups.Tuple.tuple("jabiz.security.entries.closed",
                "unified-sign-in is on, but self-registration is not: an address nobody has gets nothing"));
        // Off unless said.
        assertThat(new SignInEntries(Map.of("plain", emailLink(List.of("A"))), false, null).find("plain")
            .orElseThrow().unifiedSignIn()).isFalse();
    }

    /** The password on signing up by link (decision D101): only with one "continue", off unless said. */
    @Test
    void signUpPasswordNeedsOneContinue() {
        SignInEntries entries = new SignInEntries(Map.of(
            "app", new SignInEntries.Config(List.of("A"), true, List.of("A"), null, "/app/", null, true, null, null,
                null, true, null, null, true),
            "plain", new SignInEntries.Config(List.of("A"), true, List.of("A"), null, "/plain/", null, true, null,
                null, null, true),
            "link", new SignInEntries.Config(List.of("A"), true, List.of("A"), null, "/link/", null, true, null, null,
                null, null, null, null, true),
            "admin", config(List.of("ADMIN"), null, null, null, null)), true, () -> List.of("A", "ADMIN"));

        assertThat(entries.signUpPassword("app")).isTrue();
        assertThat(entries.signUpPassword("plain")).isFalse();
        assertThat(entries.signUpPassword("link")).isFalse();
        assertThat(entries.signUpPassword("nobody")).isFalse();
        assertThat(entries.find("link")).isEmpty();
        assertThat(entries.check()).filteredOn(CheckProblem::isError).extracting(CheckProblem::location,
            CheckProblem::message).containsExactly(org.assertj.core.groups.Tuple.tuple("jabiz.security.entries.link",
                "sign-up-password needs unified-sign-in: only its links finish signing up in a step of their own"));
    }

    private static SignInEntries.Config emailLink(List<String> accepted) {
        return new SignInEntries.Config(accepted, null, null, null, null, null, true);
    }

    @Test
    void theIdleTimeoutOfEveryEntryIsCheckedAgainstTheAccessToken() {
        byte[] key = new byte[32];
        JwtService tokens = new JwtService(key, Duration.ofMinutes(15), Clock.fixed(Instant.EPOCH, ZoneOffset.UTC));
        MfaSettings settings = new MfaSettings("j", Duration.ofMinutes(5), Duration.ofMinutes(10), true,
            Duration.ofMinutes(15));
        SignInEntries entries = new SignInEntries(Map.of(
            "short", sessions(List.of("A"), null, Duration.ofMinutes(5), null),
            "brief", sessions(List.of("A"), null, Duration.ofMinutes(10), null),
            "never", sessions(List.of("A"), null, Duration.ZERO, null),
            "long", sessions(List.of("A"), null, Duration.ofHours(1), null)), false, null);

        assertThat(new SessionChecks(tokens, settings, entries).check()).extracting(CheckProblem::location)
            .containsExactlyInAnyOrder("jabiz.security.entries.short.session.idle-timeout",
                "jabiz.security.entries.brief.session.idle-timeout");
    }

    @Test
    void sessionsAreBoundFromTheEnvironment() {
        MockEnvironment environment = new MockEnvironment()
            .withProperty("jabiz.security.refresh-token-ttl", "PT2H")
            .withProperty("jabiz.security.entries.app.accepted-roles", "PLAYER")
            .withProperty("jabiz.security.entries.app.session.refresh-token-ttl", "30d")
            .withProperty("jabiz.security.entries.app.session.idle-timeout", "0")
            .withProperty("jabiz.security.entries.app.session.persistence", "device");
        SignInEntries entries = new SignInEntries(environment, null);

        assertThat(entries.session("app")).isEqualTo(new SignInEntries.Session(Duration.ofDays(30), Duration.ZERO,
            SignInEntries.Persistence.DEVICE));
        assertThat(entries.session("admin")).isEqualTo(new SignInEntries.Session(Duration.ofHours(2),
            Duration.ofMinutes(15), SignInEntries.Persistence.TAB));
    }

    @Test
    void roleCodesThatCannotBeReadAreAWarning() {
        SignInEntries entries = new SignInEntries(Map.of("portal", config(List.of("C"), null, null, null, null)),
            false, () -> {
                throw new IllegalStateException("no database");
            });
        assertThat(entries.check()).singleElement().satisfies(p -> {
            assertThat(p.isError()).isFalse();
            assertThat(p.message()).contains("could not be checked");
        });
    }

    @Test
    void anAppPathOutsideTheServedSpasIsAWarning() {
        SignInEntries entries = new SignInEntries(Map.of(
            "admin", config(List.of("ADMIN"), null, null, null, "/admin/"),
            "portal", config(List.of("CUSTOMER"), null, null, null, "/portal/"),
            "shop", config(List.of("SHOPPER"), null, null, null, "/"),
            "site", config(List.of("VISITOR"), null, null, null, "/site/")), false, null);
        // No SPA at /: the site's and the shop's links would lead nowhere; the administration's SPA is at /admin, but
        // the portal's app-path is not under the portal's SPA.
        entries.spas(new JabizWebProperties(List.of(
            new JabizWebProperties.Spa("/admin", null, null, "admin", null),
            new JabizWebProperties.Spa("/portal/app", null, null, "portal", JabizWebProperties.Pwa.ON),
            new JabizWebProperties.Spa("/site", null, null))));

        assertThat(entries.check()).allSatisfy(p -> assertThat(p.isError()).isFalse())
            .extracting(CheckProblem::location, CheckProblem::message).containsExactlyInAnyOrder(
                org.assertj.core.groups.Tuple.tuple("jabiz.security.entries.portal.app-path", "'/portal/' is not "
                    + "under the SPA of entry portal (/portal/app/): its mailed links would open another frontend"),
                org.assertj.core.groups.Tuple.tuple("jabiz.security.entries.shop.app-path", "'/' is under none of "
                    + "the SPAs served (jabiz.web.spa): its mailed links would lead nowhere"));

        // An SPA at / holds every path; the entry's own SPA is the longest prefix.
        SignInEntries fine = new SignInEntries(Map.of("portal", config(List.of("C"), null, null, null, "/portal/")),
            false, null);
        fine.spas(new JabizWebProperties(List.of(new JabizWebProperties.Spa("/", null, null, "admin", null),
            new JabizWebProperties.Spa("/portal", null, null, "portal", null))));
        assertThat(fine.check()).isEmpty();
        fine.spas(new JabizWebProperties(List.of(new JabizWebProperties.Spa("/", null, null, "portal", null),
            new JabizWebProperties.Spa("/portal", null, null, "admin", null))));
        assertThat(fine.check()).extracting(CheckProblem::location).containsExactly(
            "jabiz.security.entries.admin.app-path", "jabiz.security.entries.portal.app-path");
    }

    @Test
    void entriesAreBoundFromTheEnvironment() {
        MockEnvironment environment = new MockEnvironment()
            .withProperty("jabiz.security.entries.portal.accepted-roles", "CUSTOMER")
            .withProperty("jabiz.security.entries.portal.require-verified-email", "true")
            .withProperty("jabiz.security.entries.portal.app-path", "/portal/");
        SignInEntries entries = new SignInEntries(environment, null);

        SignInEntries.Entry portal = entries.find("portal").orElseThrow();
        assertThat(portal.acceptedRoles()).containsExactly("CUSTOMER");
        assertThat(portal.requireVerifiedEmail()).isTrue();
        assertThat(entries.find("admin")).isPresent();
    }

    @Test
    void externalTokensNeverSignInToTheAdministrationNorWhereAnAddressIsRequired() {
        SignInEntries entries = new SignInEntries(Map.of(
            "admin", externalToken(List.of("ADMIN"), null),
            "wild", externalToken(List.of("A", "*"), null),
            "verified", externalToken(List.of("A"), true),
            "shop", externalToken(List.of("A"), null)), false, null);

        assertThat(entries.check()).filteredOn(CheckProblem::isError).extracting(p -> p.location() + ": "
            + p.message()).containsExactlyInAnyOrder(
                "jabiz.security.entries.admin: external-token cannot be set for the administration entry or an entry "
                    + "accepting every role",
                "jabiz.security.entries.wild: external-token cannot be set for the administration entry or an entry "
                    + "accepting every role",
                "jabiz.security.entries.verified: external-token users have no e-mail address: "
                    + "require-verified-email cannot be on");
        assertThat(entries.find("shop").orElseThrow().externalToken()).isEqualTo("shop");
    }

    private static SignInEntries.Config externalToken(List<String> accepted, Boolean verified) {
        return new SignInEntries.Config(accepted, null, null, verified, null, null, null, "shop");
    }

    @Test
    void theExternalTokenProviderIsBoundFromTheEnvironment() {
        MockEnvironment environment = new MockEnvironment()
            .withProperty("jabiz.security.entries.shop.accepted-roles", "MERCHANT")
            .withProperty("jabiz.security.entries.shop.self-registration", "true")
            .withProperty("jabiz.security.entries.shop.registration-roles", "MERCHANT")
            .withProperty("jabiz.security.entries.shop.external-token", "shopify");
        SignInEntries entries = new SignInEntries(environment, null);

        SignInEntries.Entry shop = entries.find("shop").orElseThrow();
        assertThat(shop.externalToken()).isEqualTo("shopify");
        assertThat(shop.acceptedRoles()).containsExactly("MERCHANT");
        assertThat(shop.selfRegistration()).isTrue();
    }
}
