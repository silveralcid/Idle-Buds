// Owner moderation (F10). Reports had no identity, status or record of who acted, so `npm run moderation` could
// neither address a report nor leave a trail. This adds a stable report id, resolution fields and an append-only
// audit of owner actions. Nothing is deleted or rewritten: existing reports stay pending until resolved.
exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE chat_reports
      ADD COLUMN id bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
      ADD COLUMN resolved_at timestamptz,
      ADD COLUMN resolution_note text CHECK (resolution_note IS NULL OR length(resolution_note) BETWEEN 1 AND 500);
    CREATE INDEX chat_reports_pending ON chat_reports(reported_at DESC) WHERE resolved_at IS NULL;

    CREATE TABLE moderation_log (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      at timestamptz NOT NULL,
      actor text NOT NULL,
      action text NOT NULL CHECK (action IN ('hide', 'restore', 'resolve')),
      message_id uuid NOT NULL REFERENCES chat_messages(id),
      report_id bigint REFERENCES chat_reports(id),
      note text NOT NULL CHECK (length(note) BETWEEN 1 AND 500)
    );
    CREATE INDEX moderation_log_message ON moderation_log(message_id, at);
  `)
}

exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE moderation_log;
    DROP INDEX chat_reports_pending;
    ALTER TABLE chat_reports DROP COLUMN resolution_note, DROP COLUMN resolved_at, DROP COLUMN id;
  `)
}
