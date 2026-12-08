ALTER TABLE templates ADD COLUMN IF NOT EXISTS sender_fields jsonb NOT NULL DEFAULT '[]'::jsonb;
