-- S13c: a level tree's level may have no name in its draft yet (「第 N 层」 is its place in the tree). The draft keeps it
-- without one and submitting is held back until it has one (QB_TREE_NAME_REQUIRED), so a version in effect still names
-- every node; a knowledge tree's node needs its name on saving, as before.
ALTER TABLE qb_tree_node_def ALTER COLUMN name DROP NOT NULL;
