import type { ContractFormValues } from "@/components/ContractForm";
import type { DateKind, DueType, ObligationParty, PaymentDirection, PaymentMode, Visibility } from "./constants";
import type { FullContract } from "./audit";
import { prisma } from "./db";
import { dateToISO } from "./format";

/** Prazo para o formulário: a data só é preenchida quando o prazo é "numa data". */
const dueValues = (x: { dueType: string; date: Date | null; offsetDays: number | null }) => ({
  dueType: x.dueType as DueType,
  date: x.dueType === "DATA" && x.date ? dateToISO(x.date) : "",
  offsetDays: x.offsetDays != null ? String(x.offsetDays) : "",
});

/** Valores do formulário a partir de um contrato existente (editar ou duplicar). */
export function contractToFormValues(c: FullContract, keyPrefix = ""): ContractFormValues {
  return {
    type: c.type,
    entity: c.entity,
    entityNif: c.entityNif ?? "",
    contactName: c.contactName ?? "",
    contactEmail: c.contactEmail ?? "",
    contactPhone: c.contactPhone ?? "",
    signedDate: c.signedDate ? dateToISO(c.signedDate) : "",
    startDate: dateToISO(c.startDate),
    endDate: dateToISO(c.endDate),
    autoRenew: c.autoRenew,
    renewalMonths: c.renewalMonths != null ? String(c.renewalMonths) : "",
    noticeDays: c.noticeDays != null ? String(c.noticeDays) : "",
    scope: c.scope ?? "",
    notes: c.notes ?? "",
    visibility: c.visibility as Visibility,
    teamId: c.teamId ?? "",
    responsibleId: c.responsibleId ?? "",
    obligations: c.obligations.map((o) => ({
      key: keyPrefix + o.id,
      description: o.description,
      party: o.party as ObligationParty,
      ...dueValues(o),
    })),
    documents: c.documents.map((d) => ({ key: keyPrefix + d.id, name: d.name, url: d.url })),
    payments: c.payments.map((p) => ({
      key: keyPrefix + p.id,
      direction: p.direction as PaymentDirection,
      ...dueValues(p),
      mode: p.mode as PaymentMode,
      amount: p.amountCents != null ? (p.amountCents / 100).toFixed(2) : "",
      percentage: p.percentage != null ? String(p.percentage) : "",
      percentageBase: p.percentageBase ?? "",
    })),
    dates: c.dates.map((d) => ({
      key: keyPrefix + d.id,
      kind: d.kind as DateKind,
      label: d.label ?? "",
      date: dateToISO(d.date),
      note: d.note ?? "",
    })),
  };
}

/** Nomes dos tipos de contrato (lista gerida pelos administradores). */
export async function contractTypeNames(): Promise<string[]> {
  return (await prisma.contractType.findMany({ orderBy: { name: "asc" }, select: { name: true } })).map((t) => t.name);
}

/** Pessoas que podem ser responsáveis: utilizadores ativos (+ o atual, se estiver inativo). */
export async function responsibleOptions(currentId?: string | null) {
  return prisma.user.findMany({
    where: { OR: [{ active: true }, ...(currentId ? [{ id: currentId }] : [])] },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}
