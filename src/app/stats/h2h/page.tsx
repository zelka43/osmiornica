"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import NavBar from "@/components/ui/NavBar";
import BackLink from "@/components/ui/BackLink";
import PlayerAvatar from "@/components/ui/PlayerAvatar";
import DuelCompare from "@/components/match/DuelCompare";
import DuelRow from "@/components/match/DuelRow";
import { getLeagues, getPlayers } from "@/lib/store";
import { getCompletedDuelLegs } from "@/lib/matchCache";
import { groupDuels } from "@/lib/duel";
import { duelRivals } from "@/lib/duelCards";
import { getPeriodRange, type TimePeriod } from "@/lib/statsCalculator";
import type { League, Match, Player } from "@/types";
import { PLAYER_COLORS } from "@/types";

const PERIOD_LABELS: Record<TimePeriod, string> = {
  all: "Wszystko",
  yearly: "Rok",
  monthly: "Miesiąc",
  weekly: "Tydzień",
  daily: "Dzień",
};

export default function H2HPage() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [legs, setLegs] = useState<Match[]>([]);
  const [leagues, setLeagues] = useState<League[]>([]);
  const [mounted, setMounted] = useState(false);
  const [ids, setIds] = useState<[string, string]>(["", ""]);
  const [period, setPeriod] = useState<TimePeriod>("all");
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    async function load() {
      const [p, l, lg] = await Promise.all([getPlayers(), getCompletedDuelLegs(), getLeagues()]);
      setPlayers(p);
      setLegs(l);
      setLeagues(lg);
      setMounted(true);
    }
    load();
  }, []);

  const duels = useMemo(() => groupDuels(legs), [legs]);
  const leagueFixtureIds = useMemo(() => new Set(leagues.flatMap((l) => l.fixtures.map((f) => f.id))), [leagues]);

  const [p1Id, p2Id] = ids;
  const range = getPeriodRange(period, offset);
  const shared = duels.filter(
    (d) =>
      d.finished &&
      [d.p1Id, d.p2Id].includes(p1Id) &&
      [d.p1Id, d.p2Id].includes(p2Id) &&
      (period === "all" || (d.lastActivity >= range.start && d.lastActivity < range.end))
  );
  const record = duelRivals(shared, p1Id).get(p2Id);
  const sharedLegs = shared.flatMap((d) => d.legs);
  const legsWon = (id: string) => sharedLegs.filter((l) => l.winnerId === id).length;

  if (!mounted) {
    return (
      <div className="flex flex-col min-h-[100dvh]">
        <main className="flex-1 px-4 pt-6 pb-24">
          <div className="skeleton h-10 w-48 mx-auto mb-6" />
          <div className="skeleton h-14 w-full rounded-2xl" />
        </main>
        <NavBar />
      </div>
    );
  }

  const side = (id: string, wins: number, better: boolean) => {
    const player = players.find((p) => p.id === id);
    return (
      <div className="flex flex-col items-center gap-2 min-w-0">
        <PlayerAvatar
          avatarUrl={player?.avatarUrl}
          displayName={player?.displayName ?? "?"}
          colorIndex={Math.max(0, players.findIndex((p) => p.id === id)) % PLAYER_COLORS.length}
          size="lg"
        />
        <span className="text-sm font-semibold truncate max-w-full">{player?.displayName}</span>
        <span className={`text-4xl font-bold font-mono ${better ? "text-accent-ink" : ""}`}>{wins}</span>
        <span className="text-xs text-muted">wygrane</span>
      </div>
    );
  };

  return (
    <div className="flex flex-col min-h-[100dvh]">
      <main className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        <div className="max-w-lg mx-auto space-y-5">
          <div className="relative text-center pt-4 pb-2">
            <BackLink href="/stats" />
            <h1 className="text-xl font-bold">H2H</h1>
            <p className="text-sm text-muted">Pojedynki i ligi</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {([0, 1] as const).map((i) => (
              <div key={i} className="relative">
                <select
                  aria-label={`Gracz ${i + 1}`}
                  value={ids[i]}
                  onChange={(e) => setIds(i === 0 ? [e.target.value, p2Id] : [p1Id, e.target.value])}
                  className="w-full appearance-none bg-surface border border-foreground/10 rounded-xl pl-3 pr-8 py-3 text-sm font-medium text-foreground focus:outline-none focus:border-accent-ink/40"
                >
                  <option value="">Gracz {i + 1}</option>
                  {players
                    .filter((p) => p.id !== ids[1 - i])
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.displayName}
                      </option>
                    ))}
                </select>
                <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
              </div>
            ))}
          </div>

          {!p1Id || !p2Id ? (
            <p className="glass rounded-2xl p-8 text-center text-sm text-muted">Wybierz dwóch graczy.</p>
          ) : (
            <>
              <div className="flex gap-1 p-1 glass rounded-2xl">
                {(Object.keys(PERIOD_LABELS) as TimePeriod[]).map((p) => (
                  <button
                    key={p}
                    onClick={() => {
                      setPeriod(p);
                      setOffset(0);
                    }}
                    aria-pressed={period === p}
                    className={`flex-1 py-2.5 rounded-xl text-xs font-semibold border ${
                      period === p
                        ? "bg-accent/15 text-accent-ink border-accent-ink/30 drog:bg-accent drog:text-on-accent"
                        : "text-muted border-transparent"
                    }`}
                  >
                    {PERIOD_LABELS[p]}
                  </button>
                ))}
              </div>

              {period !== "all" && (
                <div className="flex items-center justify-center gap-3">
                  <button
                    onClick={() => setOffset(offset - 1)}
                    aria-label="Wcześniej"
                    className="w-11 h-11 rounded-xl glass flex items-center justify-center"
                  >
                    <ChevronLeft size={18} className="text-muted" />
                  </button>
                  <span className="text-sm font-medium min-w-[160px] text-center">{range.label}</span>
                  <button
                    onClick={() => setOffset(offset + 1)}
                    disabled={offset >= 0}
                    aria-label="Później"
                    className="w-11 h-11 rounded-xl glass flex items-center justify-center disabled:opacity-30"
                  >
                    <ChevronRight size={18} className="text-muted" />
                  </button>
                </div>
              )}

              {!record ? (
                <p className="glass rounded-2xl p-8 text-center text-sm text-muted">
                  Brak wspólnych meczów{period !== "all" && " w tym okresie"}.
                </p>
              ) : (
                <>
                  <section className="glass rounded-2xl p-5">
                    <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                      {side(p1Id, record.won, record.won > record.lost)}
                      <div className="flex flex-col items-center gap-2">
                        <span className="text-2xl font-bold font-mono text-muted">{record.drawn}</span>
                        <span className="text-xs text-muted">remisy</span>
                      </div>
                      {side(p2Id, record.lost, record.lost > record.won)}
                    </div>
                    <p className="text-center text-sm text-muted mt-4">
                      Mecze: {shared.length} · Legi {legsWon(p1Id)}:{legsWon(p2Id)}
                    </p>
                  </section>

                  <section className="glass rounded-2xl p-4">
                    <DuelCompare legs={sharedLegs} playerIds={ids} />
                  </section>

                  <section className="space-y-2">
                    <h2 className="text-sm font-semibold text-muted px-1">Wspólne mecze</h2>
                    {shared.map((d) => (
                      <DuelRow key={d.duelId} duel={d} inLeague={leagueFixtureIds.has(d.duelId)} />
                    ))}
                  </section>
                </>
              )}
            </>
          )}
        </div>
      </main>
      <NavBar />
    </div>
  );
}
