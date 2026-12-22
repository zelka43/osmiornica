"use client";

import { useState, useEffect, useMemo, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Play, Trophy, Trash2, ListOrdered } from "lucide-react";
import NavBar from "@/components/ui/NavBar";
import PlayerAvatar from "@/components/ui/PlayerAvatar";
import {
  getLeague,
  getMatches,
  getPlayers,
  saveMatch,
  setActiveMatch,
  getActiveMatch,
  deleteLeague,
} from "@/lib/store";
import { fixtureStates, nextFixture, computeLeagueTable, type FixtureState } from "@/lib/league";
import { createMatch, seriesStarterIndex } from "@/lib/matchEngine";
import type { League, Match, Player } from "@/types";
import { PLAYER_COLORS } from "@/types";
import { v4 as uuidv4 } from "uuid";

// Wrapper dla react-hooks/purity — znaczniki czasu powstają tylko w handlerach
const now = () => Date.now();

export default function LeaguePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [league, setLeague] = useState<League | null>(null);
  const [legs, setLegs] = useState<Match[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [mounted, setMounted] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const [l, m, p] = await Promise.all([
        getLeague(id),
        getMatches({ withTurns: false }),
        getPlayers(),
      ]);
      setLeague(l);
      if (l) {
        const ids = new Set(l.fixtures.map((f) => f.id));
        setLegs(m.filter((x) => x.duelId && ids.has(x.duelId)));
      }
      setPlayers(p);
      setMounted(true);
    })();
  }, [id]);

  const states = useMemo(() => (league ? fixtureStates(league, legs) : []), [league, legs]);
  const table = useMemo(() => (league ? computeLeagueTable(league, states) : []), [league, states]);
  const next = nextFixture(states);

  const nameOf = (pid: string) => (league ? league.playerNames[league.playerIds.indexOf(pid)] ?? "?" : "?");
  const avatarOf = (pid: string) => players.find((p) => p.id === pid)?.avatarUrl;
  const colorOf = (pid: string) => Math.max(0, players.findIndex((p) => p.id === pid)) % PLAYER_COLORS.length;

  // Gra po kolei: następne spotkanie — wznów trwający leg albo zacznij kolejny
  const playNext = async () => {
    if (!league || !next || busy) return;
    setBusy(true);
    const { fixture, legs: fixtureLegs } = next;
    const open = fixtureLegs.find((l) => l.status !== "completed");
    if (open) {
      await setActiveMatch(open);
      router.push(`/match/${open.id}`);
      return;
    }
    const bullWinner = fixtureLegs.find((l) => l.bullWinnerId)?.bullWinnerId ?? null;
    const ids = [fixture.p1Id, fixture.p2Id];
    const leg = createMatch({
      id: uuidv4(),
      createdAt: now(),
      gameMode: league.gameMode,
      startingScore: parseInt(league.gameMode),
      playerIds: ids,
      playerNames: ids.map(nameOf),
      matchType: "duel",
      duelId: fixture.id,
      legsTarget: league.legsTarget,
      bullWinnerId: bullWinner,
      currentPlayerIndex: seriesStarterIndex(fixtureLegs.length + 1, ids, bullWinner),
    });
    if (!(await saveMatch(leg))) {
      alert("Nie udało się rozpocząć meczu — sprawdź połączenie z internetem.");
      setBusy(false);
      return;
    }
    await setActiveMatch(leg);
    router.push(`/match/${leg.id}`);
  };

  const handleDelete = async () => {
    if (!league || !confirm("Usunąć ligę razem ze wszystkimi rozegranymi meczami?")) return;
    const active = await getActiveMatch();
    if (active?.duelId && league.fixtures.some((f) => f.id === active.duelId)) await setActiveMatch(null);
    if (await deleteLeague(league)) router.push("/duel");
    else alert("Nie udało się usunąć ligi.");
  };

  if (!mounted) {
    return (
      <div className="flex flex-col min-h-[100dvh]">
        <main className="flex-1 px-4 pt-6 pb-24 space-y-4">
          <div className="skeleton h-8 w-48" />
          <div className="skeleton h-40 w-full" />
          <div className="skeleton h-60 w-full" />
        </main>
        <NavBar />
      </div>
    );
  }

  if (!league) {
    return (
      <div className="flex flex-col min-h-[100dvh] items-center justify-center px-6 text-center gap-4">
        <p className="text-muted">Nie znaleziono ligi.</p>
        <button onClick={() => router.push("/duel")} className="glass rounded-2xl px-5 py-3 font-medium">
          Wróć do pojedynków
        </button>
      </div>
    );
  }

  const finished = !next;
  const done = states.filter((s) => s.result.finished).length;
  const rounds = [...new Set(league.fixtures.map((f) => f.round))];
  const champion = finished && table[0] ? table[0] : null;

  return (
    <div className="flex flex-col min-h-[100dvh]">
      <main className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="max-w-lg mx-auto space-y-5">
          <div className="flex items-center gap-3">
            <button onClick={() => router.push("/duel")} aria-label="Wróć" className="w-10 h-10 rounded-xl glass flex items-center justify-center">
              <ChevronLeft size={20} className="text-muted" />
            </button>
            <div className="flex-1 min-w-0">
              <h1 className="text-xl font-bold">Liga</h1>
              <p className="text-sm text-muted truncate">
                {league.gameMode} · do {league.legsTarget} {league.legsTarget === 1 ? "lega" : "legów"} ·{" "}
                {league.doubleRound ? "mecz i rewanż" : "każdy z każdym"} · {done}/{states.length}
              </p>
            </div>
            <button onClick={handleDelete} aria-label="Usuń ligę" className="w-10 h-10 rounded-xl flex items-center justify-center text-muted hover:text-danger-ink">
              <Trash2 size={18} />
            </button>
          </div>

          {/* Następny mecz albo mistrz */}
          {champion ? (
            <div className="glass rounded-2xl p-5 text-center border border-warn-ink/40 drog:bg-accent drog:text-on-accent drog:border-0">
              <Trophy size={32} className="text-warn-ink mx-auto mb-2 drog:text-on-accent" />
              <p className="text-xs uppercase tracking-widest text-muted drog:text-on-accent">Zwycięzca ligi</p>
              <p className="text-2xl font-bold mt-1">{nameOf(champion.playerId)}</p>
              <p className="text-sm text-muted drog:text-on-accent">{champion.points} pkt</p>
            </div>
          ) : (
            next && (
              <div className="rounded-2xl p-4 bg-card border border-accent-ink/45 shadow-[var(--shadow-raised)] drog:bg-accent drog:text-on-accent drog:border-0">
                <p className="text-xs uppercase tracking-widest text-muted drog:text-on-accent">
                  Następny mecz · kolejka {next.fixture.round}
                </p>
                <div className="flex items-center gap-3 mt-3">
                  <FixtureSide name={nameOf(next.fixture.p1Id)} avatar={avatarOf(next.fixture.p1Id)} color={colorOf(next.fixture.p1Id)} />
                  <span className="font-mono text-lg font-bold text-muted drog:text-on-accent">
                    {seriesScore(next)}
                  </span>
                  <FixtureSide name={nameOf(next.fixture.p2Id)} avatar={avatarOf(next.fixture.p2Id)} color={colorOf(next.fixture.p2Id)} right />
                </div>
                <button
                  onClick={playNext}
                  disabled={busy}
                  className="mt-4 w-full rounded-xl py-3 font-bold flex items-center justify-center gap-2 bg-accent text-on-accent glow-green disabled:opacity-40 drog:bg-foreground drog:text-accent"
                >
                  <Play size={18} />
                  {next.legs.some((l) => l.status !== "completed") ? "Wznów mecz" : next.legs.length > 0 ? "Następny leg" : "Graj"}
                </button>
              </div>
            )
          )}

          {/* Mini-tabela */}
          <section className="glass rounded-2xl p-4">
            <div className="flex items-center gap-2 mb-3">
              <ListOrdered size={16} className="text-accent-ink" />
              <h2 className="text-sm font-bold">Tabela</h2>
              <span className="text-[11px] text-muted ml-auto">3 pkt wygrana · 1 remis</span>
            </div>
            <div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-muted uppercase tracking-wider text-[10px]">
                    <th className="text-left py-1 pr-2 font-semibold">Gracz</th>
                    <th className="text-center py-1 px-1 font-semibold whitespace-nowrap">M</th>
                    <th className="text-center py-1 px-1 font-semibold whitespace-nowrap">W-R-P</th>
                    <th className="text-center py-1 px-1 font-semibold whitespace-nowrap">+/−</th>
                    <th className="text-center py-1 pl-1 font-semibold whitespace-nowrap">Pkt</th>
                  </tr>
                </thead>
                <tbody>
                  {table.map((row, i) => {
                    const diff = row.legsWon - row.legsLost;
                    return (
                      <tr key={row.playerId} className="border-t border-border">
                        <td className="py-2 pr-2 w-full max-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-6 h-6 shrink-0 flex items-center justify-center font-mono font-bold text-xs ${
                                i === 0 ? "text-accent-ink drog:bg-foreground drog:text-accent" : "text-muted drog:bg-foreground drog:text-background"
                              }`}
                            >
                              {i + 1}
                            </span>
                            <PlayerAvatar avatarUrl={avatarOf(row.playerId)} displayName={nameOf(row.playerId)} colorIndex={colorOf(row.playerId)} size="sm" />
                            <span className="truncate font-medium">{nameOf(row.playerId)}</span>
                          </div>
                        </td>
                        <td className="text-center py-2 px-1 font-mono text-muted">{row.played}</td>
                        <td className="text-center py-2 px-1 font-mono whitespace-nowrap">{row.won}-{row.drawn}-{row.lost}</td>
                        <td className="text-center py-2 px-1 font-mono text-muted whitespace-nowrap" title={`Legi ${row.legsWon}:${row.legsLost}`}>
                          {diff > 0 ? `+${diff}` : diff}
                        </td>
                        <td className="text-center py-2 pl-1 font-mono font-bold text-accent-ink">{row.points}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Terminarz */}
          <section className="space-y-3">
            <h2 className="text-xs font-bold text-muted uppercase tracking-widest">Terminarz</h2>
            {rounds.map((round) => (
              <div key={round} className="glass rounded-2xl overflow-hidden">
                <p className="px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-widest text-muted">Kolejka {round}</p>
                {states
                  .filter((s) => s.fixture.round === round)
                  .map((s) => {
                    const isNext = next?.fixture.id === s.fixture.id;
                    const { result, fixture } = s;
                    const rowClass = `flex items-center gap-3 px-4 py-2.5 border-t border-border ${
                      isNext ? "bg-accent/10 drog:bg-accent drog:text-on-accent" : ""
                    }`;
                    const row = (
                      <>
                        <span className={`flex-1 truncate text-right ${result.winnerId === fixture.p1Id ? "font-bold" : ""}`}>
                          {nameOf(fixture.p1Id)}
                        </span>
                        <span className="w-16 text-center font-mono font-bold shrink-0">
                          {result.finished || s.legs.length > 0 ? seriesScore(s) : "–"}
                        </span>
                        <span className={`flex-1 truncate ${result.winnerId === fixture.p2Id ? "font-bold" : ""}`}>
                          {nameOf(fixture.p2Id)}
                        </span>
                        <span className="w-14 flex items-center justify-end gap-1 text-[10px] font-bold uppercase tracking-wider shrink-0">
                          {result.isDraw ? (
                            <span className="text-muted drog:text-on-accent">remis</span>
                          ) : result.finished ? (
                            ""
                          ) : isNext ? (
                            <span className="text-accent-ink drog:text-on-accent">teraz</span>
                          ) : (
                            ""
                          )}
                          {s.legs.length > 0 && <ChevronRight size={14} className="text-muted drog:text-current" />}
                        </span>
                      </>
                    );
                    // Rozegrane spotkanie → szczegóły; nierozegrane nie ma czego pokazać
                    return s.legs.length > 0 ? (
                      <Link key={fixture.id} href={`/duel/${fixture.id}`} className={rowClass}>
                        {row}
                      </Link>
                    ) : (
                      <div key={fixture.id} className={rowClass}>
                        {row}
                      </div>
                    );
                  })}
              </div>
            ))}
          </section>
        </motion.div>
      </main>
      <NavBar />
    </div>
  );
}

function seriesScore(s: FixtureState): string {
  return `${s.result.wins[s.fixture.p1Id] ?? 0}:${s.result.wins[s.fixture.p2Id] ?? 0}`;
}

function FixtureSide({ name, avatar, color, right }: { name: string; avatar?: string | null; color: number; right?: boolean }) {
  return (
    <div className={`flex-1 min-w-0 flex items-center gap-2 ${right ? "flex-row-reverse text-right" : ""}`}>
      <PlayerAvatar avatarUrl={avatar} displayName={name} colorIndex={color} size="md" />
      <span className="font-bold truncate">{name}</span>
    </div>
  );
}
