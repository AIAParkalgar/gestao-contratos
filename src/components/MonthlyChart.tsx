"use client";

import { useState } from "react";

// Cores das séries validadas (luminosidade, croma, daltonismo, contraste) com o validador de paletas:
// azul para "a receber", vermelho AIA para "a pagar".
export const SERIES = {
  in: { color: "#257de0", label: "A receber" },
  out: { color: "#f60000", label: "A pagar" },
} as const;

type Month = { label: string; name: string; inCents: number; outCents: number };

const eur = (cents: number) => new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(cents / 100);
const compact = (cents: number) =>
  `${new Intl.NumberFormat("pt-PT", { notation: "compact", maximumFractionDigits: 1 }).format(cents / 100)} €`;

/** Máximo "redondo" do eixo (1, 2, 2,5, 5 × 10^k) e 4 intervalos. */
function niceMax(v: number): number {
  if (v <= 0) return 100_00;
  const exp = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * exp >= v) return m * exp;
  return 10 * exp;
}

const W = 720;
const H = 260;
const PAD = { top: 12, right: 8, bottom: 28, left: 64 };
const BAR = 18; // ≤ 24px
const GAP = 2; // espaço entre as duas barras do mês

export default function MonthlyChart({ months, year }: { months: Month[]; year: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(...months.flatMap((m) => [m.inCents, m.outCents])));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const band = plotW / 12;
  const y = (cents: number) => PAD.top + plotH - (cents / max) * plotH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const totalIn = months.reduce((s, m) => s + m.inCents, 0);
  const totalOut = months.reduce((s, m) => s + m.outCents, 0);

  return (
    <div className="relative">
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-neutral-600" aria-hidden>
        {Object.values(SERIES).map((s) => (
          <span key={s.label} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img"
        aria-label={`Pagamentos por mês em ${year}: ${eur(totalIn)} a receber e ${eur(totalOut)} a pagar. Os valores de cada mês estão na tabela abaixo.`}
        onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="#e5e5e5" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(t)} textAnchor="end" dominantBaseline="middle" fontSize={11} fill="#737373">
              {compact(t)}
            </text>
          </g>
        ))}
        {months.map((m, i) => {
          const cx = PAD.left + band * i + band / 2;
          const x1 = cx - BAR - GAP / 2;
          const x2 = cx + GAP / 2;
          return (
            <g key={m.label} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
              tabIndex={0} aria-label={`${m.name}: ${eur(m.inCents)} a receber, ${eur(m.outCents)} a pagar`}
              className="outline-none">
              {/* área de hover maior do que as barras */}
              <rect x={PAD.left + band * i} y={PAD.top} width={band} height={plotH} fill={hover === i ? "#f5f5f5" : "transparent"} />
              {m.inCents > 0 && <rect x={x1} y={y(m.inCents)} width={BAR} height={y(0) - y(m.inCents)} fill={SERIES.in.color} />}
              {m.outCents > 0 && <rect x={x2} y={y(m.outCents)} width={BAR} height={y(0) - y(m.outCents)} fill={SERIES.out.color} />}
              <text x={cx} y={H - 8} textAnchor="middle" fontSize={11} fill={hover === i ? "#2b2b2b" : "#737373"}
                fontWeight={hover === i ? 700 : 400}>
                {m.label}
              </text>
            </g>
          );
        })}
        <line x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} stroke="#2b2b2b" strokeWidth={1} />
      </svg>
      {hover !== null && (
        <div role="status"
          className="pointer-events-none absolute top-8 z-10 min-w-44 border border-aia-light bg-white p-3 text-xs"
          style={{
            left: `${((PAD.left + band * hover + band / 2) / W) * 100}%`,
            transform: hover > 8 ? "translateX(calc(-100% - 12px))" : "translateX(12px)",
          }}>
          <p className="mb-1 font-bold tracking-[0.04em] text-aia-dark uppercase">{months[hover].name} {year}</p>
          {(["in", "out"] as const).map((k) => (
            <p key={k} className="flex items-center justify-between gap-4 text-neutral-700">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2" style={{ background: SERIES[k].color }} />
                {SERIES[k].label}
              </span>
              <span className="font-semibold tabular-nums">{eur(k === "in" ? months[hover].inCents : months[hover].outCents)}</span>
            </p>
          ))}
          <p className="mt-1 flex justify-between gap-4 border-t border-aia-light pt-1 text-neutral-700">
            <span>Saldo</span>
            <span className="font-semibold tabular-nums">{eur(months[hover].inCents - months[hover].outCents)}</span>
          </p>
        </div>
      )}
    </div>
  );
}
