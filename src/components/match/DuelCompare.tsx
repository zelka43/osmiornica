"use client";

import { computeDuelPlayerStats, dartsLabel, type DuelPlayerStats } from "@/lib/duelStats";
import type { Match } from "@/types";

interface Row {
  label: string;
  text: (s: DuelPlayerStats) => string;
  // Wartość do porównania; null = brak danych. Bez `value` wiersz nie wyróżnia lepszego.
  value?: (s: DuelPlayerStats) => number | null;
  lowerWins?: boolean;
}

const doublesPct = (s: DuelPlayerStats) =>
  s.doublesAttempted > 0 ? (s.doublesHit / s.doublesAttempted) * 100 : null;

const ROWS: Row[] = [
  { label: "Średnia", text: (s) => s.avg.toFixed(1), value: (s) => s.avg },
  { label: "Pierwsze 9", text: (s) => s.first9Avg.toFixed(1), value: (s) => s.first9Avg },
  {
    label: "Double",
    text: (s) => {
      const pct = doublesPct(s);
      return pct === null ? "—" : `${pct.toFixed(0)}% (${s.doublesHit}/${s.doublesAttempted})`;
    },
    value: doublesPct,
  },
  {
    label: "Najw. zamknięcie",
    text: (s) => (s.highestCheckout > 0 ? `${s.highestCheckout}` : "—"),
    value: (s) => s.highestCheckout,
  },
  {
    label: "Najszybszy leg",
    text: (s) => (s.bestLegDarts === null ? "—" : dartsLabel(s.bestLegDarts)),
    value: (s) => s.bestLegDarts,
    lowerWins: true,
  },
  { label: "Najw. tura", text: (s) => `${s.highestTurn}`, value: (s) => s.highestTurn },
  { label: "60+", text: (s) => `${s.sixtyPlus}`, value: (s) => s.sixtyPlus },
  { label: "100+", text: (s) => `${s.hundredPlus}`, value: (s) => s.hundredPlus },
  { label: "140+", text: (s) => `${s.oneFortyPlus}`, value: (s) => s.oneFortyPlus },
  { label: "180", text: (s) => `${s.oneEighties}`, value: (s) => s.oneEighties },
  { label: "Bust", text: (s) => `${s.busts}`, value: (s) => s.busts, lowerWins: true },
  { label: "Lotki", text: (s) => `${s.darts}` },
];

/** 1 = lepszy pierwszy, 2 = lepszy drugi, 0 = równo albo wiersz bez porównania */
function better(row: Row, a: DuelPlayerStats, b: DuelPlayerStats): 0 | 1 | 2 {
  if (!row.value) return 0;
  const va = row.value(a);
  const vb = row.value(b);
  if (va === vb) return 0;
  if (va === null) return vb ? 2 : 0;
  if (vb === null) return va ? 1 : 0;
  return va > vb !== !!row.lowerWins ? 1 : 2;
}

/**
 * Porównanie dwóch graczy z podanych legów (jeden leg, seria albo wszystkie wspólne mecze).
 * `playerIds` ustala strony, gdy kolejność graczy w legach się różni.
 */
export default function DuelCompare({ legs, playerIds }: { legs: Match[]; playerIds?: string[] }) {
  const first = legs[0];
  if (!first) return null;
  const ids = playerIds ?? first.playerIds;
  const [a, b] = ids.map((pid) => computeDuelPlayerStats(legs, pid));
  const nameOf = (pid: string) => first.playerNames[first.playerIds.indexOf(pid)];
  const cell = (isBetter: boolean) =>
    `py-2 font-mono text-sm whitespace-nowrap ${isBetter ? "font-bold text-accent-ink" : "text-muted"}`;

  return (
    <table className="w-full table-fixed">
      <thead>
        <tr className="text-sm">
          <th className="text-left pb-2 font-bold truncate">{nameOf(ids[0])}</th>
          <th className="w-[34%]">
            <span className="sr-only">Statystyka</span>
          </th>
          <th className="text-right pb-2 font-bold truncate">{nameOf(ids[1])}</th>
        </tr>
      </thead>
      <tbody>
        {ROWS.map((row) => {
          const win = better(row, a, b);
          return (
            <tr key={row.label} className="border-t border-border">
              <td className={`text-left ${cell(win === 1)}`}>{row.text(a)}</td>
              <th scope="row" className="py-2 text-center text-xs font-medium text-muted">
                {row.label}
              </th>
              <td className={`text-right ${cell(win === 2)}`}>{row.text(b)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
