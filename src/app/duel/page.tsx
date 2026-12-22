"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Swords, ChevronRight, Trash2, ListOrdered, Plus } from "lucide-react";
import NavBar from "@/components/ui/NavBar";
import DuelRow from "@/components/match/DuelRow";
import { getMatches, setActiveMatch, deleteDuel, getActiveMatch, getLeagues } from "@/lib/store";
import { groupDuels } from "@/lib/duel";
import { leagueProgress } from "@/lib/league";
import type { Match, League } from "@/types";

const LEAGUES_SHOWN = 3;

export default function MatchesPage() {
  const [duelLegs, setDuelLegs] = useState<Match[]>([]);
  const [leagues, setLeagues] = useState<League[]>([]);
  const [mounted, setMounted] = useState(false);
  const [allLeagues, setAllLeagues] = useState(false);

  useEffect(() => {
    async function load() {
      const [m, l] = await Promise.all([getMatches({ withTurns: false }), getLeagues()]);
      setDuelLegs(m.filter((x) => x.matchType === "duel"));
      setLeagues(l);
      setMounted(true);
    }
    load();
  }, []);

  const duels = useMemo(() => groupDuels(duelLegs), [duelLegs]);
  const leagueFixtureIds = useMemo(() => new Set(leagues.flatMap((l) => l.fixtures.map((f) => f.id))), [leagues]);
  const leagueCards = useMemo(
    () =>
      leagues
        .map((league) => ({ league, ...leagueProgress(league, duelLegs) }))
        .sort((a, b) => Number(a.finished) - Number(b.finished)), // niedokończone na górze
    [leagues, duelLegs]
  );

  const handleDelete = async (duelId: string) => {
    if (!confirm("Usunąć pojedynek i wszystkie jego legi?")) return;
    // Wyczyść aktywny mecz, jeśli należy do tej serii
    const active = await getActiveMatch();
    if (active?.duelId === duelId) await setActiveMatch(null);
    await deleteDuel(duelId);
    setDuelLegs((prev) => prev.filter((m) => m.duelId !== duelId));
  };

  if (!mounted) {
    return (
      <div className="flex flex-col min-h-[100dvh]">
        <main className="flex-1 px-4 pt-6 pb-24">
          <div className="skeleton h-8 w-48 mb-6" />
          <div className="skeleton h-20 w-full mb-4" />
        </main>
        <NavBar />
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-[100dvh]">
      <main className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <div className="flex items-center justify-between gap-3 mb-6">
            <h1 className="text-xl font-bold">Mecze</h1>
            <Link
              href="/duel/new"
              className="flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold bg-accent text-on-accent"
            >
              <Plus size={16} /> Nowy
            </Link>
          </div>

          {leagueCards.length > 0 && (
            <div className="space-y-2 mb-6">
              <h2 className="text-xs font-bold text-muted uppercase tracking-widest mb-1">Ligi</h2>
              {(allLeagues ? leagueCards : leagueCards.slice(0, LEAGUES_SHOWN)).map(({ league, done, total, finished, leader }) => (
                <Link
                  key={league.id}
                  href={`/duel/league/${league.id}`}
                  className="glass rounded-2xl px-4 py-3 flex items-center gap-3"
                >
                  <ListOrdered size={20} className="text-accent-ink shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-sm truncate">{league.playerNames.join(", ")}</p>
                    <p className="text-xs text-muted">
                      {league.gameMode} · do {league.legsTarget} · {done}/{total} spotkań
                    </p>
                    {leader && (
                      <p className="text-xs text-muted truncate">
                        {finished ? "Mistrz" : "Prowadzi"} ({leader.points} pkt): {leader.name}
                      </p>
                    )}
                  </div>
                  {finished ? (
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-surface-light text-muted px-2 py-0.5 rounded-full">Koniec</span>
                  ) : (
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-warn/10 text-warn-ink px-2 py-0.5 rounded-full">W toku</span>
                  )}
                  <ChevronRight size={16} className="text-muted shrink-0" />
                </Link>
              ))}
              {!allLeagues && leagueCards.length > LEAGUES_SHOWN && (
                <button
                  onClick={() => setAllLeagues(true)}
                  className="w-full py-3 text-sm font-semibold text-accent-ink"
                >
                  Pokaż wszystkie ligi ({leagueCards.length})
                </button>
              )}
            </div>
          )}

          {duels.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-xs font-bold text-muted uppercase tracking-widest mb-1">
                Wszystkie spotkania ({duels.length})
              </h2>
              {duels.map((d) => {
                const inLeague = leagueFixtureIds.has(d.duelId);
                return (
                  <DuelRow
                    key={d.duelId}
                    duel={d}
                    inLeague={inLeague}
                    // Spotkania ligi nie usuwamy stąd: zniknąłby wynik z tabeli ligi
                    action={
                      !inLeague && (
                        <button
                          onClick={() => handleDelete(d.duelId)}
                          className="text-muted hover:text-danger-ink w-11 h-11 flex items-center justify-center shrink-0"
                          aria-label={`Usuń pojedynek ${d.p1Name} i ${d.p2Name}`}
                        >
                          <Trash2 size={16} />
                        </button>
                      )
                    }
                  />
                );
              })}
            </div>
          )}

          {duels.length === 0 && leagueCards.length === 0 && (
            <div className="glass rounded-2xl p-10 text-center">
              <Swords size={40} className="text-muted mx-auto mb-4 opacity-50" />
              <p className="text-muted text-sm">Brak meczów. Wyzwij kogoś albo załóż ligę!</p>
            </div>
          )}
        </motion.div>
      </main>
      <NavBar />
    </div>
  );
}
