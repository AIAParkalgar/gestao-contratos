import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { contractAccessWhere } from "./access";
import type { CurrentUser } from "./auth";
import { todayISO } from "./format";

export type ReportFilters = { year: number; teamId: string; type: string };
export type Totals = { inCents: number; outCents: number; count: number };
export type GroupRow = Totals & { key: string; label: string };

export const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

export function readReportFilters(get: (k: string) => string): ReportFilters {
  const currentYear = Number(todayISO().slice(0, 4));
  const y = Number.parseInt(get("ano"), 10);
  return {
    year: Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : currentYear,
    teamId: get("equipa"),
    type: get("tipo"),
  };
}

const empty = (): Totals => ({ inCents: 0, outCents: 0, count: 0 });

/**
 * Relatório financeiro: pagamentos de valor fixo com data no ano escolhido,
 * dos contratos a que o utilizador tem acesso (e filtros de equipa/tipo).
 */
export async function getFinancialReport(user: CurrentUser, f: ReportFilters) {
  const contractWhere: Prisma.ContractWhereInput = {
    AND: [
      contractAccessWhere(user),
      ...(f.teamId ? [{ teamId: f.teamId === "sem" ? null : f.teamId }] : []),
      ...(f.type ? [{ type: f.type }] : []),
    ],
  };
  const from = new Date(Date.UTC(f.year, 0, 1));
  const to = new Date(Date.UTC(f.year + 1, 0, 1));
  const inYear = { gte: from, lt: to };

  const [payments, pctCount, undatedCount, range] = await Promise.all([
    prisma.payment.findMany({
      where: { mode: "VALOR", date: inYear, contract: contractWhere },
      include: { contract: { select: { id: true, entity: true, type: true, team: { select: { id: true, name: true } } } } },
      orderBy: { date: "asc" },
    }),
    prisma.payment.count({ where: { mode: "PERCENTAGEM", date: inYear, contract: contractWhere } }),
    prisma.payment.count({ where: { date: null, contract: contractWhere } }),
    prisma.payment.aggregate({ where: { contract: contractAccessWhere(user) }, _min: { date: true }, _max: { date: true } }),
  ]);

  const total = empty();
  const months = MONTHS.map(empty);
  const byTeam = new Map<string, GroupRow>();
  const byType = new Map<string, GroupRow>();

  const add = (t: Totals, cents: number, receives: boolean) => {
    if (receives) t.inCents += cents;
    else t.outCents += cents;
    t.count += 1;
  };

  for (const p of payments) {
    const cents = p.amountCents ?? 0;
    const receives = p.direction === "ENTIDADE_PARA_PARKALGAR";
    add(total, cents, receives);
    add(months[p.date!.getUTCMonth()], cents, receives);
    const teamKey = p.contract.team?.id ?? "sem";
    if (!byTeam.has(teamKey)) byTeam.set(teamKey, { key: teamKey, label: p.contract.team?.name ?? "Sem equipa", ...empty() });
    add(byTeam.get(teamKey)!, cents, receives);
    if (!byType.has(p.contract.type)) byType.set(p.contract.type, { key: p.contract.type, label: p.contract.type, ...empty() });
    add(byType.get(p.contract.type)!, cents, receives);
  }

  const bySize = (a: GroupRow, b: GroupRow) => b.inCents + b.outCents - (a.inCents + a.outCents) || a.label.localeCompare(b.label, "pt");

  // Anos disponíveis: do primeiro ao último pagamento com data, sempre com o ano atual e o escolhido.
  const currentYear = Number(todayISO().slice(0, 4));
  const minY = Math.min(range._min.date?.getUTCFullYear() ?? currentYear, currentYear, f.year);
  const maxY = Math.max(range._max.date?.getUTCFullYear() ?? currentYear, currentYear, f.year);
  const years: number[] = [];
  for (let y = maxY; y >= minY; y--) years.push(y);

  return {
    total,
    months,
    byTeam: [...byTeam.values()].sort(bySize),
    byType: [...byType.values()].sort(bySize),
    payments,
    pctCount,
    undatedCount,
    years,
  };
}
