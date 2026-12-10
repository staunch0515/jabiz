-- When the user last set their password (docs/design/10-security.md section 15.21; decision D97): written with every
-- new password hash (self-registration, the account's own change, a reset by mail, an invitation, an administrator's
-- or an approved change, the bootstrap administrator) and cleared with the password. The account page says it ("changed
-- on 3 October"). Users created before have none (column only, no UPDATE): their page says only that one is set.
ALTER TABLE sec_user_version ADD COLUMN password_changed_at timestamptz;
