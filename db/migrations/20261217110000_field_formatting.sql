-- Nullable so existing envelopes keep their original formatting and sort order.
ALTER TABLE fields ADD COLUMN IF NOT EXISTS text_style jsonb;
ALTER TABLE fields ADD COLUMN IF NOT EXISTS placement_order integer;
