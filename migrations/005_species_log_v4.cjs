const constraint = (versions) => `
    ALTER TABLE players DROP CONSTRAINT players_state_check;
    ALTER TABLE players ADD CONSTRAINT players_state_check CHECK (
      jsonb_typeof(state) = 'object' AND state ? 'version' AND state->'version' IN (${versions})
        AND state ? 'coins' AND jsonb_typeof(state->'coins') = 'number'
        AND (state->>'coins')::numeric BETWEEN 0 AND 1000000000
        AND (state->>'coins')::numeric = trunc((state->>'coins')::numeric)
    );
  `

// Saves gain the species discovery log on their next load, so only the allowed version set changes here.
exports.up = (pgm) => {
  pgm.sql(constraint(`'1'::jsonb, '2'::jsonb, '3'::jsonb, '4'::jsonb`))
}

// PostgreSQL refuses while version 4 rows exist, so a revert cannot silently rewrite newer saves.
exports.down = (pgm) => {
  pgm.sql(constraint(`'1'::jsonb, '2'::jsonb, '3'::jsonb`))
}
