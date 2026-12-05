-- Mail refused at send time and the browser that asked for a sign-in link (phase 17zz40; decision D87;
-- docs/design/18-numbering-approvals-tasks.md section 5.6, docs/design/10-security.md section 15.11).

-- A recipient the server refused when the mail was sent (a 5xx answer to RCPT TO) is a final outcome: REFUSED, written
-- with the event jabiz.mail.refused; the message is done, as with SENT and SKIPPED. Only the check changes, no column.
ALTER TABLE sys_mail_attempt DROP CONSTRAINT sys_mail_attempt_outcome_check;
ALTER TABLE sys_mail_attempt ADD CONSTRAINT sys_mail_attempt_outcome_check
    CHECK (outcome IN ('SENT', 'FAILED', 'SKIPPED', 'REFUSED'));

-- The key the sending process gave (SendMail.source), handed back with jabiz.mail.refused: an application's own record
-- (an invitation), not personal data.
ALTER TABLE sys_mail_message ADD COLUMN source_key varchar(100);

-- For mail with a sign-in link sent for an HTTP request: the requesting browser and operating system as the codes of
-- UserAgentLabels (CHROME, MACOS, ...), never the User-Agent itself. Personal: cleared by the erasure purge.
ALTER TABLE sys_mail_message ADD COLUMN requested_browser varchar(20);
ALTER TABLE sys_mail_message ADD COLUMN requested_os varchar(20);
