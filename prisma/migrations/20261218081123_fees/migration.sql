-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'BKASH', 'NAGAD', 'BANK', 'CHEQUE', 'OTHER');

-- CreateTable
CREATE TABLE "fees" (
    "id" UUID NOT NULL,
    "firm_id" UUID NOT NULL,
    "case_id" UUID,
    "client_id" UUID,
    "title" VARCHAR(150) NOT NULL,
    "amount_poisha" INTEGER NOT NULL,
    "agreed_on" DATE NOT NULL,
    "cancelled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fee_payments" (
    "id" UUID NOT NULL,
    "firm_id" UUID NOT NULL,
    "case_id" UUID,
    "client_id" UUID,
    "amount_poisha" INTEGER NOT NULL,
    "paid_on" DATE NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "reference" VARCHAR(60),
    "payer_name" VARCHAR(150) NOT NULL,
    "receipt_no" INTEGER,
    "due_poisha" BIGINT NOT NULL,
    "request_id" UUID,
    "cancels_id" UUID,
    "cancel_reason" VARCHAR(300),
    "received_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fee_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fees_firm_id_case_id_idx" ON "fees"("firm_id", "case_id");

-- CreateIndex
CREATE INDEX "fees_firm_id_client_id_idx" ON "fees"("firm_id", "client_id");

-- CreateIndex
CREATE INDEX "fee_payments_firm_id_paid_on_idx" ON "fee_payments"("firm_id", "paid_on");

-- CreateIndex
CREATE INDEX "fee_payments_firm_id_case_id_idx" ON "fee_payments"("firm_id", "case_id");

-- CreateIndex
CREATE INDEX "fee_payments_firm_id_client_id_idx" ON "fee_payments"("firm_id", "client_id");

-- CreateIndex
CREATE UNIQUE INDEX "fee_payments_firm_id_id_key" ON "fee_payments"("firm_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "fee_payments_firm_id_receipt_no_key" ON "fee_payments"("firm_id", "receipt_no");

-- CreateIndex
CREATE UNIQUE INDEX "fee_payments_firm_id_request_id_key" ON "fee_payments"("firm_id", "request_id");

-- CreateIndex
CREATE UNIQUE INDEX "fee_payments_firm_id_cancels_id_key" ON "fee_payments"("firm_id", "cancels_id");

-- AddForeignKey
ALTER TABLE "fees" ADD CONSTRAINT "fees_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "firms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fees" ADD CONSTRAINT "fees_firm_id_case_id_fkey" FOREIGN KEY ("firm_id", "case_id") REFERENCES "cases"("firm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fees" ADD CONSTRAINT "fees_firm_id_client_id_fkey" FOREIGN KEY ("firm_id", "client_id") REFERENCES "clients"("firm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_payments" ADD CONSTRAINT "fee_payments_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "firms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_payments" ADD CONSTRAINT "fee_payments_firm_id_case_id_fkey" FOREIGN KEY ("firm_id", "case_id") REFERENCES "cases"("firm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_payments" ADD CONSTRAINT "fee_payments_firm_id_client_id_fkey" FOREIGN KEY ("firm_id", "client_id") REFERENCES "clients"("firm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_payments" ADD CONSTRAINT "fee_payments_firm_id_received_by_id_fkey" FOREIGN KEY ("firm_id", "received_by_id") REFERENCES "firm_members"("firm_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_payments" ADD CONSTRAINT "fee_payments_firm_id_cancels_id_fkey" FOREIGN KEY ("firm_id", "cancels_id") REFERENCES "fee_payments"("firm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules that must hold even if the code has a fault.
ALTER TABLE "fees" ADD CONSTRAINT "fees_amount" CHECK ("amount_poisha" > 0);
ALTER TABLE "fees" ADD CONSTRAINT "fees_one_account" CHECK (num_nonnulls("case_id", "client_id") = 1);
ALTER TABLE "fee_payments" ADD CONSTRAINT "fee_payments_one_account" CHECK (num_nonnulls("case_id", "client_id") = 1);
ALTER TABLE "fee_payments" ADD CONSTRAINT "fee_payments_due" CHECK ("due_poisha" >= 0);
-- A payment has a receipt number. A cancelling row has a reason, and takes money back out.
ALTER TABLE "fee_payments" ADD CONSTRAINT "fee_payments_kind" CHECK (
  CASE WHEN "cancels_id" IS NULL
    THEN "amount_poisha" > 0 AND "receipt_no" IS NOT NULL AND "request_id" IS NOT NULL AND "cancel_reason" IS NULL
    ELSE "amount_poisha" < 0 AND "receipt_no" IS NULL AND "request_id" IS NULL AND "cancel_reason" IS NOT NULL
  END
);

-- Fees can be corrected but never deleted. Payments can only be added.
GRANT SELECT, INSERT, UPDATE ON "fees" TO lawfirmos_app;
GRANT SELECT, INSERT ON "fee_payments" TO lawfirmos_app;

-- Row-Level Security. No policy for app.platform: the Super Admin must never read these tables.
ALTER TABLE "fees" ENABLE ROW LEVEL SECURITY;
CREATE POLICY firm_isolation ON "fees" USING (app_can_access("firm_id"));
ALTER TABLE "fee_payments" ENABLE ROW LEVEL SECURITY;
CREATE POLICY firm_isolation ON "fee_payments" USING (app_can_access("firm_id"));
