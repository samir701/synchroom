-- AlterTable: persist playback track metadata and last command ID for serverless compatibility
-- Non-destructive additive migration: all new columns are nullable.
ALTER TABLE "playback_states"
ADD COLUMN "queue_item_id" UUID,
ADD COLUMN "track_title" VARCHAR(255),
ADD COLUMN "channel_title" VARCHAR(255),
ADD COLUMN "last_command_id" VARCHAR(80);
