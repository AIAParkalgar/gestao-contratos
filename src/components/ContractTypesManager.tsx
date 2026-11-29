"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { createContractType, deleteContractType, renameContractType } from "@/app/(app)/admin/tipos/actions";
import ErrorBox from "./ErrorBox";
import { useHydrated } from "@/lib/useHydrated";

type Row = { id: string; name: string; count: number };

export default function ContractTypesManager({ types }: { types: Row[] }) {
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();

  const run = (fn: () => Promise<{ errors?: string[]; ok?: boolean }>, after?: () => void) => {
    setErrors([]);
    startTransition(async () => {
      const res = await fn();
      if (res.errors) setErrors(res.errors);
      else after?.();
    });
  };

  return (
    <div className="max-w-2xl space-y-4">
      <ErrorBox errors={errors} />
      <form noValidate className="card flex flex-wrap items-end gap-3 p-4"
        onSubmit={(e) => { e.preventDefault(); run(() => createContractType({ name: newName }), () => setNewName("")); }}>
        <div className="min-w-60 flex-1">
          <label className="label" htmlFor="newType">Novo tipo</label>
          <input id="newType" className="input" maxLength={80} value={newName}
            onChange={(e) => setNewName(e.target.value)} placeholder="Ex.: Concessão de espaço" />
        </div>
        <button type="submit" className="btn btn-primary" disabled={pending || !hydrated}>Adicionar</button>
      </form>

      <div className="card">
        {types.length === 0 ? (
          <p className="p-6 text-center text-sm text-neutral-500">Ainda não existem tipos.</p>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {types.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm" data-testid="type-row">
                {editing === t.id ? (
                  <form noValidate className="flex flex-1 flex-wrap items-center gap-2"
                    onSubmit={(e) => { e.preventDefault(); run(() => renameContractType(t.id, { name: editName }), () => setEditing(null)); }}>
                    <input className="input max-w-xs" aria-label={`Novo nome para ${t.name}`} maxLength={80} autoFocus
                      value={editName} onChange={(e) => setEditName(e.target.value)} />
                    <button type="submit" className="btn btn-primary px-3 py-1.5" disabled={pending}>Guardar</button>
                    <button type="button" className="btn btn-secondary px-3 py-1.5" onClick={() => setEditing(null)}>Cancelar</button>
                  </form>
                ) : (
                  <>
                    <span className="min-w-0">
                      <span className="font-semibold text-aia-dark">{t.name}</span>
                      <span className="ml-2 text-xs text-neutral-500">
                        {t.count === 0 ? "sem contratos" : (
                          <Link href={`/contratos?q=${encodeURIComponent(t.name)}`} className="hover:underline">
                            {t.count} contrato{t.count === 1 ? "" : "s"}
                          </Link>
                        )}
                      </span>
                    </span>
                    <span className="flex gap-2">
                      <button type="button" className="btn btn-secondary px-3 py-1.5" disabled={!hydrated}
                        onClick={() => { setEditing(t.id); setEditName(t.name); setErrors([]); }}>
                        Renomear
                      </button>
                      <button type="button" className="btn btn-secondary px-3 py-1.5" disabled={pending || !hydrated || t.count > 0}
                        title={t.count > 0 ? "Em uso: não pode ser removido" : undefined}
                        onClick={() => { if (confirm(`Remover o tipo "${t.name}"?`)) run(() => deleteContractType(t.id)); }}>
                        Remover
                      </button>
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
