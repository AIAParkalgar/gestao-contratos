import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import ContractTypesManager from "@/components/ContractTypesManager";

export default async function ContractTypesPage() {
  await requireAdmin();
  const [types, usage] = await Promise.all([
    prisma.contractType.findMany({ orderBy: { name: "asc" } }),
    prisma.contract.groupBy({ by: ["type"], _count: true }),
  ]);
  const count = new Map(usage.map((u) => [u.type, u._count]));
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl text-aia-dark">Tipos de contrato</h1>
        <p className="text-sm text-neutral-500">
          Lista de tipos que se escolhem ao criar um contrato. Renomear um tipo atualiza os contratos que o usam.
        </p>
      </div>
      <ContractTypesManager types={types.map((t) => ({ id: t.id, name: t.name, count: count.get(t.name) ?? 0 }))} />
    </div>
  );
}
