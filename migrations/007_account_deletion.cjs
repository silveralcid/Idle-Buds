// Account self-service (F5). Deleting an account keeps a tombstone row in `accounts` (soft delete) so other
// players' ranked history, market fills and clan contribution records keep valid references. The tombstone
// has no password, no player state, no sessions and a reserved `deleted_<id>` username, so the original name is free
// to register again without ever being confused with the old owner's history.
exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE accounts ADD COLUMN deleted_at timestamptz;
    -- Tombstones are identified by deleted_at and named deleted_<32 hex of the id>: longer than any registrable name, so
    -- they cannot collide with a live account. Existing rows already satisfy the weaker constraint.
    ALTER TABLE accounts DROP CONSTRAINT accounts_username_check;
    ALTER TABLE accounts ADD CONSTRAINT accounts_username_check
      CHECK (deleted_at IS NOT NULL OR username ~ '^[a-z0-9_]{3,24}$');
    CREATE INDEX accounts_deleted ON accounts(deleted_at) WHERE deleted_at IS NOT NULL;
  `)
}

exports.down = (pgm) => {
  pgm.sql(`
    DROP INDEX accounts_deleted;
    UPDATE accounts SET username = 'deleted_' || substr(replace(id::text, '-', ''), 1, 16) WHERE deleted_at IS NOT NULL;
    ALTER TABLE accounts DROP CONSTRAINT accounts_username_check;
    ALTER TABLE accounts ADD CONSTRAINT accounts_username_check CHECK (username ~ '^[a-z0-9_]{3,24}$');
    ALTER TABLE accounts DROP COLUMN deleted_at;
  `)
}
