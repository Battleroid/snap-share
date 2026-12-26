-- Link preview copies: what chat apps fetch instead of a file that is too
-- large, badly laid out or in a format they don't show (docs/media.md).
--
-- embed_state: '' not decided yet; 'original' the file itself will do;
-- 'copy' embed_key holds a copy; 'none' no copy can be made. embed_size is
-- the copy's size, or for 'none' the size limit it was tried under.

ALTER TABLE items ADD COLUMN embed_state TEXT NOT NULL DEFAULT '' CHECK (embed_state IN ('', 'original', 'copy', 'none'));
ALTER TABLE items ADD COLUMN embed_key TEXT;
ALTER TABLE items ADD COLUMN embed_mime TEXT;
ALTER TABLE items ADD COLUMN embed_size INTEGER;
ALTER TABLE items ADD COLUMN embed_width INTEGER;
ALTER TABLE items ADD COLUMN embed_height INTEGER;
