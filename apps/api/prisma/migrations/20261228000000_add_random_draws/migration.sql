-- CreateEnum
CREATE TYPE "DrawKind" AS ENUM ('SHUFFLE', 'LUCKY');

-- CreateEnum
CREATE TYPE "DrawStatus" AS ENUM ('DRAWN', 'CONFIRMED', 'CANCELLED');

-- CreateTable
CREATE TABLE "RandomDraw" (
    "id" UUID NOT NULL,
    "groupId" UUID NOT NULL,
    "kind" "DrawKind" NOT NULL,
    "status" "DrawStatus" NOT NULL DEFAULT 'DRAWN',
    "name" TEXT NOT NULL,
    "amountPaisa" BIGINT NOT NULL,
    "people" JSONB NOT NULL,
    "payerId" UUID NOT NULL,
    "payerName" TEXT NOT NULL,
    "mode" TEXT,
    "fair" BOOLEAN NOT NULL DEFAULT false,
    "minPaisa" BIGINT,
    "maxPaisa" BIGINT,
    "drawnBy" UUID NOT NULL,
    "drawnByName" TEXT NOT NULL DEFAULT '',
    "splitId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "RandomDraw_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RandomDraw_splitId_key" ON "RandomDraw"("splitId");

-- CreateIndex
CREATE INDEX "RandomDraw_groupId_kind_createdAt_idx" ON "RandomDraw"("groupId", "kind", "createdAt");

-- AddForeignKey
ALTER TABLE "RandomDraw" ADD CONSTRAINT "RandomDraw_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RandomDraw" ADD CONSTRAINT "RandomDraw_splitId_fkey" FOREIGN KEY ("splitId") REFERENCES "Split"("id") ON DELETE SET NULL ON UPDATE CASCADE;
