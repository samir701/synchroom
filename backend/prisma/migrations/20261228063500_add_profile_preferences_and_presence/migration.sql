-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'DISABLED', 'DELETED');

-- AlterTable
ALTER TABLE "users"
ADD COLUMN "account_status" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN "last_seen_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "user_profiles"
ADD COLUMN "preferences" JSONB DEFAULT '{"theme":"dark","notificationsEnabled":true,"profileVisibility":"PUBLIC","compactMode":false}';

-- Enforce case-insensitive username uniqueness
CREATE UNIQUE INDEX "user_profiles_username_lower_key" ON "user_profiles"(LOWER("username"));
