-- Q127 package H: the order a scholar chose for the home feed (boards ①s, ①s2), remembered on the account so that it
-- follows them across devices and sign-ins (an ordinary table: a column added). Empty: never chosen, the default
-- order (settings.FeedSorts.DEFAULT, the highest reward first).
ALTER TABLE qb_user_settings ADD COLUMN feed_sort varchar(10);
