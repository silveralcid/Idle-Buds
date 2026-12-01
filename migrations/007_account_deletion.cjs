// Account self-service (F5). Deleting an account keeps a tombstone row in `accounts` (soft delete) so other
// players' ranked history, market fills and clan contribution records keep valid references. The tombstone
// has no password, no player state, no sessions and a reserved `deleted_<id>` username, so the original name is free
// to register again without ever being confused with the old owner's history.
exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE accounts ADD COLUMN deleted_at timestamptz;
    CREATE INDEX accounts_deleted ON accounts(deleted_at) WHERE deleted_at IS NOT NULL;
  `)
}

exports.down = (pgm) => {
  pgm.sql(`
    DROP INDEX accounts_deleted;
    ALTER TABLE accounts DROP COLUMN deleted_at;
  `)
}
