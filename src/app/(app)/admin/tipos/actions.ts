"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { contractTypeSchema, formatZodErrors } from "@/lib/validation";

export type ActionResult = { errors?: string[]; ok?: boolean };

function revalidateAll() {
  revalidatePath("/admin/tipos");
  revalidatePath("/contratos");
}

async function nameTaken(name: string, exceptId?: string) {
  return prisma.contractType.findFirst({
    where: { name: { equals: name, mode: "insensitive" }, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
  });
}

export async function createContractType(input: unknown): Promise<ActionResult> {
  await requireAdmin();
  const parsed = contractTypeSchema.safeParse(input);
  if (!parsed.success) return { errors: formatZodErrors(parsed.error) };
  const clash = await nameTaken(parsed.data.name);
  if (clash) return { errors: [`Nome: já existe o tipo "${clash.name}".`] };
  try {
    await prisma.contractType.create({ data: { name: parsed.data.name } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { errors: ["Nome: já existe este tipo."] };
    throw e;
  }
  revalidateAll();
  return { ok: true };
}

/** Renomear também atualiza os contratos que usam o tipo. */
export async function renameContractType(id: string, input: unknown): Promise<ActionResult> {
  await requireAdmin();
  const parsed = contractTypeSchema.safeParse(input);
  if (!parsed.success) return { errors: formatZodErrors(parsed.error) };
  const current = await prisma.contractType.findUnique({ where: { id } });
  if (!current) return { errors: ["Este tipo já não existe."] };
  const name = parsed.data.name;
  if (name === current.name) return { ok: true };
  const clash = await nameTaken(name, id);
  if (clash) return { errors: [`Nome: já existe o tipo "${clash.name}".`] };
  await prisma.$transaction([
    prisma.contractType.update({ where: { id }, data: { name } }),
    prisma.contract.updateMany({ where: { type: current.name }, data: { type: name } }),
  ]);
  revalidateAll();
  return { ok: true };
}

/** Só se pode remover um tipo que nenhum contrato use. */
export async function deleteContractType(id: string): Promise<ActionResult> {
  await requireAdmin();
  const current = await prisma.contractType.findUnique({ where: { id } });
  if (!current) return { errors: ["Este tipo já não existe."] };
  const used = await prisma.contract.count({ where: { type: current.name } });
  if (used > 0) {
    return { errors: [`"${current.name}" é usado em ${used} contrato${used === 1 ? "" : "s"}. Mude o tipo desses contratos ou renomeie-o.`] };
  }
  await prisma.contractType.delete({ where: { id } });
  revalidateAll();
  return { ok: true };
}
