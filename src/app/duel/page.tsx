"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Swords, ChevronLeft, ChevronRight, BarChart3, Trash2, ListOrdered } from "lucide-react";
import NavBar from "@/components/ui/NavBar";
import PlayerAvatar from "@/components/ui/PlayerAvatar";
import {
  getPlayers,
  getMatches,
  saveMatch,
  setActiveMatch,
  deleteDuel,
  getActiveMatch,
  getLeagues,
  saveLeague,
  getDuelRoundLimits,
} from "@/lib/store";
import { computeDuelTable, groupDuels } from "@/lib/duel";
import { buildSchedule, fixtureStates, computeLeagueTable } from "@/lib/league";
import { createMatch, DEFAULT_DUEL_ROUND_LIMITS, type DuelRoundLimits } from "@/lib/matchEngine";
import type { Player, Match, GameMode, League } from "@/types";
import { PLAYER_COLORS } from "@/types";
import { v4 as uuidv4 } from "uuid";

// Wrapper dla react-hooks/purity — znaczniki czasu powstają tylko w handlerach
const now = () => Date.now();

const SELECTED =
  "glass border border-accent-ink ring-1 ring-accent-ink bg-accent/10 text-accent-ink drog:bg-accent drog:text-on-accent";
const UNSELECTED = "bg-surface border border-border text-muted";

const LEAGUE_MAX_PLAYERS = 8;

// 1 leg, 3 legi, 5 legów (przy limicie 2N−1 tylko liczby nieparzyste)
const legsLabel = (n: number) => `${n} ${n === 1 ? "leg" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "legi" : "legów"}`;

type Kind = "duel" | "league";

export default function DuelPage() {
  const router = useRouter();
  const [players, setPlayers] = useState<Player[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [leagues, setLeagues] = useState<League[]>([]);
  const [mounted, setMounted] = useState(false);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);

  // Formularz tworzenia
  const [kind, setKind] = useState<Kind>("duel");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [gameMode, setGameMode] = useState<GameMode>("501");
  const [legsTarget, setLegsTarget] = useState(2);
  const [doubleRound, setDoubleRound] = useState(false);
  const [roundLimits, setRoundLimits] = useState<DuelRoundLimits>(DEFAULT_DUEL_ROUND_LIMITS);

  useEffect(() => {
    async function load() {
      const [p, m, l, r] = await Promise.all([
        getPlayers(),
        getMatches({ withTurns: false }),
        getLeagues(),
        getDuelRoundLimits(),
      ]);
      setRoundLimits(r);
      setPlayers(p);
      setMatches(m);
      setLeagues(l);
      setMounted(true);
    }
    load();
  }, []);

  const duelLegs = useMemo(() => matches.filter((m) => m.matchType === "duel"), [matches]);
  const duelTable = useMemo(() => computeDuelTable(players, matches), [players, matches]);

  // Spotkania lig pokazujemy w ich lidze, nie na liście pojedynczych pojedynków
  const leagueFixtureIds = useMemo(
    () => new Set(leagues.flatMap((l) => l.fixtures.map((f) => f.id))),
    [leagues]
  );
  const duelSummaries = useMemo(
    () => groupDuels(duelLegs).filter((s) => !leagueFixtureIds.has(s.duelId)),
    [duelLegs, leagueFixtureIds]
  );

  const leagueCards = useMemo(
    () =>
      leagues.map((league) => {
        const states = fixtureStates(league, duelLegs);
        const done = states.filter((s) => s.result.finished).length;
        const table = computeLeagueTable(league, states);
        const finished = done === states.length;
        const leader = table[0];
        const leaderName = leader ? league.playerNames[league.playerIds.indexOf(leader.playerId)] : null;
        return { league, done, total: states.length, finished, leaderName, leaderPoints: leader?.points ?? 0 };
      }),
    [leagues, duelLegs]
  );

  const maxPlayers = kind === "duel" ? 2 : LEAGUE_MAX_PLAYERS;
  const canCreate = kind === "duel" ? selectedIds.length === 2 : selectedIds.length >= 3;

  const togglePlayer = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= maxPlayers) return prev;
      return [...prev, id];
    });
  };

  const switchKind = (k: Kind) => {
    setKind(k);
    // 1 na 1 przyjmuje tylko dwóch — przytnij wybór
    if (k === "duel") setSelectedIds((prev) => prev.slice(0, 2));
  };

  const nameById = (id: string) => players.find((p) => p.id === id)?.displayName ?? "?";

  const handleCreate = async () => {
    if (!canCreate || saving) return;
    setSaving(true);
    if (kind === "duel") {
      const leg = createMatch({
        id: uuidv4(),
        createdAt: now(),
        gameMode,
        startingScore: parseInt(gameMode),
        playerIds: selectedIds,
        playerNames: selectedIds.map(nameById),
        matchType: "duel",
        duelId: uuidv4(),
        legsTarget,
        bullWinnerId: null,
      });
      await saveMatch(leg);
      await setActiveMatch(leg);
      router.push(`/match/${leg.id}`);
      return;
    }

    const league: League = {
      id: uuidv4(),
      gameMode,
      legsTarget,
      doubleRound,
      playerIds: selectedIds,
      playerNames: selectedIds.map(nameById),
      fixtures: buildSchedule(selectedIds, doubleRound, uuidv4),
      createdAt: now(),
    };
    if (!(await saveLeague(league))) {
      alert("Nie udało się utworzyć ligi — sprawdź połączenie z internetem.");
      setSaving(false);
      return;
    }
    router.push(`/duel/league/${league.id}`);
  };

  const handleDelete = async (duelId: string) => {
    if (!confirm("Usunąć pojedynek i wszystkie jego legi?")) return;
    // Wyczyść aktywny mecz, jeśli należy do tej serii
    const active = await getActiveMatch();
    if (active?.duelId === duelId) await setActiveMatch(null);
    await deleteDuel(duelId);
    setMatches((prev) => prev.filter((m) => m.duelId !== duelId));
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

  const fixtureCount = (n: number) => ((n * (n - 1)) / 2) * (doubleRound ? 2 : 1);

  return (
    <div className="flex flex-col min-h-[100dvh]">
      <main className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          {/* Header */}
          <div className="flex items-center gap-3 mb-6">
            <button onClick={() => router.push("/")} aria-label="Wróć" className="w-10 h-10 rounded-xl glass flex items-center justify-center">
              <ChevronLeft size={20} className="text-muted" />
            </button>
            <div className="w-10 h-10 rounded-xl bg-danger/10 flex items-center justify-center">
              <Swords className="text-danger-ink" size={20} />
            </div>
            <div className="flex-1">
              <h1 className="text-xl font-bold">Pojedynki</h1>
              <p className="text-sm text-muted">1 na 1 i mini-ligi · osobny tryb</p>
            </div>
          </div>

          {!creating && (
            <button
              onClick={() => setCreating(true)}
              className="w-full glass border border-accent-ink/30 rounded-2xl p-4 flex items-center gap-3 mb-6"
            >
              <Swords className="text-accent-ink" size={20} />
              <span className="font-bold">Nowy pojedynek lub liga</span>
              <ChevronRight size={18} className="text-muted ml-auto" />
            </button>
          )}

          {/* Formularz tworzenia */}
          {creating && (
            <div className="glass rounded-2xl p-4 mb-6 space-y-5">
              <div>
                <h2 className="text-xs font-bold text-muted uppercase tracking-wider mb-2">Rodzaj</h2>
                <div className="grid grid-cols-2 gap-3">
                  <button onClick={() => switchKind("duel")} className={`rounded-2xl p-3 text-center font-bold transition-all ${kind === "duel" ? SELECTED : UNSELECTED}`}>
                    1 na 1
                  </button>
                  <button onClick={() => switchKind("league")} className={`rounded-2xl p-3 text-center font-bold transition-all ${kind === "league" ? SELECTED : UNSELECTED}`}>
                    Liga 3+ graczy
                  </button>
                </div>
              </div>

              <div>
                <h2 className="text-xs font-bold text-muted uppercase tracking-wider mb-2">Tryb gry</h2>
                <div className="grid grid-cols-2 gap-3">
                  {(["501", "301"] as GameMode[]).map((mode) => (
                    <button
                      key={mode}
                      onClick={() => setGameMode(mode)}
                      className={`rounded-2xl p-3 text-center font-bold transition-all ${gameMode === mode ? SELECTED : UNSELECTED}`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h2 className="text-xs font-bold text-muted uppercase tracking-wider mb-2">
                  {kind === "league" ? "Każde spotkanie do ilu wygranych legów" : "Do ilu wygranych legów"} (max {legsLabel(legsTarget * 2 - 1)})
                </h2>
                <div className="grid grid-cols-6 gap-1.5">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <button
                      key={n}
                      onClick={() => setLegsTarget(n)}
                      className={`rounded-xl py-2 font-bold transition-all ${legsTarget === n ? SELECTED : UNSELECTED}`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              {kind === "league" && (
                <div>
                  <h2 className="text-xs font-bold text-muted uppercase tracking-wider mb-2">Każdy z każdym</h2>
                  <div className="grid grid-cols-2 gap-3">
                    <button onClick={() => setDoubleRound(false)} className={`rounded-2xl p-3 text-center font-bold transition-all ${!doubleRound ? SELECTED : UNSELECTED}`}>
                      Raz
                    </button>
                    <button onClick={() => setDoubleRound(true)} className={`rounded-2xl p-3 text-center font-bold transition-all ${doubleRound ? SELECTED : UNSELECTED}`}>
                      Dwa razy
                    </button>
                  </div>
                </div>
              )}

              <p className="text-xs text-muted">
                {roundLimits[gameMode] > 0
                  ? `Leg bez zamknięcia po ${roundLimits[gameMode]} turach każdego gracza kończy się remisem.`
                  : "Bez remisów — leg trwa do zamknięcia."}
                {kind === "league" && " W tabeli: 3 pkt za wygraną, 1 za remis."}
              </p>

              <div>
                <h2 className="text-xs font-bold text-muted uppercase tracking-wider mb-2">
                  Gracze ({selectedIds.length}/{kind === "duel" ? 2 : `3–${LEAGUE_MAX_PLAYERS}`})
                  {kind === "league" && selectedIds.length >= 3 && (
                    <span className="normal-case tracking-normal font-medium"> · {fixtureCount(selectedIds.length)} spotkań</span>
                  )}
                </h2>
                <div className="space-y-2">
                  {players.map((p) => {
                    const idx = selectedIds.indexOf(p.id);
                    const selected = idx >= 0;
                    const colorIndex = players.findIndex((x) => x.id === p.id) % PLAYER_COLORS.length;
                    return (
                      <button
                        key={p.id}
                        onClick={() => togglePlayer(p.id)}
                        aria-pressed={selected}
                        className={`w-full rounded-2xl p-3 flex items-center gap-3 transition-all ${
                          selected
                            ? "glass border border-accent-ink ring-1 ring-accent-ink bg-accent/10 drog:bg-accent drog:text-on-accent"
                            : "bg-surface border border-border"
                        }`}
                      >
                        <PlayerAvatar avatarUrl={p.avatarUrl} displayName={p.displayName} colorIndex={colorIndex} size="sm" />
                        <span className="font-medium flex-1 text-left">{p.displayName}</span>
                        {selected && (
                          <span className="w-6 h-6 rounded-full bg-accent text-on-accent text-xs font-bold flex items-center justify-center drog:bg-foreground drog:text-accent">
                            {idx + 1}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {players.length === 0 && (
                    <p className="text-sm text-muted text-center py-4">Brak graczy. Dodaj ich w zakładce Karty.</p>
                  )}
                </div>
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  onClick={() => { setCreating(false); setSelectedIds([]); }}
                  className="flex-1 glass rounded-2xl p-3 font-medium text-muted"
                >
                  Anuluj
                </button>
                <button
                  onClick={handleCreate}
                  disabled={!canCreate || saving}
                  className="flex-1 rounded-2xl p-3 font-bold bg-accent text-on-accent glow-green disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  {kind === "league" ? "Utwórz ligę" : "Start"}
                </button>
              </div>
            </div>
          )}

          {/* Ligi */}
          {!creating && leagueCards.length > 0 && (
            <div className="space-y-2 mb-6">
              <p className="text-xs font-bold text-muted uppercase tracking-widest mb-1">Ligi</p>
              {leagueCards.map(({ league, done, total, finished, leaderName, leaderPoints }) => (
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
                      {leaderName && done > 0 && ` · ${finished ? "mistrz" : "prowadzi"}: ${leaderName} (${leaderPoints} pkt)`}
                    </p>
                  </div>
                  {finished ? (
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-surface-light text-muted px-2 py-0.5 rounded-full">Koniec</span>
                  ) : (
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-warn/10 text-warn-ink px-2 py-0.5 rounded-full">W toku</span>
                  )}
                  <ChevronRight size={16} className="text-muted shrink-0" />
                </Link>
              ))}
            </div>
          )}

          {/* Tabela pojedynków */}
          {!creating && duelTable.length > 0 && (
            <div className="glass rounded-2xl p-4 mb-6">
              <div className="flex items-center gap-2 mb-3">
                <BarChart3 size={16} className="text-danger-ink" />
                <h2 className="text-sm font-bold">Tabela pojedynków</h2>
                <span className="text-[11px] text-muted ml-auto">3 pkt wygrana · 1 remis</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs min-w-[380px]">
                  <thead>
                    <tr className="text-muted uppercase tracking-wider text-[10px]">
                      <th className="text-left py-1 pr-2 font-semibold">Gracz</th>
                      <th className="text-center py-1 px-1 font-semibold">Pkt</th>
                      <th className="text-center py-1 px-1 font-semibold">M</th>
                      <th className="text-center py-1 px-1 font-semibold">W-R-P</th>
                      <th className="text-center py-1 px-1 font-semibold">Legi</th>
                      <th className="text-center py-1 px-1 font-semibold">Śr</th>
                      <th className="text-center py-1 pl-1 font-semibold">Dbl%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {duelTable.map((row, i) => {
                      const player = players.find((p) => p.id === row.playerId);
                      const colorIndex = players.findIndex((p) => p.id === row.playerId) % PLAYER_COLORS.length;
                      const lost = row.duelsPlayed - row.duelsWon - row.duelsDrawn;
                      return (
                        <tr key={row.playerId} className="border-t border-border/50">
                          <td className="py-2 pr-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`w-4 text-center font-mono font-bold shrink-0 ${i === 0 ? "text-warn-ink" : "text-muted"}`}>
                                {i + 1}
                              </span>
                              {player && (
                                <PlayerAvatar avatarUrl={player.avatarUrl} displayName={player.displayName} colorIndex={colorIndex} size="sm" />
                              )}
                              <span className="truncate max-w-[80px] font-medium">{player?.displayName ?? "?"}</span>
                            </div>
                          </td>
                          <td className="text-center py-2 px-1 font-mono font-bold text-accent-ink">{row.points}</td>
                          <td className="text-center py-2 px-1 font-mono text-muted">{row.duelsPlayed}</td>
                          <td className="text-center py-2 px-1 font-mono">{row.duelsWon}-{row.duelsDrawn}-{lost}</td>
                          <td className="text-center py-2 px-1 font-mono">{row.legsWon}–{row.legsLost}</td>
                          <td className="text-center py-2 px-1 font-mono">{row.legsWon + row.legsLost > 0 ? row.avg.toFixed(1) : "—"}</td>
                          <td className="text-center py-2 pl-1 font-mono">
                            {row.tie.doublesAttempted > 0 ? `${row.doublesPct.toFixed(0)}%` : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Pojedynki 1 na 1 */}
          {!creating && duelSummaries.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-muted uppercase tracking-widest mb-1">Pojedynki 1 na 1</p>
              {duelSummaries.slice(0, 10).map((s) => (
                <div key={s.duelId} className="glass rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
                  <Link href={`/duel/${s.duelId}`} className="min-w-0 flex-1">
                    <p className="font-mono font-bold text-sm truncate">
                      <span className={s.winnerId === s.p1Id ? "text-accent-ink" : ""}>{s.p1Name}</span>
                      {" — "}
                      <span className={s.winnerId === s.p2Id ? "text-accent-ink" : ""}>{s.p2Name}</span>
                    </p>
                    <p className="text-xs text-muted">
                      do {s.target} wygranych ·{" "}
                      {new Date(s.lastActivity).toLocaleDateString("pl-PL", { day: "numeric", month: "short" })} · szczegóły
                    </p>
                  </Link>
                  <div className="flex items-center gap-2 shrink-0">
                    {s.finished ? (
                      <span className="font-mono text-lg font-bold">
                        {s.isDraw && <span className="text-xs text-muted mr-1">remis</span>}
                        <span className={s.isDraw ? "" : "text-accent-ink"}>{Math.max(s.w1, s.w2)}</span>
                        <span className="text-muted">–{Math.min(s.w1, s.w2)}</span>
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold uppercase tracking-wider bg-warn/10 text-warn-ink px-2 py-0.5 rounded-full">
                        W toku
                      </span>
                    )}
                    <button onClick={() => handleDelete(s.duelId)} className="text-muted hover:text-danger-ink p-1" aria-label="Usuń pojedynek">
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {!creating && duelSummaries.length === 0 && leagueCards.length === 0 && (
            <div className="glass rounded-2xl p-10 text-center">
              <Swords size={40} className="text-muted mx-auto mb-4 opacity-50" />
              <p className="text-muted text-sm">Brak pojedynków. Wyzwij kogoś albo załóż ligę!</p>
            </div>
          )}
        </motion.div>
      </main>
      <NavBar />
    </div>
  );
}
