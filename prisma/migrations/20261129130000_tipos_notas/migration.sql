-- Tipos de contrato (lista gerida pelos administradores)
CREATE TABLE "ContractType" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ContractType_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ContractType_name_key" ON "ContractType"("name");
-- A lista inicial inclui os tipos que já estão a ser usados
INSERT INTO "ContractType" ("id", "name")
  SELECT 'tipo' || md5(btrim("type")), btrim("type")
  FROM "Contract" WHERE btrim("type") <> ''
  GROUP BY btrim("type");

-- Notas internas por contrato
CREATE TABLE "ContractNote" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "userId" TEXT,
    "userName" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ContractNote_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ContractNote_contractId_createdAt_idx" ON "ContractNote"("contractId", "createdAt");
ALTER TABLE "ContractNote" ADD CONSTRAINT "ContractNote_contractId_fkey"
  FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Bloquear a Data API da Supabase
ALTER TABLE "ContractType" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ContractNote" ENABLE ROW LEVEL SECURITY;
