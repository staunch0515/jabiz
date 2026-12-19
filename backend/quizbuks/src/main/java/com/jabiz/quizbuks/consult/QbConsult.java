package com.jabiz.quizbuks.consult;

import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.TemporalRole;
import com.jabiz.quizbuks.identity.AccountLimits;

import java.util.List;

/**
 * The AI consultation's records (需求方 2026-12-18; boards B11, B12 of the business site's canvas, SAI of the Sponsor's
 * canvas): ordinary tables (a Sponsor's consultations are deleted with their account, every one after a year), written
 * only by the processes of the consultation and the AI job's outcomes:
 * <ul>
 *   <li>{@value #CONSULT}: one consultation, a business-site visitor's ({@value #VISITOR}: anonymous, a random visitor
 *       key and the secret of the round only, no address) or a Sponsor's ({@value #SPONSOR}); what the AI made of it
 *       (industry, worry, summary) for the administrators' page B12;</li>
 *   <li>{@value #MESSAGE}: its messages in order: the AI's (a question with its options, a "not available" note, the
 *       plan) and the person's answers, each answer with its job's state and, for a Sponsor, what it was charged.</li>
 * </ul>
 */
public final class QbConsult {

    public static final String CONSULT = "QbAiConsult";
    public static final String MESSAGE = "QbAiConsultMessage";

    /** Who consulted. */
    public static final String VISITOR = "VISITOR";
    public static final String SPONSOR = "SPONSOR";
    public static final List<String> CHANNELS = List.of(VISITOR, SPONSOR);

    /** A consultation's state: questions going on, or the plan given (a visitor's then ends). */
    public static final String OPEN = "OPEN";
    public static final String PLANNED = "PLANNED";
    public static final List<String> STATUSES = List.of(OPEN, PLANNED);

    /** A message's author. */
    public static final String AI = "AI";
    public static final String PERSON = "PERSON";
    public static final List<String> ROLES = List.of(AI, PERSON);

    /** An answer's job: being answered, answered, or not (failed or cancelled: not counted, not charged). */
    public static final String QUEUED = "QUEUED";
    public static final String ANSWERED = "ANSWERED";
    public static final String FAILED = "FAILED";
    public static final List<String> JOB_STATUSES = List.of(QUEUED, ANSWERED, FAILED);

    public static final String CHANNEL_DICTIONARY = "urn:jabiz:dict:quizbuks:consult-channel";
    public static final String STATUS_DICTIONARY = "urn:jabiz:dict:quizbuks:consult-status";
    public static final String ROLE_DICTIONARY = "urn:jabiz:dict:quizbuks:consult-role";
    public static final String JOB_STATUS_DICTIONARY = "urn:jabiz:dict:quizbuks:consult-job-status";

    public static final int ID_LENGTH = 36;
    /** The longest answer a person writes (an option's text or their own words). */
    public static final int ANSWER_LENGTH = 500;
    /** The longest AI message stored: its JSON document (question and options, or the plan). */
    public static final int BODY_LENGTH = 16_000;
    public static final int INDUSTRY_LENGTH = 100;
    public static final int PAIN_LENGTH = 200;
    public static final int SUMMARY_LENGTH = 1_000;

    /** The templates (queries/qb/sponsor, queries/qb/admin). */
    public static final String SPONSOR_CONSULTS = "qb.sponsor.ai-consults";
    public static final String SPONSOR_MESSAGES = "qb.sponsor.ai-consult-messages";
    public static final String ADMIN_WEEK = "qb.admin.ai-consult-week";
    public static final String ADMIN_RECENT = "qb.admin.ai-consults";

    public static String defaultDataset(String entity) {
        return "urn:jabiz:dataset:default:" + entity;
    }

    /** A Sponsor's own rows, read only (their templates). */
    public static String sponsorDataset(String entity) {
        return "urn:jabiz:dataset:sponsor:" + entity;
    }

    /**
     * A consultation: a request on it takes it before the Sponsor's AI locks (as a quiz's lock comes before them); an
     * outcome of its job holds the AI locks only and writes by version.
     */
    public static String lock(Object consultId) {
        return "qb.ai-consult:" + consultId;
    }

    /** The reference of a consultation's answer job: one answer at a time per consultation. */
    public static String reference(Object consultId) {
        return "consult:" + consultId;
    }

    /** The consultation of a job's reference; {@code ""} (no consultation has it) when it is not one. */
    public static String ofReference(String reference) {
        return reference != null && reference.startsWith("consult:") ? reference.substring("consult:".length()) : "";
    }

    public static final EntityDefinition CONSULT_ENTITY = EntityDefinition.define(CONSULT, eb -> {
        eb.physicalTable("qb_ai_consult");
        eb.primaryKey("consultId");
        eb.field("consultId", f -> f.physicalColumn("consult_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:ai-consult"));
        eb.field("channel", f -> f.physicalColumn("channel").immutable(true).required(true).processOnly()
            .asCode(CHANNEL_DICTIONARY, CHANNELS.toArray(String[]::new)));
        // A Sponsor's consultation: the Sponsor (the erasure deletes it with their account). None for a visitor's.
        eb.field("sponsorId", f -> f.physicalColumn("sponsor_id").immutable(true).processOnly()
            .asText(AccountLimits.USER_ID_LENGTH));
        // A visitor's: the random key the visitor's browser keeps (the rounds of one visitor, the "became a Sponsor"
        // mark), and the hash of the round's secret. Never an address or anything else of the visitor.
        eb.field("visitorKey", f -> f.physicalColumn("visitor_key").immutable(true).processOnly().asText(ID_LENGTH));
        eb.field("tokenHash", f -> f.physicalColumn("token_hash").immutable(true).sensitive()
            .asText(64));
        eb.field("language", f -> f.physicalColumn("language").required(true).processOnly().asText(5));
        // The person's answers the AI answered (a failed one is not counted).
        eb.field("answers", f -> f.physicalColumn("answers").required(true).processOnly().asNumeric(4, 0));
        eb.field("status", f -> f.physicalColumn("status").required(true).processOnly()
            .asCode(STATUS_DICTIONARY, STATUSES.toArray(String[]::new)));
        // What the AI made of the consultation (B12: "归纳由 AI 从对话中归纳").
        eb.field("industry", f -> f.physicalColumn("industry").processOnly().asText(INDUSTRY_LENGTH));
        eb.field("pain", f -> f.physicalColumn("pain").processOnly().asText(PAIN_LENGTH));
        eb.field("summary", f -> f.physicalColumn("summary").processOnly().asText(SUMMARY_LENGTH));
        // A visitor's only: whether the visitor became a Sponsor afterwards; never which one.
        eb.field("becameSponsor", f -> f.physicalColumn("became_sponsor").required(true).processOnly().asBool());
        eb.field("createdAt", f -> f.physicalColumn("created_at").immutable(true).required(true).processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("lastActivityAt", f -> f.physicalColumn("last_activity_at").required(true).processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.listView("default", lv -> lv
            .columns("channel", "language", "answers", "status", "industry", "becameSponsor", "createdAt")
            .filters("channel", "sponsorId", "status", "createdAt")
            .sorts("createdAt", "lastActivityAt")
            .defaultSort("createdAt", false));
    });

    public static final EntityDefinition MESSAGE_ENTITY = EntityDefinition.define(MESSAGE, eb -> {
        eb.physicalTable("qb_ai_consult_message");
        eb.primaryKey("messageId");
        eb.field("messageId", f -> f.physicalColumn("message_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:ai-consult-message"));
        eb.field("consultId", f -> f.physicalColumn("consult_id").immutable(true).required(true).processOnly()
            .asText(ID_LENGTH));
        // The consultation's Sponsor again, for the erasure; none for a visitor's.
        eb.field("sponsorId", f -> f.physicalColumn("sponsor_id").immutable(true).processOnly()
            .asText(AccountLimits.USER_ID_LENGTH));
        eb.field("seq", f -> f.physicalColumn("seq").immutable(true).required(true).processOnly().asNumeric(4, 0));
        eb.field("role", f -> f.physicalColumn("role").immutable(true).required(true).processOnly()
            .asCode(ROLE_DICTIONARY, ROLES.toArray(String[]::new)));
        // A person's answer as written; an AI message as its JSON document (ConsultMessages).
        eb.field("body", f -> f.physicalColumn("body").immutable(true).required(true).processOnly()
            .asText(BODY_LENGTH, true));
        // A person's answer: its job (the platform's id), its state, and for a Sponsor the AI job charged for it.
        eb.field("jobId", f -> f.physicalColumn("job_id").processOnly().asText(ID_LENGTH));
        eb.field("aiJobId", f -> f.physicalColumn("ai_job_id").processOnly().asText(ID_LENGTH));
        eb.field("jobStatus", f -> f.physicalColumn("job_status").processOnly()
            .asCode(JOB_STATUS_DICTIONARY, JOB_STATUSES.toArray(String[]::new)));
        eb.field("createdAt", f -> f.physicalColumn("created_at").immutable(true).required(true).processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.unique("uk_qb_ai_consult_message_seq", "consultId", "seq");
        eb.listView("default", lv -> lv
            .columns("consultId", "seq", "role", "jobStatus", "createdAt")
            .filters("consultId", "sponsorId", "role", "jobStatus", "jobId")
            .sorts("seq", "createdAt")
            .defaultSort("seq", true));
    });

    private QbConsult() {}
}
