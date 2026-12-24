-- Generada desde prisma/migrations/20261224200000_customer_claim/migration.sql.
SET LOCAL search_path TO fidelity;

-- CreateTable
CREATE TABLE "CustomerClaim" (
    "customerId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerClaim_pkey" PRIMARY KEY ("customerId")
);

-- CreateIndex
CREATE UNIQUE INDEX "CustomerClaim_tokenHash_key" ON "CustomerClaim"("tokenHash");

-- AddForeignKey
ALTER TABLE "CustomerClaim" ADD CONSTRAINT "CustomerClaim_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- La app solo entra por Prisma: nadie más lee ni escribe esta tabla.
REVOKE ALL ON TABLE "CustomerClaim" FROM anon, authenticated;
ALTER TABLE "CustomerClaim" ENABLE ROW LEVEL SECURITY;
