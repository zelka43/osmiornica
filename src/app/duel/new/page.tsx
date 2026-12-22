"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ChevronLeft } from "lucide-react";
import NavBar from "@/components/ui/NavBar";
import PlayerAvatar from "@/components/ui/PlayerAvatar";
import { getPlayers, saveMatch, setActiveMatch, saveLeague, getDuelRoundLimits } from "@/lib/store";
import { buildSchedule } from "@/lib/league";
import { createMatch, DEFAULT_DUEL_ROUND_LIMITS, type DuelRoundLimits } from "@/lib/matchEngine";
import type { Player, GameMode, League } from "@/types";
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

export default function NewDuelPage() {
  const router = useRouter();
  const [players, setPlayers] = useState<Player[]>([]);
  const [mounted, setMounted] = useState(false);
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
      const [p, r] = await Promise.all([getPlayers(), getDuelRoundLimits()]);
      setRoundLimits(r);
      setPlayers(p);
      setMounted(true);
    }
    load();
  }, []);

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
            <button onClick={() => router.back()} aria-label="Wróć" className="w-10 h-10 rounded-xl glass flex items-center justify-center">
              <ChevronLeft size={20} className="text-muted" />
            </button>
            <div className="flex-1">
              <h1 className="text-xl font-bold">Nowy pojedynek lub liga</h1>
            </div>
          </div>

          <div className="glass rounded-2xl p-4 space-y-5">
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
                  <p className="text-sm text-muted text-center py-4">Brak graczy. Dodaj ich w zakładce Gracze.</p>
                )}
              </div>
            </div>

            <div className="flex gap-3 pt-1">
              <button
                onClick={handleCreate}
                disabled={!canCreate || saving}
                className="flex-1 rounded-2xl p-3 font-bold bg-accent text-on-accent glow-green disabled:opacity-30 disabled:cursor-not-allowed"
              >
                {kind === "league" ? "Utwórz ligę" : "Start"}
              </button>
            </div>
          </div>
        </motion.div>
      </main>
      <NavBar />
    </div>
  );
}
