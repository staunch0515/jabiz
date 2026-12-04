package com.jabiz.quizbuks.report;

/** The refusal codes of reports (Q49a), each with a message in the three languages; the processes refuse with 422. */
public final class ReportCodes {

    /** A reason that is none of {@link QbReports#REASONS}. */
    public static final String REASON = "QB_REPORT_REASON";
    /** The caller's report of the publication is still open: one at a time. */
    public static final String ALREADY_REPORTED = "QB_REPORT_ALREADY_REPORTED";
    /** Q121b: the caller's report of the Sponsor (from any of their publications) is still open. */
    public static final String SPONSOR_ALREADY_REPORTED = "QB_REPORT_SPONSOR_ALREADY_REPORTED";
    /** Q121b: a subject that is neither the publication nor its Sponsor, or a Sponsor with a conversation. */
    public static final String SUBJECT = "QB_REPORT_SUBJECT";
    /** The caller made {@value QbReports#DAILY_LIMIT} reports in a day. */
    public static final String DAILY_LIMIT = "QB_REPORT_DAILY_LIMIT";
    /** An outcome that is neither dismissed nor acted on. */
    public static final String OUTCOME = "QB_REPORT_OUTCOME";

    private ReportCodes() {}
}
