-- CreateEnum
CREATE TYPE "SmsStatus" AS ENUM ('SENDING', 'SENT', 'FAILED', 'UNKNOWN');

-- AlterTable
ALTER TABLE "clients" ADD COLUMN     "sms_allowed" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "firms" ADD COLUMN     "remind_clients" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "sms_messages" (
    "id" UUID NOT NULL,
    "firm_id" UUID NOT NULL,
    "hearing_id" UUID NOT NULL,
    "hearing_date" DATE NOT NULL,
    "phone" VARCHAR(16) NOT NULL,
    "text" VARCHAR(600) NOT NULL,
    "parts" SMALLINT NOT NULL,
    "status" "SmsStatus" NOT NULL DEFAULT 'SENDING',
    "attempts" SMALLINT NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sms_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sms_messages_firm_id_created_at_idx" ON "sms_messages"("firm_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "sms_messages_firm_id_hearing_id_hearing_date_key" ON "sms_messages"("firm_id", "hearing_id", "hearing_date");

-- CreateIndex
CREATE UNIQUE INDEX "hearings_firm_id_id_key" ON "hearings"("firm_id", "id");

-- AddForeignKey
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "firms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_firm_id_hearing_id_fkey" FOREIGN KEY ("firm_id", "hearing_id") REFERENCES "hearings"("firm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_counts" CHECK ("parts" > 0 AND "attempts" > 0);

-- The API can write the result of a message, but never delete it or change what was said.
GRANT SELECT, INSERT, UPDATE ("status", "attempts", "phone", "updated_at") ON "sms_messages" TO lawfirmos_app;

-- Row-Level Security. No policy for app.platform: the Super Admin sees only how many SMS were used.
ALTER TABLE "sms_messages" ENABLE ROW LEVEL SECURITY;
CREATE POLICY firm_isolation ON "sms_messages" USING (app_can_access("firm_id"));
