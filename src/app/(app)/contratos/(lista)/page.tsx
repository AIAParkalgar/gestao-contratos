import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { VISIBILITIES, VISIBILITY_LABELS } from "@/lib/constants";
import { contractListWhere, hasActiveFilters, readContractFilters } from "@/lib/contractFilters";
import { contractStatus, formatDate } from "@/lib/format";
import { currentTermEnd } from "@/lib/terms";
import { StatusBadge, VisibilityBadge } from "@/components/Badges";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const PAGE_SIZE = 50;

const SORTS = ["entidade", "tipo", "periodo", "estado", "visibilidade", "equipa", "responsavel"] as const;
type SortKey = (typeof SORTS)[number];
const STATUS_ORDER = { A_TERMINAR: 0, ATIVO: 1, FUTURO: 2, TERMINADO: 3 } as const;
const VISIBILITY_ORDER: Record<string, number> = { PUBLICO: 0, RESTRITO: 1, CONFIDENCIAL: 2 };
const collator = new Intl.Collator("pt", { sensitivity: "base", numeric: true });

const STATES = [
  { value: "ativo", label: "Ativos" },
  { value: "futuro", label: "Por iniciar" },
  { value: "terminado", label: "Terminados" },
];

export default async function ContractsPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const f = readContractFilters(sp);

  const [contracts, teams] = await Promise.all([
    prisma.contract.findMany({
      where: contractListWhere(user, f),
      include: {
        team: { select: { name: true } },
        responsible: { select: { name: true } },
        _count: { select: { payments: true } },
      },
      orderBy: [{ endDate: "asc" }],
    }),
    prisma.team.findMany({ orderBy: { name: "asc" } }),
  ]);
  // Ordenação (cabeçalhos clicáveis) e paginação, mantendo os filtros no URL.
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const sort: SortKey = (SORTS as readonly string[]).includes(str("ordem")) ? (str("ordem") as SortKey) : "periodo";
  const dir: "asc" | "desc" = str("dir") === "desc" ? "desc" : "asc";
  const all = contracts.map((c) => {
    const term = currentTermEnd(c);
    return { c, term, status: contractStatus(c.startDate, term.end, c.autoRenew) };
  });
  const cmp: Record<SortKey, (a: (typeof all)[number], b: (typeof all)[number]) => number> = {
    entidade: (a, b) => collator.compare(a.c.entity, b.c.entity),
    tipo: (a, b) => collator.compare(a.c.type, b.c.type),
    periodo: (a, b) => a.term.end.getTime() - b.term.end.getTime(),
    estado: (a, b) => STATUS_ORDER[a.status.key] - STATUS_ORDER[b.status.key] || a.term.end.getTime() - b.term.end.getTime(),
    visibilidade: (a, b) => VISIBILITY_ORDER[a.c.visibility] - VISIBILITY_ORDER[b.c.visibility],
    equipa: (a, b) => collator.compare(a.c.team?.name ?? "\uffff", b.c.team?.name ?? "\uffff"),
    responsavel: (a, b) => collator.compare(a.c.responsible?.name ?? "\uffff", b.c.responsible?.name ?? "\uffff"),
  };
  all.sort((a, b) => (dir === "asc" ? 1 : -1) * cmp[sort](a, b) || collator.compare(a.c.entity, b.c.entity));
  const pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(str("pagina"), 10) || 1));
  const rows = all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const filtered = hasActiveFilters(f);

  /** URL da lista com os filtros atuais e as alterações indicadas. */
  const listHref = (changes: Record<string, string | null>) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && v) params.set(k, v);
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) params.delete(k);
      else params.set(k, v);
    }
    const q = params.toString();
    return `/contratos${q ? `?${q}` : ""}`;
  };
  const sortHref = (key: SortKey) =>
    listHref({ ordem: key === "periodo" && sort !== "periodo" ? null : key, dir: sort === key && dir === "asc" ? "desc" : null, pagina: null });
  const SortTh = ({ k, label }: { k: SortKey; label: string }) => (
    <th className="px-3 py-2.5" aria-sort={sort === k ? (dir === "asc" ? "ascending" : "descending") : undefined}>
      <Link href={sortHref(k)} className={`inline-flex items-center gap-1 hover:text-aia-dark ${sort === k ? "text-aia-dark" : ""}`}>
        {label}
        <span aria-hidden className={sort === k ? "text-aia-red" : "text-neutral-300"}>{sort === k && dir === "desc" ? "↓" : "↑"}</span>
      </Link>
    </th>
  );

  const exportParams = new URLSearchParams();
  for (const [k, v] of Object.entries({ q: f.q, visibilidade: f.visibilidade, equipa: f.equipa, estado: f.estado })) {
    if (v) exportParams.set(k, v);
  }
  if (f.meus) exportParams.set("meus", "1");
  if (f.resp) exportParams.set("resp", "1");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-aia-dark">Contratos</h1>
          <p className="text-sm text-neutral-500">
            {user.role === "ADMIN"
              ? "Todos os contratos da plataforma."
              : "Contratos públicos, da sua equipa, criados por si ou de que é responsável."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {user.role === "ADMIN" && (
            <a href={`/contratos/exportar${exportParams.size ? `?${exportParams}` : ""}`} className="btn btn-secondary">
              Exportar Excel
            </a>
          )}
          <Link href="/contratos/novo" className="btn btn-primary">+ Novo contrato</Link>
        </div>
      </div>

      <form className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1.4fr_1.1fr_1fr_1fr]" method="get">
        <input name="q" defaultValue={f.q} className="input" placeholder="Pesquisar entidade, tipo, âmbito, NIF…" aria-label="Pesquisar" />
        <select name="visibilidade" defaultValue={f.visibilidade} className="input" aria-label="Visibilidade">
          <option value="">Todas as visibilidades</option>
          {VISIBILITIES.map((v) => <option key={v} value={v}>{VISIBILITY_LABELS[v]}</option>)}
        </select>
        <select name="equipa" defaultValue={f.equipa} className="input" aria-label="Equipa">
          <option value="">Todas as equipas</option>
          {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select name="estado" defaultValue={f.estado} className="input" aria-label="Estado">
          <option value="">Todos os estados</option>
          {STATES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        {sort !== "periodo" && <input type="hidden" name="ordem" value={sort} />}
        {dir === "desc" && <input type="hidden" name="dir" value="desc" />}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:col-span-2 lg:col-span-4">
          <label className="flex items-center gap-2 text-sm whitespace-nowrap text-neutral-700">
            <input type="checkbox" name="resp" value="1" defaultChecked={f.resp} className="" />
            Sou responsável
          </label>
          <label className="flex items-center gap-2 text-sm whitespace-nowrap text-neutral-700">
            <input type="checkbox" name="meus" value="1" defaultChecked={f.meus} className="" />
            Criados por mim
          </label>
          <button type="submit" className="btn btn-secondary">Filtrar</button>
          {filtered && <Link href="/contratos" className="text-sm text-neutral-500 hover:underline">Limpar</Link>}
        </div>
      </form>

      <div className="card overflow-hidden">
        {all.length === 0 ? (
          <p className="p-8 text-center text-sm text-neutral-500">
            {filtered ? "Nenhum contrato corresponde aos filtros." : "Ainda não existem contratos."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-left text-neutral-600">
                <tr>
                  <SortTh k="entidade" label="Entidade" />
                  <SortTh k="tipo" label="Tipo" />
                  <SortTh k="periodo" label="Período" />
                  <SortTh k="estado" label="Estado" />
                  <SortTh k="visibilidade" label="Visibilidade" />
                  <SortTh k="equipa" label="Equipa" />
                  <SortTh k="responsavel" label="Responsável" />
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {rows.map(({ c, term, status }) => (
                  <tr key={c.id} className="hover:bg-neutral-50">
                    <td className="px-3 py-2.5">
                      <Link prefetch={false} href={`/contratos/${c.id}`} className="font-semibold text-aia-dark underline-offset-2 hover:text-aia-red-strong hover:underline">{c.entity}</Link>
                      {c.scope && (
                        <span className="block max-w-[15rem] truncate text-xs text-neutral-500" title={c.scope}>{c.scope}</span>
                      )}
                      {c._count.payments > 0 && (
                        <span className="block text-xs text-neutral-500">
                          {c._count.payments} pagamento{c._count.payments === 1 ? "" : "s"}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-neutral-700">{c.type}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-neutral-700">
                      {formatDate(c.startDate)} – {formatDate(term.end)}
                      {c.autoRenew && <span className="block text-xs text-neutral-500">↻ renovação automática</span>}
                    </td>
                    <td className="px-3 py-2.5"><StatusBadge status={status} /></td>
                    <td className="px-3 py-2.5"><VisibilityBadge value={c.visibility} /></td>
                    <td className="px-3 py-2.5 text-neutral-700">{c.team?.name ?? "—"}</td>
                    <td className="px-3 py-2.5 text-neutral-700">{c.responsible?.name ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-500">
        <p data-testid="list-count">
          {all.length === 0 ? "0 contratos" : `${(page - 1) * PAGE_SIZE + 1}–${(page - 1) * PAGE_SIZE + rows.length} de ${all.length} contrato${all.length === 1 ? "" : "s"}`}
        </p>
        {pages > 1 && (
          <nav className="flex items-center gap-2" aria-label="Páginas">
            {page > 1 ? <Link href={listHref({ pagina: page === 2 ? null : String(page - 1) })} className="btn btn-secondary px-3 py-1.5">← Anterior</Link>
              : <span className="btn btn-secondary px-3 py-1.5 opacity-40" aria-disabled>← Anterior</span>}
            <span className="tabular-nums">Página {page} de {pages}</span>
            {page < pages ? <Link href={listHref({ pagina: String(page + 1) })} className="btn btn-secondary px-3 py-1.5">Seguinte →</Link>
              : <span className="btn btn-secondary px-3 py-1.5 opacity-40" aria-disabled>Seguinte →</span>}
          </nav>
        )}
      </div>
    </div>
  );
}
