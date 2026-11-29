import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { canDeleteContract, canEditContract, contractAccessWhere } from "@/lib/access";
import { VISIBILITY_HELP, dateKindName, obligationPartyName, paymentParties, type Visibility } from "@/lib/constants";
import { byDueDate, dueLabel } from "@/lib/due";
import { contractStatus, formatDate, formatEUR, formatPercent } from "@/lib/format";
import { contractFullInclude } from "@/lib/audit";
import { currentTermEnd, noticeDeadline } from "@/lib/terms";
import { DirectionBadge, StatusBadge, VisibilityBadge } from "@/components/Badges";
import DeleteContractButton from "@/components/DeleteContractButton";
import AuditList from "@/components/AuditList";
import ContractNotes from "@/components/ContractNotes";

export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const contract = await prisma.contract.findFirst({
    where: { AND: [{ id }, contractAccessWhere(user)] },
    include: contractFullInclude,
  });
  if (!contract) notFound();
  const [history, notes] = await Promise.all([
    prisma.auditLog.findMany({ where: { contractId: contract.id }, orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.contractNote.findMany({ where: { contractId: contract.id }, orderBy: { createdAt: "desc" } }),
  ]);

  const term = currentTermEnd(contract);
  const deadline = noticeDeadline(term.end, contract.noticeDays);
  const hasContacts = contract.entityNif || contract.contactName || contract.contactEmail || contract.contactPhone;

  const editable = canEditContract(user, contract);
  const deletable = canDeleteContract(user, contract);
  const payments = [...contract.payments].sort(byDueDate);
  const obligations = [...contract.obligations].sort(byDueDate);
  const fixed = (dir: string) =>
    contract.payments.filter((p) => p.direction === dir).reduce((s, p) => s + (p.amountCents ?? 0), 0);
  const totalIn = fixed("ENTIDADE_PARA_PARKALGAR");
  const totalOut = fixed("PARKALGAR_PARA_ENTIDADE");
  const hasPct = contract.payments.some((p) => p.mode === "PERCENTAGEM");

  return (
    <div className="space-y-6">
      <div>
        <Link href="/contratos" className="text-sm text-neutral-500 hover:text-aia-dark">← Contratos</Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-neutral-500">{contract.type}</p>
            <h1 className="text-2xl font-semibold text-aia-dark">{contract.entity}</h1>
            <div className="mt-2 flex flex-wrap gap-2">
              <StatusBadge status={contractStatus(contract.startDate, term.end, contract.autoRenew)} />
              <VisibilityBadge value={contract.visibility} />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {contract.documents[0] && (
              <a href={contract.documents[0].url} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
                Abrir {contract.documents[0].name.toLowerCase() === "contrato" ? "contrato" : "documento"} ↗
              </a>
            )}
            <Link href={`/contratos/novo?de=${contract.id}`} className="btn btn-secondary">Duplicar</Link>
            {editable && <Link prefetch={false} href={`/contratos/${contract.id}/editar`} className="btn btn-secondary">Editar</Link>}
            {deletable && <DeleteContractButton contractId={contract.id} />}
          </div>
        </div>
      </div>

      <section className="card p-5">
        <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {contract.signedDate && <Field label="Data de assinatura">{formatDate(contract.signedDate)}</Field>}
          <Field label="Data de início">{formatDate(contract.startDate)}</Field>
          <Field label="Data de fim">{formatDate(contract.endDate)}</Field>
          <Field label="Renovação automática">
            {contract.autoRenew ? `Sim, por períodos de ${contract.renewalMonths} meses` : "Não"}
          </Field>
          <Field label="Aviso prévio">{contract.noticeDays ? `${contract.noticeDays} dias` : "—"}</Field>
          {contract.autoRenew && term.renewals > 0 && (
            <Field label="Período atual termina">
              {formatDate(term.end)}
              <span className="block text-xs font-normal text-neutral-500">
                já renovou {term.renewals} vez{term.renewals === 1 ? "" : "es"}
              </span>
            </Field>
          )}
          {deadline && (
            <Field label={contract.autoRenew ? "Limite para denunciar a renovação" : "Limite do aviso prévio"}>
              <span className={deadline < new Date() ? "text-neutral-500" : "text-amber-700"}>{formatDate(deadline)}</span>
            </Field>
          )}
          <Field label="Responsável">{contract.responsible?.name ?? "—"}</Field>
          <Field label="Equipa">{contract.team?.name ?? "—"}</Field>
          <Field label="Criado por">{contract.creator.name}</Field>
          <div className="sm:col-span-2">
            <dt className="text-neutral-500">Acesso</dt>
            <dd className="mt-0.5 text-aia-dark">{VISIBILITY_HELP[contract.visibility as Visibility]}</dd>
          </div>
        </dl>
      </section>

      {hasContacts && (
        <section className="card p-5">
          <h2 className="mb-3 text-base font-semibold text-aia-dark">Entidade contratante</h2>
          <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <Field label="NIF">{contract.entityNif || "—"}</Field>
            <Field label="Pessoa de contacto">{contract.contactName || "—"}</Field>
            <Field label="Email">
              {contract.contactEmail
                ? <a href={`mailto:${contract.contactEmail}`} className="break-all text-aia-red-strong hover:underline">{contract.contactEmail}</a>
                : "—"}
            </Field>
            <Field label="Telefone">
              {contract.contactPhone
                ? <a href={`tel:${contract.contactPhone.replace(/\s+/g, "")}`} className="text-aia-red-strong hover:underline">{contract.contactPhone}</a>
                : "—"}
            </Field>
          </dl>
        </section>
      )}

      <section className="card p-5">
        <h2 className="mb-2 text-base font-semibold text-aia-dark">Âmbito</h2>
        {contract.scope ? (
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-neutral-700">{contract.scope}</p>
        ) : (
          <p className="text-sm text-neutral-400">Sem âmbito definido.</p>
        )}
      </section>

      <section className="card overflow-hidden">
        <h2 className="px-5 pt-5 pb-3 text-base font-semibold text-aia-dark">Obrigações</h2>
        {obligations.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-neutral-500">Sem obrigações registadas.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="border-y border-neutral-200 bg-neutral-50 text-left text-neutral-600">
                <tr>
                  <th className="px-5 py-2 font-medium">Obrigação</th>
                  <th className="px-5 py-2 font-medium">Quem cumpre</th>
                  <th className="px-5 py-2 font-medium">Prazo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {obligations.map((o) => (
                  <tr key={o.id} data-testid="obligation">
                    <td className="px-5 py-2 whitespace-pre-wrap text-aia-dark">{o.description}</td>
                    <td className="px-5 py-2 whitespace-nowrap">{obligationPartyName(o.party, contract.entity)}</td>
                    <td className="px-5 py-2">{dueLabel(o)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {contract.notes && (
          <div className="border-t border-neutral-200 px-5 py-4">
            <h3 className="mb-1 text-sm font-semibold text-neutral-700">Notas / outras condições</h3>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-neutral-700">{contract.notes}</p>
          </div>
        )}
      </section>

      <section className="card overflow-hidden">
        <h2 className="px-5 pt-5 pb-3 text-base font-semibold text-aia-dark">Documentos</h2>
        {contract.documents.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-neutral-500">Sem documentos associados.</p>
        ) : (
          <ul className="divide-y divide-neutral-100 border-t border-neutral-200">
            {contract.documents.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="font-medium text-aia-dark">{d.name}</span>
                  <span className="block truncate text-xs text-neutral-500" title={d.url}>{d.url}</span>
                </span>
                <a href={d.url} target="_blank" rel="noopener noreferrer" className="btn btn-secondary shrink-0 px-3 py-1.5">Abrir ↗</a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card overflow-hidden">
        <h2 className="px-5 pt-5 pb-3 text-base font-semibold text-aia-dark">Calendário de pagamentos</h2>
        {contract.payments.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-neutral-500">Sem pagamentos definidos.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="border-y border-neutral-200 bg-neutral-50 text-left text-neutral-600">
                <tr>
                  <th className="px-5 py-2 font-medium">Prazo</th>
                  <th className="px-5 py-2 font-medium">De</th>
                  <th className="px-5 py-2 font-medium">Para</th>
                  <th className="px-5 py-2 font-medium">Sentido</th>
                  <th className="px-5 py-2 text-right font-medium">Montante</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {payments.map((p) => {
                  const parties = paymentParties(p.direction, contract.entity);
                  return (
                    <tr key={p.id}>
                      <td className="px-5 py-2">{dueLabel(p)}</td>
                      <td className="px-5 py-2">{parties.from}</td>
                      <td className="px-5 py-2">{parties.to}</td>
                      <td className="px-5 py-2"><DirectionBadge direction={p.direction} /></td>
                      <td className="px-5 py-2 text-right">
                        {p.mode === "VALOR" ? (
                          <span className="font-medium tabular-nums">{formatEUR(p.amountCents ?? 0)}</span>
                        ) : (
                          <span>
                            <span className="font-medium tabular-nums">{formatPercent(p.percentage ?? 0)}</span>
                            <span className="text-neutral-500"> de {p.percentageBase}</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {(totalIn > 0 || totalOut > 0) && (
                <tfoot className="border-t border-neutral-200 bg-neutral-50">
                  {totalIn > 0 && (
                    <tr>
                      <td colSpan={4} className="px-5 py-2 font-medium text-neutral-700">Total a receber (valores fixos)</td>
                      <td className="px-5 py-2 text-right font-semibold text-emerald-700 tabular-nums">{formatEUR(totalIn)}</td>
                    </tr>
                  )}
                  {totalOut > 0 && (
                    <tr>
                      <td colSpan={4} className="px-5 py-2 font-medium text-neutral-700">Total a pagar (valores fixos)</td>
                      <td className="px-5 py-2 text-right font-semibold text-rose-700 tabular-nums">{formatEUR(totalOut)}</td>
                    </tr>
                  )}
                  {hasPct && (
                    <tr>
                      <td colSpan={5} className="px-5 pb-2 text-xs text-neutral-500">Os totais não incluem pagamentos em percentagem.</td>
                    </tr>
                  )}
                </tfoot>
              )}
            </table>
          </div>
        )}
      </section>

      <section className="card overflow-hidden">
        <h2 className="px-5 pt-5 pb-3 text-base font-semibold text-aia-dark">Outras datas relevantes</h2>
        {contract.dates.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-neutral-500">Sem outras datas registadas.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="border-y border-neutral-200 bg-neutral-50 text-left text-neutral-600">
                <tr>
                  <th className="px-5 py-2 font-medium">Data</th>
                  <th className="px-5 py-2 font-medium">Tipo</th>
                  <th className="px-5 py-2 font-medium">Nota</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {contract.dates.map((d) => (
                  <tr key={d.id}>
                    <td className="px-5 py-2 whitespace-nowrap">{formatDate(d.date)}</td>
                    <td className="px-5 py-2 font-medium">{dateKindName(d.kind, d.label)}</td>
                    <td className="px-5 py-2 text-neutral-600">{d.note || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <ContractNotes
        contractId={contract.id}
        notes={notes.map((n) => ({
          id: n.id, userName: n.userName, body: n.body, createdAt: n.createdAt.toISOString(),
          canDelete: n.userId === user.id || user.role === "ADMIN",
        }))}
      />

      <section className="card overflow-hidden">
        <h2 className="border-b border-neutral-200 px-5 pt-5 pb-3 text-base font-semibold text-aia-dark">Histórico de alterações</h2>
        <AuditList entries={history} />
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-neutral-500">{label}</dt>
      <dd className="mt-0.5 font-medium text-aia-dark">{children}</dd>
    </div>
  );
}
