package com.jabiz.quizbuks.mailserver;

import java.util.List;

/** The rule codes of a sponsor's mail server (Q29); their texts are the messages of the same name. */
public final class MailServerCodes {

    /**
     * A setting the platform refuses that has no code of its own below (the detail is the platform's English text,
     * never shown when a field's own code applies).
     */
    public static final String INVALID = "QB_MAIL_SERVER_INVALID";
    /** B-5 S35-1: the host is missing, not a public name, or this machine or a private network's. */
    public static final String HOST = "QB_MAIL_SERVER_HOST";
    /** The port is not one the platform sends on ({@code MailSenderSettings.PORTS}, listed in the message). */
    public static final String PORT = "QB_MAIL_SERVER_PORT";
    /** The encryption is neither SMTPS nor STARTTLS. */
    public static final String TLS = "QB_MAIL_SERVER_TLS";
    /** No user name. */
    public static final String USERNAME = "QB_MAIL_SERVER_USERNAME";
    /** The sender's address is not an e-mail address. */
    public static final String FROM_ADDRESS = "QB_MAIL_SERVER_FROM_ADDRESS";
    /** The sender's name is longer than {@code MailSenderSettings.MAX_NAME} ({max}). */
    public static final String FROM_NAME = "QB_MAIL_SERVER_FROM_NAME";
    /** The first save needs the password. */
    public static final String PASSWORD = "QB_MAIL_SERVER_PASSWORD";
    /** The sponsor's account has no address the test mail could go to. */
    public static final String NO_ADDRESS = "QB_MAIL_SERVER_NO_ADDRESS";

    public static final List<String> ALL = List.of(INVALID, HOST, PORT, TLS, USERNAME, FROM_ADDRESS, FROM_NAME, PASSWORD,
        NO_ADDRESS);

    /**
     * The code for a field the platform refused (by {@code QbMailServers.fieldOf}): each its own sentence in the
     * page's language, instead of the platform's English (B-5 S35-1). A problem of no known field keeps {@link #INVALID}.
     */
    public static String ofField(String field) {
        if (field == null) {
            return INVALID;
        }
        return switch (field) {
            case "host" -> HOST;
            case "port" -> PORT;
            case "tls" -> TLS;
            case "username" -> USERNAME;
            case "password" -> PASSWORD;
            case "fromAddress" -> FROM_ADDRESS;
            case "fromName" -> FROM_NAME;
            default -> INVALID;
        };
    }

    private MailServerCodes() {}
}
