import { formatDate } from "./format";

const DAY_MS = 86_400_000;

type DueInput = { dueType: string; date: Date | null; offsetDays: number | null };

/** Data efetiva de um prazo (null quando é "no decorrer do contrato" ou falta a data de assinatura). */
export function resolveDueDate(
  item: DueInput,
  contract: { signedDate: Date | null; endDate: Date },
): Date | null {
  switch (item.dueType) {
    case "DATA":
      return item.date;
    case "APOS_ASSINATURA":
      return contract.signedDate ? new Date(contract.signedDate.getTime() + (item.offsetDays ?? 0) * DAY_MS) : null;
    case "APOS_TERMINO":
      return new Date(contract.endDate.getTime() + (item.offsetDays ?? 0) * DAY_MS);
    default:
      return null;
  }
}

/** Texto do prazo, ex.: "30 dias após a assinatura (15/03/2027)". */
export function dueLabel(item: DueInput): string {
  const n = item.offsetDays ?? 0;
  const days = `${n} dia${n === 1 ? "" : "s"}`;
  const at = item.date ? ` (${formatDate(item.date)})` : "";
  switch (item.dueType) {
    case "DATA":
      return item.date ? formatDate(item.date) : "—";
    case "APOS_ASSINATURA":
      return `${days} após a assinatura${at}`;
    case "APOS_TERMINO":
      return `${days} após o término${at}`;
    default:
      return "No decorrer do contrato";
  }
}

/** Ordena por data (os "no decorrer do contrato" no fim), mantendo a ordem original nos empates. */
export function byDueDate<T extends { date: Date | null; order: number }>(a: T, b: T): number {
  if (a.date && b.date) return a.date.getTime() - b.date.getTime() || a.order - b.order;
  if (a.date) return -1;
  if (b.date) return 1;
  return a.order - b.order;
}
