-- CreateEnum
CREATE TYPE "RoomStatus" AS ENUM ('ACTIVE', 'CLOSED');

-- AlterTable
ALTER TABLE "rooms" ADD COLUMN "status" "RoomStatus" NOT NULL DEFAULT 'ACTIVE';

-- CreateIndex
CREATE INDEX "rooms_status_idx" ON "rooms"("status");
