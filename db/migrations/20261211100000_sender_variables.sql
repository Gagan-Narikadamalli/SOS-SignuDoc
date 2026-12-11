-- Sender text is separate from the signer-entered answer.
ALTER TABLE fields ADD COLUMN IF NOT EXISTS prefill_key text;
ALTER TABLE fields ADD COLUMN IF NOT EXISTS prefill_value text;
ALTER TABLE fields ADD CONSTRAINT fields_sender_variable_check CHECK (
  (prefill_key IS NULL AND prefill_value IS NULL) OR
  (prefill_key IS NOT NULL AND type = 'text' AND required = false AND char_length(btrim(prefill_key)) BETWEEN 1 AND 100 AND (prefill_value IS NULL OR char_length(prefill_value) <= 5000))
);
