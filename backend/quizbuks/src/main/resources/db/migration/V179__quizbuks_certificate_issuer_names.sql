-- Every text a Taker sees in the interface language (the requester, 2026-12-16): a certificate's issuer in the other
-- languages, frozen when issued as the name is ({language: text}, the original being issuer_name). Certificates issued
-- before keep their one name. Only a column is added.
ALTER TABLE qb_certificate ADD COLUMN issuer_names text;
