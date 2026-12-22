"use client";

import PlayerAvatar from "@/components/ui/PlayerAvatar";
import { PLAYER_COLORS, type Player } from "@/types";

export interface DuelTableEntry {
  playerId: string;
  points: number;
  pointsPerMatch?: number; // gdy podane, pokazywane przy nazwie (tabela ogólna sortuje po tym)
  played: number;
  won: number;
  drawn: number;
  lost: number;
  legsWon: number;
  legsLost: number;
  avg: number;
  doublesHit: number;
  doublesAttempted: number;
}

const HEADERS = ["Pkt", "M", "W-R-P", "Legi", "Śr", "Dbl%"];

/** Tabela pojedynków: ta sama dla ligi i dla wszystkich pojedynków. Kolejność wierszy ustala wywołujący. */
export default function DuelTable({
  rows,
  players,
  nameOf,
  numbered = true,
}: {
  rows: DuelTableEntry[];
  players: Player[];
  nameOf: (playerId: string) => string;
  numbered?: boolean;
}) {
  return (
    <table className="w-full text-sm table-fixed">
      <thead>
        <tr className="text-muted text-[11px]">
          {HEADERS.map((h) => (
            <th key={h} scope="col" className={`py-1 font-semibold ${h === "W-R-P" ? "w-[24%]" : ""}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      {rows.map((row, i) => {
        const colorIndex = Math.max(0, players.findIndex((p) => p.id === row.playerId)) % PLAYER_COLORS.length;
        const name = nameOf(row.playerId);
        return (
          // Nazwa w osobnym wierszu: na telefonie nie mieści się obok sześciu kolumn
          <tbody key={row.playerId} className="border-t border-border">
            <tr>
              <th scope="rowgroup" colSpan={HEADERS.length} className="pt-2.5 pb-1 font-normal">
                <div className="flex items-center gap-2 min-w-0">
                  {numbered && (
                    <span
                      className={`w-5 h-5 shrink-0 flex items-center justify-center font-mono font-bold ${
                        i === 0 ? "text-accent-ink drog:bg-foreground drog:text-accent" : "text-muted drog:bg-foreground drog:text-background"
                      }`}
                    >
                      {i + 1}
                    </span>
                  )}
                  <PlayerAvatar
                    avatarUrl={players.find((p) => p.id === row.playerId)?.avatarUrl}
                    displayName={name}
                    colorIndex={colorIndex}
                    size="sm"
                  />
                  <span className="truncate font-semibold">{name}</span>
                  {row.pointsPerMatch !== undefined && (
                    <span className="ml-auto shrink-0 text-xs text-muted">
                      <span className="font-mono text-sm font-bold text-foreground">{row.pointsPerMatch.toFixed(2)}</span> pkt/mecz
                    </span>
                  )}
                </div>
              </th>
            </tr>
            <tr className="text-center font-mono whitespace-nowrap">
              <td className="pb-2.5 font-bold text-accent-ink">{row.points}</td>
              <td className="pb-2.5">{row.played}</td>
              <td className="pb-2.5">
                {row.won}-{row.drawn}-{row.lost}
              </td>
              <td className="pb-2.5">
                {row.legsWon}:{row.legsLost}
              </td>
              <td className="pb-2.5">{row.avg > 0 ? row.avg.toFixed(1) : "—"}</td>
              <td className="pb-2.5">
                {row.doublesAttempted > 0 ? `${((row.doublesHit / row.doublesAttempted) * 100).toFixed(0)}%` : "—"}
              </td>
            </tr>
          </tbody>
        );
      })}
    </table>
  );
}
