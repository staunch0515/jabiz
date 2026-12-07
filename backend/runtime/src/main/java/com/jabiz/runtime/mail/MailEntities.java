package com.jabiz.runtime.mail;

import com.jabiz.dataset.DatasetDefinition;
import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.TemporalRole;
import com.jabiz.mail.MailCategory;
import com.jabiz.runtime.security.SecurityEntities;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.Arrays;

/**
 * Template mail as platform entities (docs/design/18-numbering-approvals-tasks.md section 5.6): a {@code MailMessage}
 * (append-only) is one mail a process decided to send, written by {@code SendMail} through the change set (audited
 * like other entity writes); a {@code MailAttempt} (append-only) is one try to send it, a delivery log the platform
 * inserts itself and that is not entity data (no audit record): its dataset is read-only. The latest attempt of a
 * message is its state.
 */
@Configuration
public class MailEntities {

    public static final String MESSAGE = "MailMessage";
    public static final String ATTEMPT = "MailAttempt";
    public static final String MESSAGE_DATASET = "urn:jabiz:dataset:platform:MailMessage";
    public static final String ADDRESS_OPT_OUT = "MailAddressOptOut";
    public static final String ADDRESS_OPT_OUT_DATASET = "urn:jabiz:dataset:platform:MailAddressOptOut";
    public static final String ATTEMPT_DATASET = "urn:jabiz:dataset:platform:MailAttempt";
    public static final String UNSUBSCRIBE_LINK = "MailUnsubscribeLink";
    public static final String UNSUBSCRIBE_LINK_DATASET = "urn:jabiz:dataset:platform:MailUnsubscribeLink";

    static final String CATEGORIES = "urn:jabiz:dict:mail:category";
    static final String OUTCOMES = "urn:jabiz:dict:mail:outcome";

    /** Outcome of an attempt. */
    public static final String SENT = "SENT";
    public static final String FAILED = "FAILED";
    public static final String SKIPPED = "SKIPPED";
    /** The server refused the recipient when the mail was sent (decision D87): final, never retried. */
    public static final String REFUSED = "REFUSED";

    static final int MAX_ROWS = 1000;

    public static final EntityDefinition MESSAGE_ENTITY = EntityDefinition.define(MESSAGE, eb -> {
        eb.physicalTable("sys_mail_message");
        eb.primaryKey("messageId");
        eb.field("messageId", f -> f.physicalColumn("message_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:platform:mail-message"));
        eb.field("template", f -> f.physicalColumn("template").immutable(true).required(true).asText(100));
        eb.field("category", f -> f.physicalColumn("category").immutable(true).required(true)
            .asCode(CATEGORIES, Arrays.stream(MailCategory.values()).map(Enum::name).toArray(String[]::new)));
        eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).asReference(SecurityEntities.USER));
        eb.field("address", f -> f.physicalColumn("address").immutable(true).required(true).asText(320));
        eb.field("locale", f -> f.physicalColumn("locale").immutable(true).required(true).asText(10));
        // JSON of the parameters, sensitive ones masked; like the title parameters of tasks.
        eb.field("params", f -> f.physicalColumn("params").immutable(true).required(true).asText(null, true));
        eb.field("createdTime", f -> f.physicalColumn("created_time").immutable(true).required(true)
            .asTemporal(TemporalRole.SYSTEM_RECORDED));
        eb.field("processSeqId", f -> f.physicalColumn("process_seq_id").immutable(true).required(true)
            .asNumeric(19, 0));
        // The sender the mail leaves through (decision D56): a key of the application's MailSenderSource; none for
        // the platform's server.
        eb.field("senderKey", f -> f.physicalColumn("sender_key").immutable(true).asText(100));
        // The sending process's own key (decision D87), handed back with jabiz.mail.refused.
        eb.field("sourceKey", f -> f.physicalColumn("source_key").immutable(true).asText(100));
        // The browser and operating system that asked for a sign-in link (D87): codes of UserAgentLabels, personal.
        eb.field("requestedBrowser", f -> f.physicalColumn("requested_browser").immutable(true).asText(20));
        eb.field("requestedOs", f -> f.physicalColumn("requested_os").immutable(true).asText(20));
        // A test mail of the texts (decision D72) is rendered when queued, with sample values: sent as it is.
        eb.field("renderedSubject", f -> f.physicalColumn("rendered_subject").immutable(true).asText(null, false));
        eb.field("renderedText", f -> f.physicalColumn("rendered_text").immutable(true).asText(null, true));
        eb.field("renderedHtml", f -> f.physicalColumn("rendered_html").immutable(true).asText(null, true));
        eb.field("version", f -> f.physicalColumn("version").immutable(true).asVersion());
        eb.listView("default", lv -> lv
            .columns("template", "category", "address", "locale", "senderKey", "createdTime")
            .filters("template", "category", "userId", "address", "senderKey", "createdTime")
            .sorts("createdTime")
            .defaultSort("createdTime", false));
    });

    public static final EntityDefinition ATTEMPT_ENTITY = EntityDefinition.define(ATTEMPT, eb -> {
        eb.physicalTable("sys_mail_attempt");
        eb.primaryKey("attemptId");
        eb.field("attemptId", f -> f.physicalColumn("attempt_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:platform:mail-attempt"));
        eb.field("messageId", f -> f.physicalColumn("message_id").immutable(true).required(true)
            .asReference(MESSAGE));
        eb.field("attemptNo", f -> f.physicalColumn("attempt_no").immutable(true).required(true).asNumeric(9, 0));
        eb.field("outcome", f -> f.physicalColumn("outcome").immutable(true).required(true)
            .asCode(OUTCOMES, SENT, FAILED, SKIPPED, REFUSED));
        eb.field("detail", f -> f.physicalColumn("detail").immutable(true).asText(2000, true));
        eb.field("attemptedTime", f -> f.physicalColumn("attempted_time").immutable(true).required(true)
            .asTemporal(TemporalRole.SYSTEM_RECORDED));
        // The version of the MailText the mail was rendered with; none for the default (decision D72 item 4).
        eb.field("textVersionNo", f -> f.physicalColumn("text_version_no").immutable(true).asNumeric(9, 0));
        // The version of the MailLayout it was put on; none for the default (decision D72 item 4).
        eb.field("layoutVersionNo", f -> f.physicalColumn("layout_version_no").immutable(true).asNumeric(9, 0));
        eb.listView("default", lv -> lv
            .columns("messageId", "attemptNo", "outcome", "detail", "textVersionNo", "layoutVersionNo",
                "attemptedTime")
            .filters("messageId", "outcome", "attemptedTime")
            .sorts("attemptedTime", "attemptNo")
            .defaultSort("attemptedTime", false));
    });

    /**
     * An address that opted out of a notification template through the link of a mail sent to it without a user
     * (decision D55): one row per address (lower case) and template, written by {@code SEC_MAIL_ADDRESS_OPT_OUT}
     * only; the delivery skips the template's notifications to the address while the row exists.
     */
    public static final EntityDefinition ADDRESS_OPT_OUT_ENTITY = EntityDefinition.define(ADDRESS_OPT_OUT, eb -> {
        eb.physicalTable("sys_mail_address_optout");
        eb.primaryKey("optOutId");
        eb.field("optOutId", f -> f.physicalColumn("opt_out_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:platform:mail-address-opt-out"));
        eb.field("address", f -> f.physicalColumn("address").immutable(true).required(true).asText(320));
        eb.field("template", f -> f.physicalColumn("template").immutable(true).required(true).asText(100));
        eb.field("optedOutTime", f -> f.physicalColumn("opted_out_time").immutable(true).required(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.unique("uk_sys_mail_address_optout", "address", "template");
        eb.listView("default", lv -> lv
            .columns("address", "template", "optedOutTime")
            .filters("address", "template")
            .sorts("optedOutTime")
            .defaultSort("optedOutTime", false));
    });

    /**
     * An unsubscribe link that turned its template off (decision D92): one row per link, by the SHA-256 of its token,
     * written by {@code SEC_MAIL_PREFERENCE_SET} and {@code SEC_MAIL_ADDRESS_OPT_OUT} only. The same link undoes the
     * opt-out within {@code jabiz.mail.unsubscribe.undo-window} of {@code unsubscribedTime} (each use of the link to
     * unsubscribe again starts it anew); no row, no undo. Holds the user, never an address.
     */
    public static final EntityDefinition UNSUBSCRIBE_LINK_ENTITY = EntityDefinition.define(UNSUBSCRIBE_LINK, eb -> {
        eb.physicalTable("sys_mail_unsubscribe_link");
        eb.primaryKey("linkId");
        eb.field("linkId", f -> f.physicalColumn("link_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:platform:mail-unsubscribe-link"));
        // A hash of a credential: kept out of the audit records as well.
        eb.field("tokenHash", f -> f.physicalColumn("token_hash").immutable(true).required(true).asText(64)
            .auditMasked());
        eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).asReference(SecurityEntities.USER));
        eb.field("template", f -> f.physicalColumn("template").immutable(true).required(true).asText(100));
        eb.field("unsubscribedTime", f -> f.physicalColumn("unsubscribed_time").required(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.unique("uk_sys_mail_unsubscribe_link", "tokenHash");
        eb.listView("default", lv -> lv
            .columns("userId", "template", "unsubscribedTime")
            .filters("userId", "template")
            .sorts("unsubscribedTime")
            .defaultSort("unsubscribedTime", false));
    });

    @Bean
    EntityDefinition mailUnsubscribeLinkEntity() {
        return UNSUBSCRIBE_LINK_ENTITY;
    }

    @Bean
    DatasetDefinition mailUnsubscribeLinkDataset(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        return dataset(UNSUBSCRIBE_LINK_DATASET, UNSUBSCRIBE_LINK, false, poolRef);
    }

    @Bean
    EntityDefinition mailMessageEntity() {
        return MESSAGE_ENTITY;
    }

    @Bean
    EntityDefinition mailAddressOptOutEntity() {
        return ADDRESS_OPT_OUT_ENTITY;
    }

    @Bean
    DatasetDefinition mailAddressOptOutDataset(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        return dataset(ADDRESS_OPT_OUT_DATASET, ADDRESS_OPT_OUT, false, poolRef);
    }

    @Bean
    EntityDefinition mailAttemptEntity() {
        return ATTEMPT_ENTITY;
    }

    @Bean
    DatasetDefinition mailMessageDataset(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        return dataset(MESSAGE_DATASET, MESSAGE, false, poolRef);
    }

    @Bean
    DatasetDefinition mailAttemptDataset(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        // Read-only: attempts are a delivery log the platform writes itself, like sys_notification_attempt and the
        // operation tables, outside the entity write path and its auditing (docs/design/21-audit-retention.md section 1).
        return dataset(ATTEMPT_DATASET, ATTEMPT, true, poolRef);
    }

    private static DatasetDefinition dataset(String id, String entity, boolean readOnly, String poolRef) {
        return DatasetDefinition.define(id, d -> d
            .targetEntityType(entity)
            .asDefault()
            .permissions(MailPermissions.READ, MailPermissions.WRITE)
            .policy(p -> (readOnly ? p.readOnly(true) : p.processOnlyWrites()).maxQueryBatchSize(MAX_ROWS))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }
}
