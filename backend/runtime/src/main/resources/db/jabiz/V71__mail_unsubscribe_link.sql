-- The unsubscribe links that were used (docs/design/18-numbering-approvals-tasks.md section 5.6; decision D92): one
-- row per link (the SHA-256 of its token, hex), written by SEC_MAIL_PREFERENCE_SET / SEC_MAIL_ADDRESS_OPT_OUT when the
-- link turns its template off, so that the same link can undo it for a while (POST /api/auth/mail/resubscribe). A link
-- that never unsubscribed, or did so longer ago than jabiz.mail.unsubscribe.undo-window, undoes nothing. user_id is the
-- link's user (none for a plain address: the row then holds nothing of the address); ACCOUNT_ERASE deletes a user's
-- rows. An ordinary table: link_id is the key of the platform entity MailUnsubscribeLink.
CREATE TABLE sys_mail_unsubscribe_link (
    link_id           varchar(36)  PRIMARY KEY,
    token_hash        varchar(64)  NOT NULL,
    user_id           uuid,
    template          varchar(100) NOT NULL,
    unsubscribed_time timestamptz  NOT NULL,
    version           bigint       NOT NULL,
    CONSTRAINT uk_sys_mail_unsubscribe_link UNIQUE (token_hash)
);
CREATE INDEX ix_sys_mail_unsubscribe_link_user ON sys_mail_unsubscribe_link (user_id);
