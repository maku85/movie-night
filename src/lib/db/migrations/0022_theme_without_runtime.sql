-- The maximum runtime moved from the theme to each draw. An announced theme loses it; one that had
-- no other filter is withdrawn, since a theme needs at least a genre or a decade.
UPDATE "group_features"
SET "config" = CASE
  WHEN "config"->'nextTheme' ?| array['genres', 'decade']
    THEN jsonb_set("config", '{nextTheme}', ("config"->'nextTheme') - 'maxRuntime')
  ELSE "config" - 'nextTheme'
END
WHERE "feature" = 'THEME' AND "config"->'nextTheme' ? 'maxRuntime';
