ALTER TABLE flash_alerts DROP CONSTRAINT flash_alerts_game_type_check;
ALTER TABLE flash_alerts ADD CONSTRAINT flash_alerts_game_type_check
  CHECK (game_type = ANY (ARRAY['1v1'::text, 'chouette'::text, 'tournoi'::text]));