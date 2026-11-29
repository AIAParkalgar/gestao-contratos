"use client";

import { useState, useTransition } from "react";
import { addContractNote, deleteContractNote } from "@/app/(app)/contratos/notesActions";
import { useHydrated } from "@/lib/useHydrated";

type Note = { id: string; userName: string; body: string; createdAt: string; canDelete: boolean };

const fmt = (iso: string) =>
  new Intl.DateTimeFormat("pt-PT", {
    timeZone: "Europe/Lisbon", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(new Date(iso));

export default function ContractNotes({ contractId, notes }: { contractId: string; notes: Note[] }) {
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();

  function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await addContractNote(contractId, body);
      if (res.error) setError(res.error);
      else setBody("");
    });
  }

  return (
    <section className="card overflow-hidden">
      <div className="px-5 pt-5 pb-3">
        <h2 className="text-base text-aia-dark">Notas internas</h2>
        <p className="text-sm text-neutral-500">Registo de contactos e decisões. Visível a quem vê o contrato.</p>
      </div>
      <form onSubmit={add} noValidate className="border-t border-aia-light px-5 py-4">
        <label className="label" htmlFor="new-note">Nova nota</label>
        <textarea id="new-note" rows={3} maxLength={5000}
          className={`input ${error ? "border-aia-red" : ""}`} aria-invalid={error ? true : undefined}
          aria-describedby={error ? "new-note-erro" : undefined}
          value={body} onChange={(e) => { setBody(e.target.value); setError(null); }}
          placeholder="Ex.: Reunião com a entidade; aceitaram adiar a entrega para 15/03." />
        {error && <p id="new-note-erro" className="mt-1 text-xs font-medium text-aia-red-strong">{error}</p>}
        <div className="mt-2 flex justify-end">
          <button type="submit" className="btn btn-primary" disabled={pending || !hydrated}>
            {pending ? "A guardar…" : "Adicionar nota"}
          </button>
        </div>
      </form>
      {notes.length === 0 ? (
        <p className="border-t border-aia-light px-5 py-4 text-sm text-neutral-500">Ainda sem notas.</p>
      ) : (
        <ul className="divide-y divide-neutral-100 border-t border-aia-light">
          {notes.map((n) => (
            <li key={n.id} className="px-5 py-3 text-sm" data-testid="contract-note">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="font-bold text-aia-dark">{n.userName}</strong>
                  <span className="text-neutral-500"> · {fmt(n.createdAt)}</span>
                </span>
                {n.canDelete && (
                  <button type="button" className="text-xs text-aia-red-strong hover:underline" disabled={pending || !hydrated}
                    onClick={() => {
                      if (!confirm("Apagar esta nota?")) return;
                      startTransition(async () => {
                        const res = await deleteContractNote(n.id);
                        if (res.error) setError(res.error);
                      });
                    }}>
                    Apagar
                  </button>
                )}
              </div>
              <p className="mt-1 whitespace-pre-wrap text-neutral-700">{n.body}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
