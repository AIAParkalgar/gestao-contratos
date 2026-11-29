import ExcelJS from "exceljs";
import { getCurrentUser } from "@/lib/auth";
import { DIRECTION_LABELS, paymentParties, type PaymentDirection } from "@/lib/constants";
import { MONTH_NAMES, getFinancialReport, readReportFilters, type GroupRow } from "@/lib/report";

export const runtime = "nodejs";

const EUR = '#,##0.00 "€"';

function sheet(wb: ExcelJS.Workbook, name: string, columns: Partial<ExcelJS.Column>[]) {
  const ws = wb.addWorksheet(name);
  ws.columns = columns;
  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2B2B2B" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  return ws;
}

const moneyCols = (first: string): Partial<ExcelJS.Column>[] => [
  { header: first, key: "label", width: 30 },
  { header: "A receber (€)", key: "in", width: 16, style: { numFmt: EUR } },
  { header: "A pagar (€)", key: "out", width: 16, style: { numFmt: EUR } },
  { header: "Saldo (€)", key: "balance", width: 16, style: { numFmt: EUR } },
];
const moneyRow = (label: string, r: { inCents: number; outCents: number }) => ({
  label, in: r.inCents / 100, out: r.outCents / 100, balance: (r.inCents - r.outCents) / 100,
});

/** Exportação do relatório financeiro (mesmos dados que a pessoa vê na página). */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Sessão inválida.", { status: 401 });
  const params = new URL(req.url).searchParams;
  const f = readReportFilters((k) => params.get(k) ?? "");
  const report = await getFinancialReport(user, f);

  const wb = new ExcelJS.Workbook();
  wb.creator = "Gestão de Contratos";

  const months = sheet(wb, "Por mês", moneyCols("Mês"));
  report.months.forEach((m, i) => months.addRow(moneyRow(MONTH_NAMES[i], m)));
  const totalRow = months.addRow(moneyRow("Total", report.total));
  totalRow.font = { bold: true };

  const groups = (name: string, first: string, rows: GroupRow[]) => {
    const ws = sheet(wb, name, moneyCols(first));
    rows.forEach((r) => ws.addRow(moneyRow(r.label, r)));
  };
  groups("Por equipa", "Equipa", report.byTeam);
  groups("Por tipo", "Tipo de contrato", report.byType);

  const detail = sheet(wb, "Pagamentos", [
    { header: "Data", key: "date", width: 12, style: { numFmt: "dd/mm/yyyy" } },
    { header: "Entidade", key: "entity", width: 30 },
    { header: "Tipo", key: "type", width: 24 },
    { header: "Equipa", key: "team", width: 18 },
    { header: "De", key: "from", width: 26 },
    { header: "Para", key: "to", width: 26 },
    { header: "Sentido", key: "direction", width: 12 },
    { header: "Valor (€)", key: "amount", width: 14, style: { numFmt: EUR } },
  ]);
  for (const p of report.payments) {
    const parties = paymentParties(p.direction, p.contract.entity);
    detail.addRow({
      date: p.date, entity: p.contract.entity, type: p.contract.type, team: p.contract.team?.name ?? "",
      from: parties.from, to: parties.to, direction: DIRECTION_LABELS[p.direction as PaymentDirection],
      amount: (p.amountCents ?? 0) / 100,
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new Response(buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="relatorio-financeiro-${f.year}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
