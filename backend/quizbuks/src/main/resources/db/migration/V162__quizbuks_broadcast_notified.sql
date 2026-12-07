-- Board ㉚ (T2): who was told, by push and mail, of which Sponsor's notice or platform announcement
-- (messaging.BroadcastNotify): one row per pair, written by QB_BROADCAST_NOTIFY before it sends, so a taker is told
-- of a notice once. A plain table (deleted with the taker's account, TakerErasure).
CREATE TABLE qb_broadcast_notified (
    notified_id  varchar(36)  PRIMARY KEY,
    broadcast_id uuid         NOT NULL REFERENCES entity_registry (entity_id),
    user_id      varchar(128) NOT NULL,
    notified_at  timestamptz  NOT NULL,
    version      bigint       NOT NULL,
    CONSTRAINT uk_qb_broadcast_notified UNIQUE (broadcast_id, user_id)
);
CREATE INDEX qb_broadcast_notified_user_idx ON qb_broadcast_notified (user_id);
