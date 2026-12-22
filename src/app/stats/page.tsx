"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BarChart3, ChevronRight, History, IdCard, Swords } from "lucide-react";
import NavBar from "@/components/ui/NavBar";
import DuelTable from "@/components/match/DuelTable";
import { getMatches, getPlayers } from "@/lib/store";
import { computeDuelTable, MIN_DUELS } from "@/lib/duel";
import type { Match, Player } from "@/types";

const CLASSIC = [
  { href: "/stats/classic", icon: BarChart3, label: "Klasyczny ranking", desc: "Tylko mecze rankingowe" },
  { href: "/stats/h2h/classic", icon: Swords, label: "Klasyczne H2H", desc: "Bilans dwóch graczy, mecze rankingowe" },
  { href: "/players/classic", icon: IdCard, label: "Klasyczne karty", desc: "Medale i osiągnięcia z meczów rankingowych" },
  { href: "/match/history", icon: History, label: "Klasyczne mecze", desc: "Historia rankingowych i towarzyskich" },
];

export default function StatsPage() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    async function load() {
      const [p, m] = await Promise.all([getPlayers(), getMatches({ withTurns: false })]);
      setPlayers(p);
      setMatches(m);
      setMounted(true);
    }
    load();
  }, []);

  const rows = useMemo(
    () =>
      computeDuelTable(players, matches).map((r) => ({
        playerId: r.playerId,
        ranked: r.ranked,
        points: r.points,
        pointsPerMatch: r.pointsPerMatch,
        played: r.duelsPlayed,
        won: r.duelsWon,
        drawn: r.duelsDrawn,
        lost: r.duelsPlayed - r.duelsWon - r.duelsDrawn,
        legsWon: r.legsWon,
        legsLost: r.legsLost,
        avg: r.avg,
        doublesHit: r.tie.doublesHit,
        doublesAttempted: r.tie.doublesAttempted,
      })),
    [players, matches]
  );

  const ranked = rows.filter((r) => r.ranked);
  const rest = rows.filter((r) => !r.ranked);
  const nameOf = (id: string) => players.find((p) => p.id === id)?.displayName ?? "?";

  return (
    <div className="flex flex-col min-h-[100dvh]">
      <main className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        <h1 className="text-xl font-bold mb-6">Statystyki</h1>

        {!mounted ? (
          <div className="skeleton h-64 w-full rounded-2xl mb-8" />
        ) : (
          <section className="glass rounded-2xl p-4 mb-8">
            <h2 className="text-sm font-bold">Pojedynki i ligi</h2>
            <p className="text-xs text-muted mb-3">
              Kolejność według punktów na mecz. Wygrana 3 pkt, remis 1.
            </p>
            {ranked.length > 0 && <DuelTable rows={ranked} players={players} nameOf={nameOf} />}
            {rest.length > 0 && (
              <>
                <h3 className="text-xs font-semibold text-muted mt-5 mb-1">Bez miejsca: poniżej {MIN_DUELS} meczów</h3>
                <DuelTable rows={rest} players={players} nameOf={nameOf} numbered={false} />
              </>
            )}
            {rows.length === 0 && (
              <p className="text-sm text-muted text-center py-4">Brak rozegranych pojedynków.</p>
            )}
          </section>
        )}

        <Link href="/stats/h2h" className="glass rounded-2xl px-4 py-4 flex items-center gap-3 mb-8">
          <Swords size={20} className="text-accent-ink shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="font-bold">H2H</p>
            <p className="text-xs text-muted">Bilans dwóch graczy w pojedynkach i ligach</p>
          </div>
          <ChevronRight size={16} className="text-muted shrink-0" />
        </Link>

        <h2 className="text-xs font-bold text-muted uppercase tracking-widest mb-3">Klasyczne</h2>
        <div className="space-y-2">
          {CLASSIC.map(({ href, icon: Icon, label, desc }) => (
            <Link key={href} href={href} className="glass rounded-2xl px-4 py-3 flex items-center gap-3">
              <Icon size={20} className="text-muted shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm">{label}</p>
                <p className="text-xs text-muted">{desc}</p>
              </div>
              <ChevronRight size={16} className="text-muted shrink-0" />
            </Link>
          ))}
        </div>
      </main>
      <NavBar />
    </div>
  );
}
