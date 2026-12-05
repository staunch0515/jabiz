package com.jabiz.runtime.mail;

import jakarta.mail.Address;
import jakarta.mail.MessagingException;
import jakarta.mail.SendFailedException;
import jakarta.mail.internet.InternetAddress;
import org.eclipse.angus.mail.smtp.SMTPAddressFailedException;
import org.eclipse.angus.mail.smtp.SMTPSendFailedException;
import org.junit.jupiter.api.Test;
import org.springframework.mail.MailSendException;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** What counts as the server refusing the recipient at send time (decision D87). */
class MailRefusalsTest {

    private static final String TO = "nobody@example.com";

    private static SMTPAddressFailedException rcpt(int code, String said) throws Exception {
        return new SMTPAddressFailedException(new InternetAddress(TO), "RCPT TO:<" + TO + ">", code, said);
    }

    /** As Spring's JavaMailSenderImpl reports it: the failed message's SendFailedException chained to the RCPT. */
    private static MailSendException spring(Exception rcpt) throws Exception {
        Address address = new InternetAddress(TO);
        SendFailedException invalid = new SendFailedException("Invalid Addresses", rcpt, new Address[0],
            new Address[0], new Address[] {address});
        return new MailSendException(Map.of("message", invalid));
    }

    @Test
    void aPermanentAnswerToRcptIsARefusalWithoutTheAddress() throws Exception {
        assertThat(MailRefusals.of(spring(rcpt(550, "550 5.1.1 <" + TO + ">: Recipient address rejected: "
            + "User unknown")))).hasValueSatisfying(refusal -> {
                assertThat(refusal.reason()).isEqualTo(MailRefusals.Reason.MAILBOX_UNKNOWN);
                assertThat(refusal.smtpCode()).isEqualTo(550);
                assertThat(refusal.status()).isEqualTo("5.1.1");
                assertThat(refusal.detail()).isEqualTo("550 5.1.1: 550 5.1.1 ***: Recipient address rejected: "
                    + "User unknown").doesNotContain(TO);
            });
        // Not wrapped, or wrapped in a cause.
        assertThat(MailRefusals.of(rcpt(553, "553 sorry " + TO + " is not here"))).hasValueSatisfying(refusal -> {
            assertThat(refusal.reason()).isEqualTo(MailRefusals.Reason.MAILBOX_UNKNOWN);
            assertThat(refusal.status()).isNull();
            assertThat(refusal.detail()).doesNotContain(TO);
        });
        assertThat(MailRefusals.of(new IllegalStateException("wrapped", spring(rcpt(550, "550 5.7.1 no")))))
            .hasValueSatisfying(refusal -> assertThat(refusal.reason()).isEqualTo(MailRefusals.Reason.POLICY));
    }

    @Test
    void temporaryAnswersAndOtherFailuresAreNoRefusal() throws Exception {
        assertThat(MailRefusals.of(spring(rcpt(450, "450 4.2.1 busy")))).isEmpty();
        assertThat(MailRefusals.of(new MessagingException("Could not connect to SMTP host"))).isEmpty();
        assertThat(MailRefusals.of(new IllegalStateException("mail server busy"))).isEmpty();
        // The message refused after DATA, or the sender refused: not the recipient.
        assertThat(MailRefusals.of(new SMTPSendFailedException("DATA", 554, "554 5.7.1 spam", null, null, null,
            null))).isEmpty();
        assertThat(MailRefusals.of(new SMTPAddressFailedException(new InternetAddress(TO), "MAIL FROM:<x>", 550,
            "550 5.1.0 sender rejected"))).isEmpty();
    }

    @Test
    void theReasonComesFromTheEnhancedStatusElseTheReplyCode() {
        assertThat(MailRefusals.reason(550, "5.1.1")).isEqualTo(MailRefusals.Reason.MAILBOX_UNKNOWN);
        assertThat(MailRefusals.reason(550, "5.1.10")).isEqualTo(MailRefusals.Reason.MAILBOX_UNKNOWN);
        assertThat(MailRefusals.reason(550, "5.1.2")).isEqualTo(MailRefusals.Reason.DOMAIN_UNKNOWN);
        assertThat(MailRefusals.reason(554, "5.4.4")).isEqualTo(MailRefusals.Reason.DOMAIN_UNKNOWN);
        assertThat(MailRefusals.reason(552, "5.2.2")).isEqualTo(MailRefusals.Reason.MAILBOX_UNAVAILABLE);
        assertThat(MailRefusals.reason(550, "5.7.1")).isEqualTo(MailRefusals.Reason.POLICY);
        assertThat(MailRefusals.reason(554, "5.3.0")).isEqualTo(MailRefusals.Reason.OTHER);
        assertThat(MailRefusals.reason(551, null)).isEqualTo(MailRefusals.Reason.MAILBOX_UNKNOWN);
        assertThat(MailRefusals.reason(554, null)).isEqualTo(MailRefusals.Reason.OTHER);
    }

    @Test
    void theDetailIsCut() {
        assertThat(MailRefusals.refusal(550, "x".repeat(5000)).detail()).hasSize(MailRefusals.MAX_DETAIL);
        assertThat(MailRefusals.refusal(550, null).detail()).isEqualTo("550");
    }
}
