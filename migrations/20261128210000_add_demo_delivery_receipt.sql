-- Generada desde prisma/migrations/20261128210000_add_demo_delivery_receipt/migration.sql.
SET LOCAL search_path TO fidelity;

CREATE TYPE "DemoDeliveryStatus" AS ENUM ('RETRYABLE', 'SENDING', 'ACCEPTED', 'UNCONFIRMED');

CREATE TABLE "DemoDeliveryReceipt" (
    "id" UUID NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "status" "DemoDeliveryStatus" NOT NULL DEFAULT 'RETRYABLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DemoDeliveryReceipt_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "DemoDeliveryReceipt" ENABLE ROW LEVEL SECURITY;
