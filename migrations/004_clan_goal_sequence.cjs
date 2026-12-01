// Evergreen clan goals: a clan completes goals in sequence (stage) with progress toward the current one.
// `clans.contributions` and `clan_members.contributed` become lifetime totals, so their 0..40 caps are lifted.
exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE clans DROP CONSTRAINT IF EXISTS clans_contributions_check;
    ALTER TABLE clans ADD CONSTRAINT clans_contributions_check CHECK (contributions >= 0);
    ALTER TABLE clan_members DROP CONSTRAINT IF EXISTS clan_members_contributed_check;
    ALTER TABLE clan_members ADD CONSTRAINT clan_members_contributed_check CHECK (contributed >= 0);
    ALTER TABLE clans ADD COLUMN stage integer NOT NULL DEFAULT 0 CHECK (stage >= 0);
    ALTER TABLE clans ADD COLUMN progress integer NOT NULL DEFAULT 0 CHECK (progress >= 0);
    UPDATE clans SET stage = 1, progress = 0 WHERE contributions >= 40;
    UPDATE clans SET progress = contributions WHERE contributions < 40;
    ALTER TABLE clan_contributions ADD COLUMN item_id text NOT NULL DEFAULT 'fiber';
    ALTER TABLE clan_contributions ADD COLUMN stage integer NOT NULL DEFAULT 0;
  `)
}

// Lossy by nature: the old model only knows one 40-unit goal. A clan that completed any goal keeps the benefit (40);
// other clans keep their current-goal progress. Lifetime member totals are capped at the old maximum.
exports.down = (pgm) => {
  pgm.sql(`
    ALTER TABLE clan_contributions DROP COLUMN stage, DROP COLUMN item_id;
    UPDATE clans SET contributions = CASE WHEN stage >= 1 THEN 40 ELSE progress END;
    UPDATE clan_members SET contributed = least(contributed, 40);
    ALTER TABLE clans DROP COLUMN progress, DROP COLUMN stage;
    ALTER TABLE clan_members DROP CONSTRAINT clan_members_contributed_check;
    ALTER TABLE clan_members ADD CONSTRAINT clan_members_contributed_check CHECK (contributed BETWEEN 0 AND 40);
    ALTER TABLE clans DROP CONSTRAINT clans_contributions_check;
    ALTER TABLE clans ADD CONSTRAINT clans_contributions_check CHECK (contributions BETWEEN 0 AND 40);
  `)
}
