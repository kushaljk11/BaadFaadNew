-- CreateEnum
CREATE TYPE "ReminderType" AS ENUM ('FUNNY', 'FRIENDLY', 'POLITE', 'CUSTOM');

-- CreateEnum
CREATE TYPE "ReminderStatus" AS ENUM ('SCHEDULED', 'SENT', 'CANCELLED', 'FAILED');

-- CreateTable
CREATE TABLE "PaymentReminder" (
    "id" UUID NOT NULL,
    "groupId" UUID NOT NULL,
    "senderId" UUID,
    "receiverId" UUID,
    "expenseId" UUID,
    "senderName" TEXT NOT NULL,
    "receiverName" TEXT NOT NULL,
    "expenseName" TEXT NOT NULL DEFAULT '',
    "amountPaisa" BIGINT NOT NULL,
    "template" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "reminderType" "ReminderType" NOT NULL,
    "personality" TEXT,
    "origin" TEXT NOT NULL DEFAULT 'MANUAL',
    "status" "ReminderStatus" NOT NULL DEFAULT 'SCHEDULED',
    "closedReason" TEXT,
    "scheduledAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "unseen" BOOLEAN NOT NULL DEFAULT false,
    "snoozedUntil" TIMESTAMP(3),
    "reaction" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReminderPreference" (
    "userId" UUID NOT NULL,
    "personality" TEXT NOT NULL DEFAULT 'COOL_FRIEND',
    "defaultTemplateId" TEXT,
    "notificationsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "acceptAutomatic" BOOLEAN NOT NULL DEFAULT true,
    "minGapHours" INTEGER NOT NULL DEFAULT 24,
    "quietStart" INTEGER,
    "quietEnd" INTEGER,
    "timeZone" TEXT NOT NULL DEFAULT 'Asia/Kathmandu',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReminderPreference_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "AutoReminder" (
    "id" UUID NOT NULL,
    "groupId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "everyDays" INTEGER NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nextCheckAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutoReminder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PaymentReminder_status_scheduledAt_idx" ON "PaymentReminder"("status", "scheduledAt");

-- CreateIndex
CREATE INDEX "PaymentReminder_receiverId_status_sentAt_idx" ON "PaymentReminder"("receiverId", "status", "sentAt");

-- CreateIndex
CREATE INDEX "PaymentReminder_senderId_createdAt_idx" ON "PaymentReminder"("senderId", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentReminder_groupId_senderId_receiverId_status_idx" ON "PaymentReminder"("groupId", "senderId", "receiverId", "status");

-- CreateIndex
CREATE INDEX "PaymentReminder_snoozedUntil_idx" ON "PaymentReminder"("snoozedUntil");

-- CreateIndex
CREATE INDEX "AutoReminder_nextCheckAt_idx" ON "AutoReminder"("nextCheckAt");

-- CreateIndex
CREATE UNIQUE INDEX "AutoReminder_groupId_userId_key" ON "AutoReminder"("groupId", "userId");

-- AddForeignKey
ALTER TABLE "PaymentReminder" ADD CONSTRAINT "PaymentReminder_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReminder" ADD CONSTRAINT "PaymentReminder_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReminder" ADD CONSTRAINT "PaymentReminder_receiverId_fkey" FOREIGN KEY ("receiverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReminder" ADD CONSTRAINT "PaymentReminder_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Split"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderPreference" ADD CONSTRAINT "ReminderPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutoReminder" ADD CONSTRAINT "AutoReminder_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutoReminder" ADD CONSTRAINT "AutoReminder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

