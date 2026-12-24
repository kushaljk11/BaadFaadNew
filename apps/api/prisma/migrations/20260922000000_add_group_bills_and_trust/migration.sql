-- CreateEnum
CREATE TYPE "PaymentClaimStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED');

-- AlterTable
ALTER TABLE "SettlementPayment" ADD COLUMN     "batchId" UUID;

-- AlterTable
ALTER TABLE "Split" ADD COLUMN     "groupId" UUID,
ADD COLUMN     "recurringBillId" UUID;

-- CreateTable
CREATE TABLE "PaymentClaim" (
    "id" UUID NOT NULL,
    "groupId" UUID NOT NULL,
    "fromPersonId" UUID NOT NULL,
    "toPersonId" UUID NOT NULL,
    "fromName" TEXT NOT NULL,
    "toName" TEXT NOT NULL,
    "amountPaisa" BIGINT NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'CASH',
    "note" TEXT NOT NULL DEFAULT '',
    "status" "PaymentClaimStatus" NOT NULL DEFAULT 'PENDING',
    "decidedByUserId" UUID,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentProfile" (
    "userId" UUID NOT NULL,
    "method" TEXT NOT NULL,
    "accountName" TEXT NOT NULL DEFAULT '',
    "accountId" TEXT NOT NULL DEFAULT '',
    "qrText" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "RecurringBill" (
    "id" UUID NOT NULL,
    "groupId" UUID NOT NULL,
    "createdBy" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "amountPaisa" BIGINT NOT NULL,
    "people" JSONB NOT NULL,
    "payerId" UUID NOT NULL,
    "frequency" TEXT NOT NULL,
    "startOn" DATE NOT NULL,
    "nextOn" DATE NOT NULL,
    "stoppedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecurringBill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Activity" (
    "id" UUID NOT NULL,
    "groupId" UUID,
    "splitId" UUID,
    "actorId" UUID,
    "actorName" TEXT NOT NULL DEFAULT '',
    "type" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Activity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PaymentClaim_groupId_status_createdAt_idx" ON "PaymentClaim"("groupId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentClaim_toPersonId_status_idx" ON "PaymentClaim"("toPersonId", "status");

-- CreateIndex
CREATE INDEX "RecurringBill_groupId_stoppedAt_nextOn_idx" ON "RecurringBill"("groupId", "stoppedAt", "nextOn");

-- CreateIndex
CREATE INDEX "Activity_groupId_createdAt_idx" ON "Activity"("groupId", "createdAt");

-- CreateIndex
CREATE INDEX "Activity_splitId_createdAt_idx" ON "Activity"("splitId", "createdAt");

-- CreateIndex
CREATE INDEX "Split_groupId_createdAt_idx" ON "Split"("groupId", "createdAt");

-- AddForeignKey
ALTER TABLE "Split" ADD CONSTRAINT "Split_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Split" ADD CONSTRAINT "Split_recurringBillId_fkey" FOREIGN KEY ("recurringBillId") REFERENCES "RecurringBill"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentClaim" ADD CONSTRAINT "PaymentClaim_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentProfile" ADD CONSTRAINT "PaymentProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringBill" ADD CONSTRAINT "RecurringBill_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_splitId_fkey" FOREIGN KEY ("splitId") REFERENCES "Split"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Existing bills belong to the group that already points at them (the oldest, if several).
UPDATE "Split" s SET "groupId" = g."id"
FROM (SELECT DISTINCT ON ("splitId") "id", "splitId" FROM "Group" WHERE "splitId" IS NOT NULL ORDER BY "splitId", "isActive" DESC, "createdAt") g
WHERE g."splitId" = s."id";
