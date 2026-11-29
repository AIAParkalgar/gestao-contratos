import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatEUR } from "@/lib/format";
import { MONTHS, MONTH_NAMES, getFinancialReport, readReportFilters, type GroupRow } from "@/lib/report";
import MonthlyChart from "@/components/MonthlyChart";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function ReportPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const f = readReportFilters((k) => (typeof sp[k] === "string" ? (sp[k] as string) : ""));
  const [report, teams, types] = await Promise.all([
    getFinancialReport(user, f),
    prisma.team.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.contractType.findMany({ orderBy: { name: "asc" }, select: { name: true } }),
  ]);
  const { total } = report;
  const balance = total.inCents - total.outCents;
  const exportParams = new URLSearchParams({ ano: String(f.year) });
  if (f.teamId) exportParams.set("equipa", f.teamId);
  if (f.type) exportParams.set("tipo", f.type);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl text-aia-dark">Relatório financeiro</h1>
          <p className="text-sm text-neutral-500">
            Pagamentos de valor fixo com data em {f.year}
            {user.role === "ADMIN" ? "." : ", nos contratos a que tem acesso."}
          </p>
        </div>
        <a href={`/relatorio/exportar?${exportParams}`} className="btn btn-secondary">Exportar Excel</a>
      </div>

      <form method="get" className="card flex flex-wrap items-end gap-3 p-4">
        <div>
          <label className="label" htmlFor="ano">Ano</label>
          <select id="ano" name="ano" defaultValue={String(f.year)} className="input w-32">
            {report.years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="equipa">Equipa</label>
          <select id="equipa" name="equipa" defaultValue={f.teamId} className="input w-52">
            <option value="">Todas as equipas</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            <option value="sem">Sem equipa</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="tipo">Tipo</label>
          <select id="tipo" name="tipo" defaultValue={f.type} className="input w-64">
            <option value="">Todos os tipos</option>
            {types.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
          </select>
        </div>
        <button type="submit" className="btn btn-secondary">Atualizar</button>
        {(f.teamId || f.type) && <Link href={`/relatorio?ano=${f.year}`} className="text-sm text-neutral-500 hover:underline">Limpar</Link>}
      </form>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="A receber" value={formatEUR(total.inCents)} />
        <Stat label="A pagar" value={formatEUR(total.outCents)} />
        <Stat label="Saldo" value={`${balance > 0 ? "+" : ""}${formatEUR(balance)}`} />
        <Stat label="Pagamentos no ano" value={String(total.count)} />
      </div>

      <section className="card p-5">
        <h2 className="mb-4 text-base text-aia-dark">Por mês</h2>
        {total.count === 0 ? (
          <p className="py-6 text-center text-sm text-neutral-500">Sem pagamentos de valor fixo em {f.year}.</p>
        ) : (
          <MonthlyChart year={f.year}
            months={report.months.map((m, i) => ({ label: MONTHS[i], name: MONTH_NAMES[i], inCents: m.inCents, outCents: m.outCents }))} />
        )}
        <div className="mt-5 overflow-x-auto">
          <table className="min-w-full text-sm" data-testid="report-months">
            <thead className="border-y border-neutral-200 bg-neutral-50 text-left text-neutral-600">
              <tr>
                <th className="px-3 py-2">Mês</th>
                <th className="px-3 py-2 text-right">A receber</th>
                <th className="px-3 py-2 text-right">A pagar</th>
                <th className="px-3 py-2 text-right">Saldo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {report.months.map((m, i) => (
                <tr key={i} className={m.count === 0 ? "text-neutral-400" : ""}>
                  <td className="px-3 py-1.5 first-letter:uppercase">{MONTH_NAMES[i]}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatEUR(m.inCents)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatEUR(m.outCents)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatEUR(m.inCents - m.outCents)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-aia-dark font-bold">
              <tr>
                <td className="px-3 py-2">Total</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatEUR(total.inCents)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatEUR(total.outCents)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatEUR(balance)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <GroupTable title="Por equipa" rows={report.byTeam} testId="report-teams" />
        <GroupTable title="Por tipo de contrato" rows={report.byType} testId="report-types" />
      </div>

      {(report.pctCount > 0 || report.undatedCount > 0) && (
        <p className="text-xs text-neutral-500" data-testid="report-excluded">
          Não incluídos nos totais:
          {report.pctCount > 0 && ` ${report.pctCount} pagamento${report.pctCount === 1 ? "" : "s"} em percentagem em ${f.year}`}
          {report.pctCount > 0 && report.undatedCount > 0 && ";"}
          {report.undatedCount > 0 && ` ${report.undatedCount} pagamento${report.undatedCount === 1 ? "" : "s"} sem data ("no decorrer do contrato" ou sem data de assinatura)`}.
        </p>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-4">
      <p className="text-sm text-neutral-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-aia-dark">{value}</p>
    </div>
  );
}

function GroupTable({ title, rows, testId }: { title: string; rows: GroupRow[]; testId: string }) {
  return (
    <section className="card overflow-hidden">
      <h2 className="px-5 pt-5 pb-3 text-base text-aia-dark">{title}</h2>
      {rows.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-neutral-500">Sem pagamentos.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm" data-testid={testId}>
            <thead className="border-y border-neutral-200 bg-neutral-50 text-left text-neutral-600">
              <tr>
                <th className="px-3 py-2">Nome</th>
                <th className="px-3 py-2 text-right">A receber</th>
                <th className="px-3 py-2 text-right">A pagar</th>
                <th className="px-3 py-2 text-right">Saldo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="px-3 py-1.5">{r.label}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatEUR(r.inCents)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatEUR(r.outCents)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatEUR(r.inCents - r.outCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
