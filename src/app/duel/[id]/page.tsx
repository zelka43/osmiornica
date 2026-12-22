"use client";

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Trophy } from "lucide-react";
import NavBar from "@/components/ui/NavBar";
import PlayerAvatar from "@/components/ui/PlayerAvatar";
import DuelCompare from "@/components/match/DuelCompare";
import { getLeagues, getPlayers, getSeriesLegs } from "@/lib/store";
import { groupDuels } from "@/lib/duel";
import { dartsLabel, legRounds } from "@/lib/duelStats";
import { dartLabel } from "@/lib/dartLogic";
import type { League, Match, Player, Turn } from "@/types";
import { PLAYER_COLORS } from "@/types";

export default function DuelDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [legs, setLegs] = useState<Match[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [league, setLeague] = useState<League | null>(null);
  const [mounted, setMounted] = useState(false);
  const [legIdx, setLegIdx] = useState<number | null>(null); // null = całe spotkanie

  useEffect(() => {
    void (async () => {
      const [l, p, leagues] = await Promise.all([
        getSeriesLegs({ duelId: id }, { withTurns: true }),
        getPlayers(),
        getLeagues(),
      ]);
      setLegs(l);
      setPlayers(p);
      setLeague(leagues.find((x) => x.fixtures.some((f) => f.id === id)) ?? null);
      setMounted(true);
    })();
  }, [id]);

  if (!mounted) {
    return (
      <div className="flex flex-col min-h-[100dvh]">
        <main className="flex-1 px-4 pt-6 pb-24 space-y-4">
          <div className="skeleton h-8 w-48" />
          <div className="skeleton h-32 w-full" />
          <div className="skeleton h-80 w-full" />
        </main>
        <NavBar />
      </div>
    );
  }

  const [summary] = groupDuels(legs);
  if (!summary) {
    return (
      <div className="flex flex-col min-h-[100dvh] items-center justify-center px-6 text-center gap-4">
        <p className="text-muted">Nie udało się wczytać pojedynku. Mógł zostać usunięty albo nie ma internetu.</p>
        <button onClick={() => router.push("/duel")} className="glass rounded-2xl px-5 py-3 font-medium">
          Wróć do pojedynków
        </button>
      </div>
    );
  }

  const round = league?.fixtures.find((f) => f.id === id)?.round;
  const selectedLeg = legs.length === 1 ? legs[0] : legIdx === null ? null : legs[legIdx];
  const side = (pid: string, name: string, right = false) => {
    const idx = players.findIndex((p) => p.id === pid);
    return (
      <div className="flex-1 min-w-0 flex flex-col items-center gap-2 text-center">
        <PlayerAvatar
          avatarUrl={players[idx]?.avatarUrl}
          displayName={name}
          colorIndex={idx >= 0 ? idx % PLAYER_COLORS.length : right ? 1 : 0}
          size="lg"
        />
        <span className="w-full font-bold text-sm truncate">{name}</span>
        {summary.winnerId === pid && (
          <span className="flex items-center gap-1 text-xs font-bold text-warn-ink">
            <Trophy size={12} /> Wygrana
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col min-h-[100dvh]">
      <main className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="max-w-lg mx-auto space-y-5">
          <div className="flex items-center gap-3">
            <button
              onClick={() => (window.history.length > 1 ? router.back() : router.push("/duel"))}
              aria-label="Wróć"
              className="w-10 h-10 rounded-xl glass flex items-center justify-center"
            >
              <ChevronLeft size={20} className="text-muted" />
            </button>
            <div className="flex-1 min-w-0">
              <h1 className="text-xl font-bold">{league ? `Liga · kolejka ${round}` : "Pojedynek"}</h1>
              <p className="text-sm text-muted truncate">
                {legs[0].gameMode} · do {summary.target} ·{" "}
                {new Date(summary.lastActivity).toLocaleString("pl-PL", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </div>
          </div>

          {/* Wynik spotkania */}
          <div className="glass rounded-2xl p-5 flex items-start">
            {side(summary.p1Id, summary.p1Name)}
            <div className="shrink-0 px-2 pt-2 text-center">
              <p className="font-mono text-4xl font-bold">
                {summary.w1}:{summary.w2}
              </p>
              <p className="text-xs text-muted mt-1">{!summary.finished ? "w toku" : summary.isDraw ? "remis" : "legi"}</p>
            </div>
            {side(summary.p2Id, summary.p2Name, true)}
          </div>

          {/* Całość / poszczególne legi */}
          {legs.length > 1 && (
            <div className="flex gap-1.5 overflow-x-auto">
              {[null, ...legs.keys()].map((i) => (
                <button
                  key={i ?? "all"}
                  onClick={() => setLegIdx(i)}
                  aria-pressed={legIdx === i}
                  className={`flex-1 rounded-xl py-3 px-3 text-sm font-bold whitespace-nowrap transition-all ${
                    legIdx === i
                      ? "glass border border-accent-ink bg-accent/10 text-accent-ink drog:bg-accent drog:text-on-accent"
                      : "bg-surface border border-border text-muted"
                  }`}
                >
                  {i === null ? "Całość" : `Leg ${i + 1}`}
                </button>
              ))}
            </div>
          )}

          <section className="glass rounded-2xl p-4">
            <DuelCompare legs={selectedLeg ? [selectedLeg] : legs} />
          </section>

          {selectedLeg ? (
            <LegLog leg={selectedLeg} />
          ) : (
            <section className="glass rounded-2xl overflow-hidden">
              <h2 className="px-4 pt-3 pb-2 text-sm font-bold">Legi</h2>
              {legs.map((leg, i) => (
                <button
                  key={leg.id}
                  onClick={() => setLegIdx(i)}
                  className="w-full flex items-center gap-3 px-4 py-3 border-t border-border text-left"
                >
                  <span className="text-sm text-muted shrink-0">Leg {i + 1}</span>
                  <span className="flex-1 min-w-0 truncate font-medium">{leg.winnerName ?? legStatus(leg)}</span>
                  <span className="font-mono text-xs text-muted shrink-0">{legSummary(leg)}</span>
                  <ChevronRight size={16} className="text-muted shrink-0" />
                </button>
              ))}
            </section>
          )}
        </motion.div>
      </main>
      <NavBar />
    </div>
  );
}

function legStatus(leg: Match): string {
  return leg.status === "completed" ? "Remis" : "W toku";
}

/** „21 lotek · zam. 40” dla wygranego lega */
function legSummary(leg: Match): string {
  if (!leg.winnerId) return "";
  const checkout = leg.turns.find((t) => t.isCheckout);
  const darts = dartsLabel(leg.scores[leg.winnerId].dartsThrown);
  return checkout ? `${darts} · zam. ${checkout.turnTotal}` : darts;
}

/** Przebieg lega: tury obu graczy obok siebie, w środku numer rundy */
function LegLog({ leg }: { leg: Match }) {
  const starter = leg.playerNames[leg.playerIds.indexOf(leg.turns[0]?.playerId)];
  return (
    <section className="glass rounded-2xl overflow-hidden">
      <div className="px-4 pt-3 pb-2 flex items-baseline gap-2">
        <h2 className="text-sm font-bold shrink-0">Tura po turze</h2>
        {starter && <span className="flex-1 min-w-0 truncate text-right text-xs text-muted">zaczyna {starter}</span>}
      </div>
      <div className="grid grid-cols-[1fr_2rem_1fr] px-3 pb-2 text-xs text-muted">
        <span className="truncate">{leg.playerNames[0]}</span>
        <span />
        <span className="truncate text-right">{leg.playerNames[1]}</span>
      </div>
      {legRounds(leg).map(([a, b], i) => (
        <div key={i} className="grid grid-cols-[1fr_2rem_1fr] items-center px-3 py-2 border-t border-border">
          <TurnCell turn={a} />
          <span className="text-center font-mono text-xs text-muted">{i + 1}</span>
          <TurnCell turn={b} right />
        </div>
      ))}
    </section>
  );
}

function TurnCell({ turn, right = false }: { turn: Turn | undefined; right?: boolean }) {
  if (!turn) return <span />;
  const tone = turn.isBust ? "text-danger-ink" : turn.isCheckout ? "text-accent-ink" : "text-foreground";
  return (
    <div className={`min-w-0 ${right ? "text-right" : ""}`}>
      <div className={`flex items-baseline gap-2 font-mono ${right ? "flex-row-reverse" : ""}`}>
        <span className={`font-bold ${tone}`}>{turn.isBust ? "BUST" : turn.turnTotal}</span>
        <span className="text-xs text-muted">{turn.isCheckout ? "koniec" : `zostaje ${turn.remainingAfter}`}</span>
      </div>
      {turn.darts.length > 0 && (
        <p className="font-mono text-xs text-muted truncate">{turn.darts.map(dartLabel).join(" ")}</p>
      )}
    </div>
  );
}
