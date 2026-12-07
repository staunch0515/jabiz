-- S-3 (board S28 「账单」, one row per month): a Sponsor's monthly statement of the platform's fees. A month may hold many
-- invoices (a prepaid Sponsor's every fee is an invoice of its own), so the month's PDF is a document of its own, issued
-- once by QB_FEE_STATEMENT_DOCUMENT and kept as issued (sys_document_run); this table only says which run is the
-- month's. An ordinary table of ids and times: nothing in it is personal (the document's own retention is the
-- receipts', RetentionPolicy of DocumentRun).
CREATE TABLE qb_fee_statement (
    statement_id    varchar(36)  PRIMARY KEY,
    sponsor_id      varchar(128) NOT NULL,
    period          varchar(7)   NOT NULL CHECK (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    document_run_id varchar(36)  NOT NULL,
    document_no     varchar(100),
    issued_at       timestamptz  NOT NULL,
    version         bigint       NOT NULL DEFAULT 1,
    CONSTRAINT uk_qb_fee_statement_month UNIQUE (sponsor_id, period)
);
