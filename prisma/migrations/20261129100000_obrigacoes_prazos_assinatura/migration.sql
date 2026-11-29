-- Data de assinatura
ALTER TABLE "Contract" ADD COLUMN "signedDate" TIMESTAMP(3);

-- O texto livre "Obrigações" passa a "Notas / outras condições" (opcional)
ALTER TABLE "Contract" RENAME COLUMN "obligations" TO "notes";
ALTER TABLE "Contract" ALTER COLUMN "notes" DROP NOT NULL;
UPDATE "Contract" SET "notes" = NULL WHERE btrim("notes") = '';

-- Prazos dos pagamentos: data, no decorrer do contrato, X dias após assinatura ou após término.
-- Os pagamentos existentes ficam com prazo "data" (a data que já tinham).
ALTER TABLE "Payment"
  ADD COLUMN "dueType" TEXT NOT NULL DEFAULT 'DATA',
  ADD COLUMN "offsetDays" INTEGER,
  ALTER COLUMN "date" DROP NOT NULL;

-- Obrigações (lista, com prazo como os pagamentos)
CREATE TABLE "Obligation" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "party" TEXT NOT NULL,
    "dueType" TEXT NOT NULL DEFAULT 'DECORRER',
    "offsetDays" INTEGER,
    "date" TIMESTAMP(3),
    "order" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "Obligation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Obligation_contractId_idx" ON "Obligation"("contractId");
CREATE INDEX "Obligation_date_idx" ON "Obligation"("date");
ALTER TABLE "Obligation" ADD CONSTRAINT "Obligation_contractId_fkey"
  FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Bloquear a Data API da Supabase
ALTER TABLE "Obligation" ENABLE ROW LEVEL SECURITY;
