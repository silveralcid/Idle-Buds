// Player bug reports, feedback and crash reports. They stay in this database; nothing is sent to a third party.
exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE feedback (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
      username text NOT NULL,
      kind text NOT NULL CHECK (kind IN ('bug', 'feedback', 'error')),
      category text NOT NULL CHECK (category ~ '^[a-z]{1,24}$'),
      message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 2000),
      context jsonb NOT NULL CHECK (jsonb_typeof(context) = 'object' AND length(context::text) <= 8192),
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX feedback_account_recent ON feedback(account_id, created_at DESC);
    CREATE INDEX feedback_recent ON feedback(created_at DESC);
  `)
}

exports.down = (pgm) => {
  pgm.sql('DROP TABLE feedback')
}
