package com.jabiz.runtime.mail;

import jakarta.mail.MessagingException;
import org.eclipse.angus.mail.smtp.SMTPAddressFailedException;
import org.springframework.mail.MailSendException;

import java.util.Collections;
import java.util.Deque;
import java.util.IdentityHashMap;
import java.util.LinkedList;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Whether a failed send is the server refusing the recipient (docs/design/18-numbering-approvals-tasks.md section
 * 5.6, delivery step 5; decision D87): a permanent (5xx) answer to {@code RCPT TO}, which Angus Mail reports as an
 * {@link SMTPAddressFailedException}, alone or chained to the {@code SendFailedException} it throws, and Spring wraps
 * in a {@link MailSendException}. Anything else - a temporary (4xx) answer, the connection, the sign-in, the message
 * refused after {@code DATA} - is not a refusal: the attempt fails and the outbox retries it.
 */
public final class MailRefusals {

    /** Coarse reasons of a refusal, from the enhanced status code (RFC 3463) or, without one, the reply code. */
    public enum Reason { MAILBOX_UNKNOWN, DOMAIN_UNKNOWN, MAILBOX_UNAVAILABLE, POLICY, OTHER }

    /**
     * A refusal.
     *
     * @param smtpCode the server's reply code (5xx)
     * @param status   the enhanced status code ({@code 5.1.1}), or null when the server gave none
     * @param detail   what is recorded with the attempt: the codes and the server's text, without any address
     */
    public record Refusal(Reason reason, int smtpCode, String status, String detail) {}

    static final int MAX_DETAIL = 2000;

    private static final Pattern STATUS = Pattern.compile("\\b([245])\\.(\\d{1,3})\\.(\\d{1,3})\\b");
    /** Anything that looks like an address, bracketed or not: the server often repeats the recipient. */
    private static final Pattern ADDRESS = Pattern.compile("<[^<>\\s]*@[^<>\\s]*>|[^\\s<>()\"',;:]+@[^\\s<>()\"',;:]+");

    private MailRefusals() {}

    /** The refusal a send failed with, if it is one. */
    public static Optional<Refusal> of(Throwable error) {
        // A LinkedList: causes and next exceptions are often null, which ArrayDeque refuses.
        Deque<Throwable> pending = new LinkedList<>();
        Set<Throwable> seen = Collections.newSetFromMap(new IdentityHashMap<>());
        pending.add(error);
        while (!pending.isEmpty()) {
            Throwable next = pending.poll();
            if (next == null || !seen.add(next)) {
                continue;
            }
            if (next instanceof SMTPAddressFailedException failed && failed.getReturnCode() >= 500
                && failed.getReturnCode() < 600 && rcpt(failed.getCommand())) {
                return Optional.of(refusal(failed.getReturnCode(), failed.getMessage()));
            }
            if (next instanceof MailSendException send) {
                pending.addAll(send.getFailedMessages().values());
                Collections.addAll(pending, send.getMessageExceptions());
            }
            if (next instanceof MessagingException messaging) {
                pending.add(messaging.getNextException());
            }
            pending.add(next.getCause());
            Collections.addAll(pending, next.getSuppressed());
        }
        return Optional.empty();
    }

    private static boolean rcpt(String command) {
        return command != null && command.regionMatches(true, 0, "RCPT", 0, 4);
    }

    static Refusal refusal(int code, String text) {
        String said = text == null ? "" : ADDRESS.matcher(text).replaceAll("***").strip();
        Matcher matcher = STATUS.matcher(said);
        String status = matcher.find() && "5".equals(matcher.group(1)) ? matcher.group() : null;
        String detail = code + (status == null ? "" : " " + status) + (said.isEmpty() ? "" : ": " + said);
        if (detail.length() > MAX_DETAIL) {
            detail = detail.substring(0, MAX_DETAIL);
        }
        return new Refusal(reason(code, status), code, status, detail);
    }

    static Reason reason(int code, String status) {
        if (status == null) {
            return code == 550 || code == 551 || code == 553 ? Reason.MAILBOX_UNKNOWN : Reason.OTHER;
        }
        String[] parts = status.split("\\.");
        int subject = Integer.parseInt(parts[1]);
        int detail = Integer.parseInt(parts[2]);
        if (subject == 1 && (detail == 0 || detail == 1 || detail == 10)) {
            return Reason.MAILBOX_UNKNOWN;
        }
        if ((subject == 1 && detail == 2) || (subject == 4 && detail == 4)) {
            return Reason.DOMAIN_UNKNOWN;
        }
        if (subject == 2) {
            return Reason.MAILBOX_UNAVAILABLE;
        }
        if (subject == 7) {
            return Reason.POLICY;
        }
        return Reason.OTHER;
    }
}
