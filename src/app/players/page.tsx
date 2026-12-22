"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Settings, Target } from "lucide-react";
import NavBar from "@/components/ui/NavBar";
import PlayerAvatar from "@/components/ui/PlayerAvatar";
import DartboardHeatmap from "@/components/ui/DartboardHeatmap";
import PeriodTitles from "@/components/players/PeriodTitles";
import Achievements from "@/components/players/Achievements";
import StatTile from "@/components/players/StatTile";
import { getPlayers } from "@/lib/store";
import { getCompletedDuelLegs } from "@/lib/matchCache";
import { computeDuelTable, groupDuels } from "@/lib/duel";
import {
  bestDuelAvg,
  computeDuelAchievements,
  computeDuelTitles,
  duelRivals,
  duelWinStreak,
  type Record3,
} from "@/lib/duelCards";
import { computeDuelPlayerStats, dartsLabel } from "@/lib/duelStats";
import { computeFavoriteDouble, computeHighestCheckout, computeT20T19Count } from "@/lib/statsCalculator";
import type { Match, Player } from "@/types";
import { PLAYER_COLORS } from "@/types";

const RING_BY_RANK: Record<number, string> = {
  1: "ring-4 ring-yellow-400",
  2: "ring-4 ring-gray-300",
  3: "ring-4 ring-amber-600",
};

const recordText = (r: Record3) => `${r.won}-${r.drawn}-${r.lost}`;

export default function PlayersPage() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [legs, setLegs] = useState<Match[]>([]);
  const [mounted, setMounted] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const [p, l] = await Promise.all([getPlayers(), getCompletedDuelLegs()]);
      setPlayers(p);
      setLegs(l);
      setSelectedId(p[0]?.id ?? null);
      setMounted(true);
    }
    load();
  }, []);

  const duels = useMemo(() => groupDuels(legs), [legs]);
  const table = useMemo(() => computeDuelTable(players, legs), [players, legs]);
  const titles = useMemo(() => computeDuelTitles(players, duels), [players, duels]);
  const achievements = useMemo(() => computeDuelAchievements(players, legs, titles), [players, legs, titles]);

  const placeOf = (id: string) => table.filter((r) => r.ranked).findIndex((r) => r.playerId === id) + 1;

  const card = useMemo(() => {
    const row = table.find((r) => r.playerId === selectedId);
    if (!row) return null;
    const id = row.playerId;
    const own = legs.filter((m) => m.playerIds.includes(id));
    const rivals = [...duelRivals(duels, id)].map(([rivalId, record]) => ({ rivalId, record }));
    return {
      row,
      stats: computeDuelPlayerStats(own, id),
      checkout: computeHighestCheckout(own, id, "duel"),
      favoriteDouble: computeFavoriteDouble(own, id, "duel"),
      t20t19: own.some((m) => m.turns.some((t) => t.playerId === id && t.darts.length > 0))
        ? computeT20T19Count(own, id, "duel")
        : null,
      streak: duelWinStreak(duels, id),
      bestAvg: bestDuelAvg(duels, id),
      nemesis: rivals.filter((r) => r.record.lost > 0).sort((a, b) => b.record.lost - a.record.lost)[0],
      victim: rivals.filter((r) => r.record.won > 0).sort((a, b) => b.record.won - a.record.won)[0],
    };
  }, [table, legs, duels, selectedId]);

  if (!mounted) {
    return (
      <div className="flex flex-col min-h-[100dvh]">
        <main className="flex-1 px-4 pt-6 pb-24">
          <div className="max-w-lg mx-auto space-y-4">
            <div className="skeleton h-8 w-40" />
            <div className="skeleton h-28 w-full rounded-2xl" />
            <div className="skeleton h-48 w-full rounded-2xl" />
          </div>
        </main>
        <NavBar />
      </div>
    );
  }

  const selected = players.find((p) => p.id === selectedId);
  if (!selected) {
    return (
      <div className="flex flex-col min-h-[100dvh]">
        <main className="flex-1 flex flex-col items-center justify-center px-4 pb-24">
          <Target size={40} className="text-muted mb-3 opacity-50" />
          <p className="text-muted text-sm">Brak graczy.</p>
          <Link href="/players/manage" className="mt-4 px-4 py-3 rounded-xl bg-accent/10 text-accent-ink text-sm font-medium">
            Dodaj graczy
          </Link>
        </main>
        <NavBar />
      </div>
    );
  }

  const place = placeOf(selected.id);
  const nameOf = (id: string) =>
    players.find((p) => p.id === id)?.displayName ??
    duels.map((d) => (d.p1Id === id ? d.p1Name : d.p2Id === id ? d.p2Name : null)).find(Boolean) ??
    "?";

  return (
    <div className="flex flex-col min-h-[100dvh]">
      <main className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        <div className="max-w-lg mx-auto space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl font-bold">Karty graczy</h1>
              <p className="text-sm text-muted">Pojedynki i ligi</p>
            </div>
            <Link
              href="/players/manage"
              aria-label="Zarządzaj graczami"
              className="w-11 h-11 rounded-xl glass flex items-center justify-center"
            >
              <Settings size={18} className="text-muted" />
            </Link>
          </div>

          <div className="flex flex-col items-center gap-3">
            <div className={`rounded-full ${RING_BY_RANK[place] ?? ""}`}>
              <PlayerAvatar
                avatarUrl={selected.avatarUrl}
                displayName={selected.displayName}
                colorIndex={players.indexOf(selected) % PLAYER_COLORS.length}
                size="xl"
              />
            </div>
            {place > 0 && <span className="text-sm font-semibold text-muted">{place}. miejsce w tabeli</span>}
            <div className="relative w-full max-w-xs">
              <select
                aria-label="Gracz"
                value={selected.id}
                onChange={(e) => setSelectedId(e.target.value)}
                className="w-full appearance-none bg-surface border border-foreground/10 rounded-xl px-4 py-3 pr-8 text-sm text-foreground focus:outline-none focus:border-accent-ink/30"
              >
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {{ 1: "🥇 ", 2: "🥈 ", 3: "🥉 " }[placeOf(p.id)] ?? ""}
                    {p.displayName}
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted text-xs">▼</span>
            </div>
          </div>

          {!card ? (
            <p className="glass rounded-2xl p-8 text-center text-sm text-muted">
              {selected.displayName} nie ma jeszcze rozegranych pojedynków.
            </p>
          ) : (
            <>
              <section className="glass rounded-2xl p-4 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <StatTile label="Mecze" value={card.row.duelsPlayed} />
                  <StatTile
                    label="W-R-P"
                    value={recordText({
                      won: card.row.duelsWon,
                      drawn: card.row.duelsDrawn,
                      lost: card.row.duelsPlayed - card.row.duelsWon - card.row.duelsDrawn,
                    })}
                    highlight
                  />
                  <StatTile label="Pkt na mecz" value={card.row.pointsPerMatch.toFixed(2)} />
                  <StatTile label="Najdł. seria" value={card.streak} />
                  <StatTile label="Średnia" value={card.row.avg.toFixed(1)} />
                  <StatTile label="Pierwsze 9" value={card.stats.first9Avg.toFixed(1)} />
                  <StatTile label="Najl. śr. w meczu" value={card.bestAvg > 0 ? card.bestAvg.toFixed(1) : "—"} />
                  <StatTile
                    label="Double"
                    value={card.stats.doublesAttempted > 0 ? `${card.row.doublesPct.toFixed(0)}%` : "—"}
                  />
                  <StatTile
                    label="Najw. zamknięcie"
                    value={
                      card.checkout.value > 0
                        ? `${card.checkout.value}${card.checkout.count > 1 ? ` (×${card.checkout.count})` : ""}`
                        : "—"
                    }
                  />
                  <StatTile
                    label="Najszybszy leg"
                    value={card.stats.bestLegDarts === null ? "—" : dartsLabel(card.stats.bestLegDarts)}
                  />
                  <StatTile label="Ulubiony double" value={card.favoriteDouble ?? "—"} />
                  <StatTile label="T20 i T19" value={card.t20t19 ?? "—"} />
                </div>
                <div className="grid grid-cols-4 gap-2">
                  <StatTile label="60+" value={card.stats.sixtyPlus} />
                  <StatTile label="100+" value={card.stats.hundredPlus} />
                  <StatTile label="140+" value={card.stats.oneFortyPlus} />
                  <StatTile label="180" value={card.stats.oneEighties} />
                </div>
              </section>

              {(card.nemesis || card.victim) && (
                <section className="glass rounded-2xl p-4 grid grid-cols-2 gap-4">
                  {[
                    { label: "Nemesis", rival: card.nemesis, color: "text-danger-ink" },
                    { label: "Ofiara", rival: card.victim, color: "text-accent-ink" },
                  ].map(({ label, rival, color }) => (
                    <div key={label} className="min-w-0">
                      <h2 className="text-xs text-muted">{label}</h2>
                      <p className="text-sm font-semibold truncate">{rival ? nameOf(rival.rivalId) : "Brak"}</p>
                      {rival && <p className={`font-mono text-sm ${color}`}>{recordText(rival.record)}</p>}
                    </div>
                  ))}
                </section>
              )}

              <section className="glass rounded-2xl p-4">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted mb-3">Heatmapa rzutów</h2>
                <DartboardHeatmap matches={legs} playerId={selected.id} />
              </section>

              <PeriodTitles titles={titles.get(selected.id)!} />
              <Achievements
                leaders={achievements}
                players={players}
                playerId={selected.id}
                labels={{ mostTonPlus: "Najwięcej tur od 100", bestAvg: "Najlepsza średnia w meczu", bestFirst9: "Najlepsze pierwsze 9", bestCheckoutPct: "Najlepszy % dubli", highestCheckout: "Najwyższe zamknięcie" }}
              />
            </>
          )}

          <Link href="/players/classic" className="block text-center py-3 text-sm font-semibold text-muted">
            Klasyczne karty (mecze rankingowe)
          </Link>
        </div>
      </main>
      <NavBar />
    </div>
  );
}
