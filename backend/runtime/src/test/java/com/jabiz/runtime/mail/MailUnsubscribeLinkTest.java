package com.jabiz.runtime.mail;

import org.junit.jupiter.api.Test;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The parts of the unsubscribe link's undo (decision D92) that need no database. */
class MailUnsubscribeLinkTest {

    @Test
    void anAddressShowsItsFirstCharacterAndDomainOnly() {
        assertThat(MailUnsubscribeController.maskAddress("yuki.tanaka@example.com")).isEqualTo("y***@example.com");
        assertThat(MailUnsubscribeController.maskAddress("a@b.jp")).isEqualTo("a***@b.jp");
        // A character outside the basic plane is kept whole.
        assertThat(MailUnsubscribeController.maskAddress("𠮷x@example.com")).isEqualTo("𠮷***@example.com");
        assertThat(MailUnsubscribeController.maskAddress("no-at-sign")).isEqualTo("***");
        assertThat(MailUnsubscribeController.maskAddress("@example.com")).isEqualTo("***");
        assertThat(MailUnsubscribeController.maskAddress(null)).isNull();
    }

    @Test
    void aLinkIsKeptByTheHashOfItsToken() {
        assertThat(MailUnsubscribeController.hash("abc"))
            .isEqualTo("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }

    @Test
    void theUndoWindowIsPositiveAndAtMostSevenDays() {
        assertThat(MailProcesses.undoWindow(Duration.ofDays(7))).isEqualTo(Duration.ofDays(7));
        assertThat(MailProcesses.undoWindow(Duration.ofHours(1))).isEqualTo(Duration.ofHours(1));
        for (Duration bad : new Duration[] {Duration.ZERO, Duration.ofSeconds(-1), Duration.ofDays(7).plusSeconds(1)}) {
            assertThatThrownBy(() -> MailProcesses.undoWindow(bad)).isInstanceOf(IllegalStateException.class);
        }
    }

    @Test
    void theLinkIsMaskedInTheInputsText() {
        assertThat(new MailProcesses.PreferenceInput("u", "t", true, "secret-hash").toString())
            .doesNotContain("secret-hash");
        assertThat(new MailProcesses.OptOutInput("a@b.jp", "t", "secret-hash", true).toString())
            .doesNotContain("secret-hash");
    }
}
