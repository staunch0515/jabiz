-- Q118a2-2 (docs/quizbuks/plans/impl/Q118a2-2.md, plans/Q118-multiple-trees.md §2.2–§2.4): achievements as conditions.
-- A node's condition may ask for an achievement held ({"achievement": "<id>"}); which nodes ask for which achievement in
-- the version in effect is kept here, rewritten when a version goes into effect, so that a person getting an achievement
-- (lighting a node that grants it) evaluates the nodes that ask for it. An ordinary table written by the QB_TREE_*
-- processes only; kept apart from qb_tree_node_ref, whose readers all expect a node.
CREATE TABLE qb_tree_achievement_ref (
    row_id         varchar(36) PRIMARY KEY,
    tree_id        varchar(36) NOT NULL REFERENCES qb_tree (tree_id),
    node_id        varchar(36) NOT NULL,
    achievement_id varchar(36) NOT NULL,
    version        bigint      NOT NULL,
    CONSTRAINT uk_qb_tree_achievement_ref UNIQUE (tree_id, node_id, achievement_id)
);
CREATE INDEX qb_tree_achievement_ref_achievement_idx ON qb_tree_achievement_ref (achievement_id);

-- The kind of a graph's version: how the Takers' page lays it out (a tier graph, Q118 §2.2, or a knowledge graph). Only
-- a Sponsor's own graph is a tier graph; it goes into effect with its version, reviewed with it.
ALTER TABLE qb_tree_version ADD COLUMN kind varchar(16) NOT NULL DEFAULT 'KNOWLEDGE';
ALTER TABLE qb_tree_version ADD CONSTRAINT qb_tree_version_kind_check CHECK (kind IN ('KNOWLEDGE', 'TIERS'));
