"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { contractAccessWhere } from "@/lib/access";

export type NoteResult = { error?: string; ok?: boolean };

/** Qualquer pessoa que vê o contrato pode escrever uma nota. */
export async function addContractNote(contractId: string, body: string): Promise<NoteResult> {
  const user = await requireUser();
  const text = String(body ?? "").trim();
  if (!text) return { error: "Escreva a nota antes de a adicionar." };
  if (text.length > 5000) return { error: "A nota é demasiado longa (máximo 5000 caracteres)." };
  const contract = await prisma.contract.findFirst({
    where: { AND: [{ id: contractId }, contractAccessWhere(user)] },
    select: { id: true },
  });
  if (!contract) return { error: "Não tem acesso a este contrato." };
  await prisma.contractNote.create({ data: { contractId, userId: user.id, userName: user.name, body: text } });
  revalidatePath(`/contratos/${contractId}`);
  return { ok: true };
}

/** Cada pessoa apaga as suas notas; os administradores podem apagar qualquer uma. */
export async function deleteContractNote(noteId: string): Promise<NoteResult> {
  const user = await requireUser();
  const note = await prisma.contractNote.findUnique({ where: { id: noteId } });
  if (!note) return { error: "Esta nota já não existe." };
  if (note.userId !== user.id && user.role !== "ADMIN") return { error: "Só pode apagar as suas notas." };
  await prisma.contractNote.delete({ where: { id: noteId } });
  revalidatePath(`/contratos/${note.contractId}`);
  return { ok: true };
}
