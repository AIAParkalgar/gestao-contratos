import { VISIBILITY_LABELS, type Visibility } from "@/lib/constants";
import type { ContractStatus } from "@/lib/format";

const VIS_STYLES: Record<Visibility, string> = {
  // Paleta AIA: claro → contorno → cheio, por grau de restrição
  PUBLICO: "bg-neutral-100 text-aia-dark ring-aia-light",
  RESTRITO: "bg-white text-aia-dark ring-aia-dark",
  CONFIDENCIAL: "bg-aia-dark text-white ring-aia-dark",
};

const STATUS_STYLES: Record<ContractStatus["key"], string> = {
  FUTURO: "bg-sky-50 text-sky-700 ring-sky-600/20",
  ATIVO: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  A_TERMINAR: "bg-orange-50 text-orange-700 ring-orange-600/20",
  TERMINADO: "bg-neutral-100 text-neutral-600 ring-neutral-500/20",
};

const base = "inline-flex items-center whitespace-nowrap px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.04em] ring-1 ring-inset";

export function VisibilityBadge({ value }: { value: string }) {
  const v = value as Visibility;
  return <span className={`${base} ${VIS_STYLES[v] ?? ""}`}>{VISIBILITY_LABELS[v] ?? value}</span>;
}

export function StatusBadge({ status }: { status: ContractStatus }) {
  return <span className={`${base} ${STATUS_STYLES[status.key]}`}>{status.label}</span>;
}

export function DirectionBadge({ direction }: { direction: string }) {
  const pays = direction === "PARKALGAR_PARA_ENTIDADE";
  return (
    <span className={`${base} ${pays ? "bg-rose-50 text-rose-700 ring-rose-600/20" : "bg-emerald-50 text-emerald-700 ring-emerald-600/20"}`}>
      {pays ? "A pagar" : "A receber"}
    </span>
  );
}
