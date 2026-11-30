const constraint = (versions) => `
    ALTER TABLE players DROP CONSTRAINT players_state_check;
    ALTER TABLE players ADD CONSTRAINT players_state_check CHECK (
      jsonb_typeof(state) = 'object' AND state ? 'version' AND state->'version' IN (${versions})
        AND state ? 'coins' AND jsonb_typeof(state->'coins') = 'number'
        AND (state->>'coins')::numeric BETWEEN 0 AND 1000000000
        AND (state->>'coins')::numeric = trunc((state->>'coins')::numeric)
    );
  `

exports.up = async (pgm) => {
  pgm.sql(constraint(`'1'::jsonb, '2'::jsonb, '3'::jsonb`))
  // Player saves convert lazily on their next load. Escrowed Buds are not loaded with a player, so convert them
  // once here with the same TypeScript function (no duplicated curve math).
  const { convertEscrowedBuds } = await import('../server/progression-migration.ts')
  await convertEscrowedBuds((text, values) => pgm.db.query(text, values))
}

// Reverting cannot silently rewrite or delete newer player saves: PostgreSQL refuses while version 3 rows exist.
// The escrowed Bud conversion is one-way; refuse while any Bud listing exists so a later re-run cannot convert it twice.
exports.down = async (pgm) => {
  const { rows } = await pgm.db.query(`SELECT 1 FROM market_listings WHERE asset_kind = 'bud' LIMIT 1`)
  if (rows.length) throw new Error('Cannot revert 003 while Bud listings exist: their converted XP would be converted again on re-apply.')
  pgm.sql(constraint(`'1'::jsonb, '2'::jsonb`))
}
