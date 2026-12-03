-- Q121b (board ②): the start page counts the holders of the achievement its node grants (qb.app.achievement-holders).
CREATE INDEX qb_tree_lit_version_achievement_idx ON qb_tree_lit_version (achievement_id)
    WHERE achievement_id IS NOT NULL;
