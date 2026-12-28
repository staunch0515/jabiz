-- Q127 (the walk of 2026-12-28, 6): a video link kept in the library says its shape (taller than wide or not), read
-- from the file's own metadata by the page when the link is saved; null where it was not read (a site's player tells
-- none: a YouTube Shorts link is upright by its address, as before). An ordinary table: a column added.
ALTER TABLE qb_asset ADD COLUMN vertical boolean;
