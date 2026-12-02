-- Q118a2 (docs/quizbuks/plans/Q118-multiple-trees.md §2.1, plans/impl/Q118a.md): a Sponsor's catalog of achievements.
-- A node of the Sponsor's own graph may grant one (several nodes, of any of the Sponsor's graphs, may grant the same);
-- its name is the certificate's. An ordinary table written by the QB_ACHIEVEMENT_* processes only; an achievement is
-- retired, never deleted (the nodes and lit records naming it keep their meaning).
CREATE TABLE qb_achievement (
    achievement_id varchar(36)   PRIMARY KEY,
    owner_id       varchar(128)  NOT NULL,
    name           jsonb         NOT NULL,
    description    jsonb,
    status         varchar(10)   NOT NULL,
    created_at     timestamptz   NOT NULL,
    changed_at     timestamptz   NOT NULL,
    revision       numeric(9, 0) NOT NULL,
    version        bigint        NOT NULL,
    CONSTRAINT qb_achievement_status_check CHECK (status IN ('ACTIVE', 'RETIRED'))
);
-- The owner's catalog, in the order it was made (the save and the Sponsor's template read it by owner).
CREATE INDEX qb_achievement_owner_idx ON qb_achievement (owner_id, created_at);

-- The achievement a node grants, as its certificate names: the definition names it, the node row of the version in
-- effect carries it, and the lit record freezes it when lit (an append-only table: a column added, nothing changed).
-- Nothing is backfilled: a node with certificate names and no achievement keeps issuing its certificate as before.
ALTER TABLE qb_tree_node_def ADD COLUMN achievement_id varchar(36);
ALTER TABLE qb_tree_node ADD COLUMN achievement_id varchar(36);
ALTER TABLE qb_tree_lit_version ADD COLUMN achievement_id varchar(36);
-- The index by who has an achievement comes with the conditions that read it (Q118a2, part 2).
