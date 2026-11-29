"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { saveContract } from "@/app/(app)/contratos/actions";
import ErrorBox from "./ErrorBox";
import { useHydrated } from "@/lib/useHydrated";
import { contractSchema, zodErrorDetails } from "@/lib/validation";
import {
  DATE_KINDS,
  DATE_KIND_LABELS,
  DUE_TYPES,
  DUE_TYPE_LABELS,
  OUR_COMPANY,
  VISIBILITIES,
  VISIBILITY_HELP,
  VISIBILITY_LABELS,
  type DateKind,
  type DueType,
  type ObligationParty,
  type PaymentDirection,
  type PaymentMode,
  type Visibility,
} from "@/lib/constants";

type DueFormValue = { dueType: DueType; date: string; offsetDays: string };

export type PaymentFormValue = DueFormValue & {
  key: string;
  direction: PaymentDirection;
  mode: PaymentMode;
  amount: string;
  percentage: string;
  percentageBase: string;
};

export type ObligationFormValue = DueFormValue & {
  key: string;
  description: string;
  party: ObligationParty;
};

export type DateFormValue = {
  key: string;
  kind: DateKind;
  label: string;
  date: string;
  note: string;
};

export type DocumentFormValue = { key: string; name: string; url: string };

export type ContractFormValues = {
  type: string;
  entity: string;
  entityNif: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  signedDate: string;
  startDate: string;
  endDate: string;
  autoRenew: boolean;
  renewalMonths: string;
  noticeDays: string;
  scope: string;
  notes: string;
  visibility: Visibility;
  teamId: string;
  responsibleId: string;
  obligations: ObligationFormValue[];
  documents: DocumentFormValue[];
  payments: PaymentFormValue[];
  dates: DateFormValue[];
};

let keySeq = 0;
export const newKey = () => `k${Date.now()}-${keySeq++}`;

const DAY_MS = 86_400_000;
/** dd/mm/aaaa de `iso` somando `days` dias (pré-visualizações). */
function shiftDays(iso: string, days: number): string {
  const d = new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS);
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
}
const isIso = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

function emptyPayment(): PaymentFormValue {
  return {
    key: newKey(), direction: "ENTIDADE_PARA_PARKALGAR", dueType: "DATA", date: "", offsetDays: "",
    mode: "VALOR", amount: "", percentage: "", percentageBase: "",
  };
}
function emptyObligation(): ObligationFormValue {
  return { key: newKey(), description: "", party: "ENTIDADE", dueType: "DECORRER", date: "", offsetDays: "" };
}
function emptyDate(): DateFormValue {
  return { key: newKey(), kind: "RENOVACAO", label: "", date: "", note: "" };
}

const ERROR_INPUT = "border-aia-red focus:border-aia-red focus:ring-aia-red/20";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return <p id={`${id}-erro`} className="mt-1 text-xs font-medium text-aia-red-strong" data-testid="field-error">{message}</p>;
}

type SectionId = "pagamentos" | "datas" | "documentos" | "acesso";

/** Cabeçalho de uma secção que abre e fecha (o botão de adicionar fica sempre visível). */
function SectionHeader({ id, title, subtitle, summary, open, onToggle, action }: {
  id: SectionId;
  title: string;
  subtitle?: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-aia-dark">
          <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={`sec-${id}`}
            className="inline-flex items-center gap-2 text-left uppercase hover:text-black" data-section-toggle={id}>
            <span aria-hidden className={`inline-block text-aia-red transition-transform ${open ? "rotate-90" : ""}`}>▸</span>
            {title}
          </button>
        </h2>
        <p className="ml-5 text-sm text-neutral-500">{open ? subtitle : summary}</p>
      </div>
      {action}
    </div>
  );
}

export default function ContractForm({
  contractId,
  initial,
  teams,
  users,
  types,
  cancelHref,
  duplicatedFrom,
}: {
  contractId: string | null;
  initial: ContractFormValues;
  teams: { id: string; name: string }[];
  types: string[];
  users: { id: string; name: string }[];
  cancelHref: string;
  duplicatedFrom?: string | null;
}) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<string[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const topRef = useRef<HTMLDivElement>(null);

  const entityName = values.entity.trim() || "(Entidade contratante)";

  // Secções colapsáveis: abertas à partida só as que já têm conteúdo (editar / duplicar).
  const [open, setOpen] = useState<Record<SectionId, boolean>>(() => ({
    pagamentos: initial.payments.length > 0,
    datas: initial.dates.length > 0,
    documentos: initial.documents.length > 0,
    acesso: false,
  }));
  const toggle = (id: SectionId) => setOpen((o) => ({ ...o, [id]: !o[id] }));
  const openSections = (...ids: SectionId[]) => setOpen((o) => ({ ...o, ...Object.fromEntries(ids.map((i) => [i, true])) }));
  const plural = (n: number, one: string, many: string) => (n === 0 ? `Sem ${many}` : `${n} ${n === 1 ? one : many}`);
  const teamName = teams.find((t) => t.id === values.teamId)?.name;
  const responsibleName = users.find((u) => u.id === values.responsibleId)?.name;
  const accessSummary = [
    VISIBILITY_LABELS[values.visibility],
    teamName ?? (values.visibility === "RESTRITO" ? "sem equipa" : null),
    `Responsável: ${responsibleName ?? "—"}`,
  ].filter(Boolean).join(" · ");

  // ---------- erros por campo ----------
  const fe = (path: string) => fieldErrors[path];
  /** Classes e atributos de acessibilidade de um campo com possível erro. */
  const inputProps = (path: string, id: string) => ({
    className: `input ${fe(path) ? ERROR_INPUT : ""}`,
    "aria-invalid": fe(path) ? true : undefined,
    "aria-describedby": fe(path) ? `${id}-erro` : undefined,
  });
  /** Ao editar um campo, o seu erro desaparece. */
  const clearErrors = (...paths: string[]) =>
    setFieldErrors((prev) => {
      if (!paths.some((p) => p in prev)) return prev;
      const next = { ...prev };
      for (const p of paths) delete next[p];
      return next;
    });

  const set = <K extends keyof ContractFormValues>(k: K, v: ContractFormValues[K]) => {
    setValues((prev) => ({ ...prev, [k]: v }));
    clearErrors(k as string);
  };

  function updateListItem<T extends { key: string }>(list: keyof ContractFormValues, key: string, patch: Partial<T>) {
    const i = (values[list] as unknown as T[]).findIndex((x) => x.key === key);
    clearErrors(...Object.keys(patch).map((f) => `${list}.${i}.${f}`));
    setValues((prev) => ({
      ...prev,
      [list]: (prev[list] as unknown as T[]).map((x) => (x.key === key ? { ...x, ...patch } : x)),
    }));
  }
  const setPayment = (key: string, patch: Partial<PaymentFormValue>) => updateListItem<PaymentFormValue>("payments", key, patch);
  const setObligation = (key: string, patch: Partial<ObligationFormValue>) => updateListItem<ObligationFormValue>("obligations", key, patch);
  const setDocument = (key: string, patch: Partial<DocumentFormValue>) => updateListItem<DocumentFormValue>("documents", key, patch);
  const setDate = (key: string, patch: Partial<DateFormValue>) => updateListItem<DateFormValue>("dates", key, patch);

  /** Remover uma linha muda os índices: limpamos os erros dessa lista. */
  const removeFrom = (list: "payments" | "obligations" | "documents" | "dates", key: string) => {
    setValues((prev) => ({ ...prev, [list]: (prev[list] as { key: string }[]).filter((x) => x.key !== key) }));
    setFieldErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !k.startsWith(`${list}.`))));
  };

  const noticeDaysNum = Number(values.noticeDays);
  const noticePreview =
    isIso(values.endDate) && values.noticeDays !== "" && Number.isInteger(noticeDaysNum) && noticeDaysNum > 0
      ? shiftDays(values.endDate, -noticeDaysNum)
      : null;

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const due = (x: DueFormValue) => ({ dueType: x.dueType, date: x.date, offsetDays: x.offsetDays });
    const payload = {
      type: values.type,
      entity: values.entity,
      entityNif: values.entityNif,
      contactName: values.contactName,
      contactEmail: values.contactEmail,
      contactPhone: values.contactPhone,
      signedDate: values.signedDate,
      startDate: values.startDate,
      endDate: values.endDate,
      autoRenew: values.autoRenew,
      renewalMonths: values.autoRenew ? values.renewalMonths : "",
      noticeDays: values.noticeDays,
      scope: values.scope,
      notes: values.notes,
      visibility: values.visibility,
      teamId: values.teamId,
      responsibleId: values.responsibleId,
      obligations: values.obligations.map((o) => ({ description: o.description, party: o.party, ...due(o) })),
      documents: values.documents.map((d) => ({ name: d.name, url: d.url })),
      payments: values.payments.map((p) =>
        p.mode === "VALOR"
          ? { direction: p.direction, ...due(p), mode: p.mode, amount: p.amount }
          : { direction: p.direction, ...due(p), mode: p.mode, percentage: p.percentage, percentageBase: p.percentageBase },
      ),
      dates: values.dates.map((d) => ({ kind: d.kind, label: d.label, date: d.date, note: d.note })),
    };

    const showErrors = (r: { errors: string[]; fieldErrors?: Record<string, string> }) => {
      setErrors(r.errors);
      setFieldErrors(r.fieldErrors ?? {});
      const keys = Object.keys(r.fieldErrors ?? {});
      const withErrors: SectionId[] = [];
      if (keys.some((k) => k.startsWith("payments."))) withErrors.push("pagamentos");
      if (keys.some((k) => k.startsWith("dates."))) withErrors.push("datas");
      if (keys.some((k) => k.startsWith("documents."))) withErrors.push("documentos");
      if (keys.some((k) => ["visibility", "teamId", "responsibleId"].includes(k))) withErrors.push("acesso");
      if (withErrors.length) openSections(...withErrors);
      topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    };

    // 1) Validação imediata no browser (mesmas regras do servidor).
    const check = contractSchema.safeParse(payload);
    if (!check.success) return showErrors(zodErrorDetails(check.error));

    // 2) Servidor: permissões, equipa, responsável…
    setErrors([]);
    setFieldErrors({});
    startTransition(async () => {
      const res = await saveContract(contractId, payload, duplicatedFrom ?? null);
      if (res?.errors) showErrors(res);
    });
  }

  /** Campos de prazo (pagamentos e obrigações). */
  function DueFields({ list, index, item, onChange }: {
    list: "payments" | "obligations";
    index: number;
    item: DueFormValue & { key: string };
    onChange: (patch: Partial<DueFormValue>) => void;
  }) {
    const base = `${list}.${index}`;
    const n = Number(item.offsetDays);
    const validN = item.offsetDays !== "" && Number.isInteger(n) && n >= 0;
    let preview: string | null = null;
    if (item.dueType === "APOS_ASSINATURA" && validN) {
      preview = isIso(values.signedDate) ? `= ${shiftDays(values.signedDate, n)}` : "preencha a data de assinatura";
    }
    if (item.dueType === "APOS_TERMINO" && validN && isIso(values.endDate)) preview = `= ${shiftDays(values.endDate, n)}`;
    return (
      <>
        <div>
          <label className="label" htmlFor={`${item.key}-due`}>Prazo *</label>
          <select id={`${item.key}-due`} {...inputProps(`${base}.dueType`, `${item.key}-due`)} value={item.dueType}
            onChange={(e) => onChange({ dueType: e.target.value as DueType })}>
            {DUE_TYPES.map((t) => <option key={t} value={t}>{DUE_TYPE_LABELS[t]}</option>)}
          </select>
          <FieldError id={`${item.key}-due`} message={fe(`${base}.dueType`)} />
        </div>
        {item.dueType === "DATA" && (
          <div>
            <label className="label" htmlFor={`${item.key}-date`}>Data *</label>
            <input id={`${item.key}-date`} type="date" {...inputProps(`${base}.date`, `${item.key}-date`)} value={item.date}
              onChange={(e) => onChange({ date: e.target.value })} />
            <FieldError id={`${item.key}-date`} message={fe(`${base}.date`)} />
          </div>
        )}
        {(item.dueType === "APOS_ASSINATURA" || item.dueType === "APOS_TERMINO") && (
          <div>
            <label className="label" htmlFor={`${item.key}-days`}>
              Dias após {item.dueType === "APOS_ASSINATURA" ? "a assinatura" : "o término"} *
            </label>
            <input id={`${item.key}-days`} type="number" min={0} step={1} inputMode="numeric"
              {...inputProps(`${base}.offsetDays`, `${item.key}-days`)} value={item.offsetDays}
              onChange={(e) => onChange({ offsetDays: e.target.value })} placeholder="Ex.: 30" />
            <FieldError id={`${item.key}-days`} message={fe(`${base}.offsetDays`)} />
            {preview && !fe(`${base}.offsetDays`) && <p className="mt-1 text-xs text-neutral-500">{preview}</p>}
          </div>
        )}
      </>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      <div ref={topRef} className="scroll-mt-4">
        <ErrorBox errors={errors} />
      </div>
      <p className="text-sm text-neutral-500">Os campos assinalados com * são obrigatórios.</p>

      {/* ---------- Dados ---------- */}
      <section className="card p-5">
        <h2 className="mb-4 text-base font-semibold text-aia-dark">Dados do contrato</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="type">Tipo *</label>
            <select id="type" {...inputProps("type", "type")} value={values.type} onChange={(e) => set("type", e.target.value)}>
              <option value="">— Escolha o tipo —</option>
              {[...new Set([...types, ...(values.type && !types.includes(values.type) ? [values.type] : [])])].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <FieldError id="type" message={fe("type")} />
          </div>
          <div>
            <label className="label" htmlFor="entity">Entidade contratante *</label>
            <input id="entity" {...inputProps("entity", "entity")} value={values.entity}
              onChange={(e) => set("entity", e.target.value)} placeholder="Nome da entidade" />
            <FieldError id="entity" message={fe("entity")} />
          </div>
          <div className="grid gap-4 sm:col-span-2 sm:grid-cols-4">
            <div>
              <label className="label" htmlFor="entityNif">NIF <span className="font-normal text-neutral-400">(opcional)</span></label>
              <input id="entityNif" {...inputProps("entityNif", "entityNif")} value={values.entityNif} maxLength={30}
                onChange={(e) => set("entityNif", e.target.value)} placeholder="Ex.: 500000000" />
              <FieldError id="entityNif" message={fe("entityNif")} />
            </div>
            <div>
              <label className="label" htmlFor="contactName">Pessoa de contacto</label>
              <input id="contactName" {...inputProps("contactName", "contactName")} value={values.contactName} maxLength={120}
                onChange={(e) => set("contactName", e.target.value)} placeholder="Nome" />
              <FieldError id="contactName" message={fe("contactName")} />
            </div>
            <div>
              <label className="label" htmlFor="contactEmail">Email</label>
              <input id="contactEmail" type="email" {...inputProps("contactEmail", "contactEmail")} value={values.contactEmail}
                maxLength={200} onChange={(e) => set("contactEmail", e.target.value)} placeholder="nome@entidade.pt" />
              <FieldError id="contactEmail" message={fe("contactEmail")} />
            </div>
            <div>
              <label className="label" htmlFor="contactPhone">Telefone</label>
              <input id="contactPhone" type="tel" {...inputProps("contactPhone", "contactPhone")} value={values.contactPhone}
                maxLength={40} onChange={(e) => set("contactPhone", e.target.value)} placeholder="+351 …" />
              <FieldError id="contactPhone" message={fe("contactPhone")} />
            </div>
          </div>
          <div className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="signedDate">
                Data de assinatura <span className="font-normal text-neutral-400">(opcional)</span>
              </label>
              <input id="signedDate" type="date" {...inputProps("signedDate", "signedDate")} value={values.signedDate}
                onChange={(e) => set("signedDate", e.target.value)} />
              <FieldError id="signedDate" message={fe("signedDate")} />
            </div>
            <div>
              <label className="label" htmlFor="startDate">Data de início *</label>
              <input id="startDate" type="date" {...inputProps("startDate", "startDate")} value={values.startDate}
                onChange={(e) => set("startDate", e.target.value)} />
              <FieldError id="startDate" message={fe("startDate")} />
            </div>
            <div>
              <label className="label" htmlFor="endDate">Data de fim *</label>
              <input id="endDate" type="date" {...inputProps("endDate", "endDate")} value={values.endDate}
                min={values.startDate || undefined} onChange={(e) => set("endDate", e.target.value)} />
              <FieldError id="endDate" message={fe("endDate")} />
            </div>
          </div>
          <div className="border border-neutral-200 bg-neutral-50/60 p-4 sm:col-span-2">
            <label className="flex items-center gap-2 text-sm font-medium text-aia-dark">
              <input id="autoRenew" type="checkbox" checked={values.autoRenew} className=""
                onChange={(e) => { set("autoRenew", e.target.checked); clearErrors("renewalMonths"); }} />
              Renova automaticamente no fim do período
            </label>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              {values.autoRenew && (
                <div>
                  <label className="label" htmlFor="renewalMonths">Cada renovação dura (meses) *</label>
                  <input id="renewalMonths" type="number" min={1} max={120} step={1} {...inputProps("renewalMonths", "renewalMonths")}
                    value={values.renewalMonths} onChange={(e) => set("renewalMonths", e.target.value)} placeholder="Ex.: 12" />
                  <FieldError id="renewalMonths" message={fe("renewalMonths")} />
                </div>
              )}
              <div>
                <label className="label" htmlFor="noticeDays">
                  Aviso prévio para denunciar (dias) <span className="font-normal text-neutral-400">(opcional)</span>
                </label>
                <input id="noticeDays" type="number" min={0} max={3650} step={1} {...inputProps("noticeDays", "noticeDays")}
                  value={values.noticeDays} onChange={(e) => set("noticeDays", e.target.value)} placeholder="Ex.: 60" />
                <FieldError id="noticeDays" message={fe("noticeDays")} />
              </div>
              <div className="flex items-end text-sm text-neutral-600">
                {noticePreview ? (
                  <p>Data limite de denúncia: <strong className="text-aia-dark">{noticePreview}</strong>
                    {values.autoRenew && <span className="block text-xs text-neutral-500">e o mesmo prazo antes de cada renovação</span>}
                  </p>
                ) : (
                  <p className="text-xs text-neutral-500">Indique o aviso prévio para calcular a data limite de denúncia.</p>
                )}
              </div>
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="scope">
              Âmbito (scope) <span className="font-normal text-neutral-400">(opcional)</span>
            </label>
            <textarea id="scope" rows={3} {...inputProps("scope", "scope")} value={values.scope}
              onChange={(e) => set("scope", e.target.value)}
              placeholder="Propósito do contrato: o que está a ser contratado e para quê…" />
            <FieldError id="scope" message={fe("scope")} />
          </div>
        </div>
      </section>

      {/* ---------- Obrigações ---------- */}
      <section className={`card p-5 ${fe("obligations") ? "border-red-300" : ""}`}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-aia-dark">Obrigações *</h2>
            <p className="text-sm text-neutral-500">O que cada parte tem de fazer e até quando.</p>
          </div>
          <button type="button" className="btn btn-secondary"
            onClick={() => { set("obligations", [...values.obligations, emptyObligation()]); }}>
            + Adicionar obrigação
          </button>
        </div>
        {values.obligations.length === 0 ? (
          <div className={`border border-dashed p-6 text-center text-sm ${fe("obligations") ? "border-red-400 text-aia-red-strong" : "border-neutral-300 text-neutral-500"}`}>
            {fe("obligations") ?? "Ainda sem obrigações. Adicione pelo menos uma."}
          </div>
        ) : (
          <ol className="space-y-3">
            {values.obligations.map((o, i) => (
              <li key={o.key} className="border border-neutral-200 bg-neutral-50/60 p-4" data-testid="obligation-row">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm font-medium text-neutral-700">Obrigação {i + 1}</span>
                  <button type="button" className="text-sm text-aia-red-strong hover:underline" onClick={() => removeFrom("obligations", o.key)}>
                    Remover
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="label" htmlFor={`${o.key}-desc`}>Descrição *</label>
                    <textarea id={`${o.key}-desc`} rows={2} {...inputProps(`obligations.${i}.description`, `${o.key}-desc`)}
                      value={o.description} onChange={(e) => setObligation(o.key, { description: e.target.value })}
                      placeholder="Ex.: Entregar relatório de visibilidade da marca" />
                    <FieldError id={`${o.key}-desc`} message={fe(`obligations.${i}.description`)} />
                  </div>
                  <div>
                    <label className="label" htmlFor={`${o.key}-party`}>Quem cumpre *</label>
                    <select id={`${o.key}-party`} {...inputProps(`obligations.${i}.party`, `${o.key}-party`)} value={o.party}
                      onChange={(e) => setObligation(o.key, { party: e.target.value as ObligationParty })}>
                      <option value="PARKALGAR">{OUR_COMPANY}</option>
                      <option value="ENTIDADE">{entityName}</option>
                      <option value="AMBAS">Ambas as partes</option>
                    </select>
                    <FieldError id={`${o.key}-party`} message={fe(`obligations.${i}.party`)} />
                  </div>
                  {DueFields({ list: "obligations", index: i, item: o, onChange: (patch) => setObligation(o.key, patch) })}
                </div>
              </li>
            ))}
          </ol>
        )}
        <div className="mt-4">
          <label className="label" htmlFor="notes">
            Notas / outras condições <span className="font-normal text-neutral-400">(opcional)</span>
          </label>
          <textarea id="notes" rows={4} {...inputProps("notes", "notes")} value={values.notes}
            onChange={(e) => set("notes", e.target.value)} placeholder="Condições gerais, penalizações, observações…" />
          <FieldError id="notes" message={fe("notes")} />
        </div>
      </section>

      {/* ---------- Pagamentos ---------- */}
      <section className="card p-5" data-section="pagamentos">
        <SectionHeader id="pagamentos" title="Calendário de pagamentos" open={open.pagamentos} onToggle={() => toggle("pagamentos")}
          subtitle="Quem paga, quando e quanto."
          summary={plural(values.payments.length, "pagamento", "pagamentos")}
          action={
            <button type="button" className="btn btn-secondary"
              onClick={() => { openSections("pagamentos"); set("payments", [...values.payments, emptyPayment()]); }}>
              + Adicionar pagamento
            </button>
          } />
        {open.pagamentos && <div id="sec-pagamentos" className="mt-4">

        {values.payments.length === 0 ? (
          <p className="border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500">
            Sem pagamentos definidos.
          </p>
        ) : (
          <ol className="space-y-3">
            {values.payments.map((p, i) => {
              const parkalgarPays = p.direction === "PARKALGAR_PARA_ENTIDADE";
              const base = `payments.${i}`;
              return (
                <li key={p.key} className="border border-neutral-200 bg-neutral-50/60 p-4" data-testid="payment-row">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-sm font-medium text-neutral-700">
                      Pagamento {i + 1}
                      <span className={`ml-2 px-2 py-0.5 text-xs font-medium ${parkalgarPays ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>
                        {parkalgarPays ? "A pagar" : "A receber"}
                      </span>
                    </span>
                    <button type="button" className="text-sm text-aia-red-strong hover:underline" onClick={() => removeFrom("payments", p.key)}>
                      Remover
                    </button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label className="label" htmlFor={`${p.key}-from`}>De *</label>
                      <select id={`${p.key}-from`} className="input" value={p.direction}
                        onChange={(e) => setPayment(p.key, { direction: e.target.value as PaymentDirection })}>
                        <option value="PARKALGAR_PARA_ENTIDADE">{OUR_COMPANY}</option>
                        <option value="ENTIDADE_PARA_PARKALGAR">{entityName}</option>
                      </select>
                    </div>
                    <div>
                      <label className="label" htmlFor={`${p.key}-to`}>Para *</label>
                      <select id={`${p.key}-to`} className="input" value={p.direction}
                        onChange={(e) => setPayment(p.key, { direction: e.target.value as PaymentDirection })}>
                        <option value="ENTIDADE_PARA_PARKALGAR">{OUR_COMPANY}</option>
                        <option value="PARKALGAR_PARA_ENTIDADE">{entityName}</option>
                      </select>
                    </div>
                    {DueFields({ list: "payments", index: i, item: p, onChange: (patch) => setPayment(p.key, patch) })}
                    <div>
                      <span className="label">Montante em</span>
                      <div className="grid grid-cols-2 overflow-hidden border border-neutral-300 text-sm">
                        {(["VALOR", "PERCENTAGEM"] as const).map((m) => (
                          <button key={m} type="button" aria-pressed={p.mode === m}
                            onClick={() => { setPayment(p.key, { mode: m }); clearErrors(`${base}.amount`, `${base}.percentage`, `${base}.percentageBase`); }}
                            className={`px-2 py-2 font-medium ${p.mode === m ? "bg-aia-dark text-white" : "bg-white text-neutral-600 hover:bg-neutral-50"}`}>
                            {m === "VALOR" ? "Valor (€)" : "Percentagem"}
                          </button>
                        ))}
                      </div>
                    </div>
                    {p.mode === "VALOR" ? (
                      <div>
                        <label className="label" htmlFor={`${p.key}-amount`}>Valor (€) *</label>
                        <input id={`${p.key}-amount`} type="number" step="0.01" min="0.01" inputMode="decimal"
                          {...inputProps(`${base}.amount`, `${p.key}-amount`)} value={p.amount}
                          onChange={(e) => setPayment(p.key, { amount: e.target.value })} placeholder="0,00" />
                        <FieldError id={`${p.key}-amount`} message={fe(`${base}.amount`)} />
                      </div>
                    ) : (
                      <>
                        <div>
                          <label className="label" htmlFor={`${p.key}-pct`}>Percentagem (%) *</label>
                          <input id={`${p.key}-pct`} type="number" step="0.01" min="0.01" max="100" inputMode="decimal"
                            {...inputProps(`${base}.percentage`, `${p.key}-pct`)} value={p.percentage}
                            onChange={(e) => setPayment(p.key, { percentage: e.target.value })} placeholder="Ex.: 10" />
                          <FieldError id={`${p.key}-pct`} message={fe(`${base}.percentage`)} />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="label" htmlFor={`${p.key}-base`}>Percentagem de *</label>
                          <input id={`${p.key}-base`} {...inputProps(`${base}.percentageBase`, `${p.key}-base`)} value={p.percentageBase}
                            onChange={(e) => setPayment(p.key, { percentageBase: e.target.value })}
                            placeholder="Ex.: receita líquida de bilheteira" />
                          <FieldError id={`${p.key}-base`} message={fe(`${base}.percentageBase`)} />
                        </div>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        </div>}
      </section>

      {/* ---------- Outras datas ---------- */}
      <section className="card p-5" data-section="datas">
        <SectionHeader id="datas" title="Outras datas relevantes" open={open.datas} onToggle={() => toggle("datas")}
          subtitle="Renovações, rescisões antecipadas, prazos de aviso prévio, etc."
          summary={plural(values.dates.length, "data", "datas")}
          action={
            <button type="button" className="btn btn-secondary"
              onClick={() => { openSections("datas"); set("dates", [...values.dates, emptyDate()]); }}>
              + Adicionar data
            </button>
          } />
        {open.datas && <div id="sec-datas" className="mt-4">

        {values.dates.length === 0 ? (
          <p className="border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500">
            Sem outras datas registadas.
          </p>
        ) : (
          <ol className="space-y-3">
            {values.dates.map((d, i) => (
              <li key={d.key} className="border border-neutral-200 bg-neutral-50/60 p-4" data-testid="date-row">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm font-medium text-neutral-700">Data {i + 1}</span>
                  <button type="button" className="text-sm text-aia-red-strong hover:underline" onClick={() => removeFrom("dates", d.key)}>
                    Remover
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="label" htmlFor={`${d.key}-kind`}>Tipo *</label>
                    <select id={`${d.key}-kind`} className="input" value={d.kind}
                      onChange={(e) => setDate(d.key, { kind: e.target.value as DateKind })}>
                      {DATE_KINDS.map((k) => <option key={k} value={k}>{DATE_KIND_LABELS[k]}</option>)}
                    </select>
                  </div>
                  {d.kind === "OUTRA" && (
                    <div>
                      <label className="label" htmlFor={`${d.key}-label`}>Nome *</label>
                      <input id={`${d.key}-label`} {...inputProps(`dates.${i}.label`, `${d.key}-label`)} value={d.label}
                        onChange={(e) => setDate(d.key, { label: e.target.value })} placeholder="Ex.: Revisão de preços" />
                      <FieldError id={`${d.key}-label`} message={fe(`dates.${i}.label`)} />
                    </div>
                  )}
                  <div>
                    <label className="label" htmlFor={`${d.key}-date`}>Data *</label>
                    <input id={`${d.key}-date`} type="date" {...inputProps(`dates.${i}.date`, `${d.key}-date`)} value={d.date}
                      onChange={(e) => setDate(d.key, { date: e.target.value })} />
                    <FieldError id={`${d.key}-date`} message={fe(`dates.${i}.date`)} />
                  </div>
                  <div className={d.kind === "OUTRA" ? "sm:col-span-2 lg:col-span-1" : "sm:col-span-2"}>
                    <label className="label" htmlFor={`${d.key}-note`}>
                      Nota <span className="font-normal text-neutral-400">(opcional)</span>
                    </label>
                    <input id={`${d.key}-note`} className="input" value={d.note}
                      onChange={(e) => setDate(d.key, { note: e.target.value })}
                      placeholder="Ex.: renovação automática por 1 ano" />
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
        </div>}
      </section>

      {/* ---------- Documentos ---------- */}
      <section className="card p-5" data-section="documentos">
        <SectionHeader id="documentos" title="Documentos" open={open.documentos} onToggle={() => toggle("documentos")}
          subtitle="Links para o contrato, aditamentos, adendas… (no SharePoint: Partilhar → Copiar ligação)."
          summary={plural(values.documents.length, "documento", "documentos")}
          action={
            <button type="button" className="btn btn-secondary"
              onClick={() => {
                openSections("documentos");
                set("documents", [...values.documents, { key: newKey(), name: values.documents.length ? "" : "Contrato", url: "" }]);
              }}>
              + Adicionar documento
            </button>
          } />
        {open.documentos && <div id="sec-documentos" className="mt-4">
        {values.documents.length === 0 ? (
          <p className="border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500">
            Sem documentos associados.
          </p>
        ) : (
          <ol className="space-y-3">
            {values.documents.map((d, i) => (
              <li key={d.key} className="grid gap-3 border border-neutral-200 bg-neutral-50/60 p-4 sm:grid-cols-[1fr_2fr_auto] sm:items-start" data-testid="document-row">
                <div>
                  <label className="label" htmlFor={`${d.key}-name`}>Nome *</label>
                  <input id={`${d.key}-name`} maxLength={120} {...inputProps(`documents.${i}.name`, `${d.key}-name`)} value={d.name}
                    onChange={(e) => setDocument(d.key, { name: e.target.value })} placeholder="Ex.: Aditamento n.º 1" />
                  <FieldError id={`${d.key}-name`} message={fe(`documents.${i}.name`)} />
                </div>
                <div>
                  <label className="label" htmlFor={`${d.key}-url`}>Link *</label>
                  <input id={`${d.key}-url`} type="url" {...inputProps(`documents.${i}.url`, `${d.key}-url`)} value={d.url}
                    onChange={(e) => setDocument(d.key, { url: e.target.value })} placeholder="https://….sharepoint.com/…" />
                  <FieldError id={`${d.key}-url`} message={fe(`documents.${i}.url`)} />
                </div>
                <button type="button" className="text-sm text-aia-red-strong hover:underline sm:mt-8"
                  aria-label={`Remover documento ${i + 1}`} onClick={() => removeFrom("documents", d.key)}>
                  Remover
                </button>
              </li>
            ))}
          </ol>
        )}
        </div>}
      </section>

      {/* ---------- Acesso ---------- */}
      <section className="card p-5" data-section="acesso">
        <SectionHeader id="acesso" title="Acesso e responsável" open={open.acesso} onToggle={() => toggle("acesso")}
          subtitle="Quem pode ver o contrato e quem o gere." summary={accessSummary} />
        {open.acesso && <div id="sec-acesso" className="mt-4">
        <fieldset>
          <legend className="label">Visibilidade *</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {VISIBILITIES.map((v) => (
              <label key={v}
                className={`flex cursor-pointer items-start gap-3 border p-3 text-sm ${values.visibility === v ? "border-aia-dark bg-neutral-50 ring-1 ring-aia-dark" : "border-neutral-300 hover:bg-neutral-50"}`}>
                <input type="radio" name="visibility" value={v} checked={values.visibility === v}
                  onChange={() => { set("visibility", v); clearErrors("teamId"); }} className="mt-1" />
                <span>
                  <span className="block font-medium text-aia-dark">{VISIBILITY_LABELS[v]}</span>
                  <span className="block text-neutral-500">{VISIBILITY_HELP[v]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="mt-4 max-w-sm">
          <label className="label" htmlFor="teamId">
            Equipa {values.visibility === "RESTRITO" ? "*" : <span className="font-normal text-neutral-400">(opcional)</span>}
          </label>
          <select id="teamId" {...inputProps("teamId", "teamId")} value={values.teamId} onChange={(e) => set("teamId", e.target.value)}>
            <option value="">— Sem equipa —</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <FieldError id="teamId" message={fe("teamId")} />
          {teams.length === 0 && (
            <p className="mt-1 text-xs text-amber-700">Não pertence a nenhuma equipa. Peça a um administrador para o associar.</p>
          )}
        </div>
        <div className="mt-4 max-w-sm">
          <label className="label" htmlFor="responsibleId">
            Responsável interno <span className="font-normal text-neutral-400">(opcional)</span>
          </label>
          <select id="responsibleId" {...inputProps("responsibleId", "responsibleId")} value={values.responsibleId}
            onChange={(e) => set("responsibleId", e.target.value)}>
            <option value="">— Sem responsável —</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <FieldError id="responsibleId" message={fe("responsibleId")} />
          <p className="mt-1 text-xs text-neutral-500">Quem gere o contrato na {OUR_COMPANY}. Pode ver e editar o contrato.</p>
        </div>
        </div>}
      </section>

      <div className="flex justify-end gap-3">
        <Link href={cancelHref} className="btn btn-secondary">Cancelar</Link>
        <button type="submit" className="btn btn-primary" disabled={pending || !hydrated}>
          {pending ? "A guardar…" : contractId ? "Guardar alterações" : "Criar contrato"}
        </button>
      </div>
    </form>
  );
}
