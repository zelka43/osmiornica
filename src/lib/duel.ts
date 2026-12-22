import type { GameMode, Match, Player } from "@/types";
import { isDrawnLeg } from "@/lib/matchEngine";
import { compareTiebreak, type TieStats } from "@/lib/statsCalculator";

export interface SeriesResult {
  wins: Record<string, number>;
  drawnLegs: number;
  legsPlayed: number;
  finished: boolean;
  winnerId: string | null; // null przy remisie lub w toku
  isDraw: boolean;
}

/**
 * Wynik serii „do N wygranych legów” z remisami: seria ma maks. 2N−1 legów.
 * Po nich (albo gdy ktoś ma N) jest rozstrzygnięta: więcej legów = zwycięzca, równo = remis.
 */
export function seriesResult(legs: Match[], playerIds: string[], target: number): SeriesResult {
  const wins: Record<string, number> = {};
  let drawnLegs = 0;
  let legsPlayed = 0;
  for (const leg of legs) {
    if (leg.status !== "completed") continue;
    legsPlayed++;
    if (leg.winnerId) wins[leg.winnerId] = (wins[leg.winnerId] ?? 0) + 1;
    else if (isDrawnLeg(leg)) drawnLegs++;
  }
  const [a, b] = playerIds;
  const wa = wins[a] ?? 0;
  const wb = wins[b] ?? 0;
  const finished = wa >= target || wb >= target || legsPlayed >= 2 * target - 1;
  const winnerId = !finished || wa === wb ? null : wa > wb ? a : b;
  return { wins, drawnLegs, legsPlayed, finished, winnerId, isDraw: finished && wa === wb };
}

export interface DuelSummary {
  duelId: string;
  p1Id: string;
  p2Id: string;
  p1Name: string;
  p2Name: string;
  w1: number;
  w2: number;
  gameMode: GameMode;
  target: number;
  lastLegId: string;
  winnerId: string | null; // null = w toku albo remis
  finished: boolean;
  isDraw: boolean;
  lastActivity: number;
  legs: Match[]; // od najstarszego
}

/** Grupuje legi pojedynków (matchType "duel") w serie wg duel_id. */
export function groupDuels(duelLegs: Match[]): DuelSummary[] {
  const byDuel = new Map<string, Match[]>();
  for (const leg of duelLegs) {
    if (!leg.duelId) continue;
    const list = byDuel.get(leg.duelId) ?? [];
    list.push(leg);
    byDuel.set(leg.duelId, list);
  }

  const out: DuelSummary[] = [];
  for (const [duelId, legs] of byDuel) {
    legs.sort((a, b) => a.createdAt - b.createdAt);
    const first = legs[0];
    const p1Id = first.playerIds[0];
    const p2Id = first.playerIds[1];
    if (!p1Id || !p2Id) continue;

    const target = Math.max(...legs.map((l) => l.legsTarget ?? 1));
    const result = seriesResult(legs, [p1Id, p2Id], target);
    const w1 = result.wins[p1Id] ?? 0;
    const w2 = result.wins[p2Id] ?? 0;

    out.push({
      duelId,
      p1Id,
      p2Id,
      p1Name: first.playerNames[0] ?? "?",
      p2Name: first.playerNames[1] ?? "?",
      w1,
      w2,
      gameMode: first.gameMode,
      target,
      lastLegId: legs[legs.length - 1].id,
      winnerId: result.winnerId,
      finished: result.finished,
      isDraw: result.isDraw,
      lastActivity: Math.max(...legs.map((l) => l.completedAt ?? l.createdAt)),
      legs,
    });
  }
  return out.sort((a, b) => b.lastActivity - a.lastActivity);
}

/** Od tylu rozegranych spotkań gracz dostaje miejsce w tabeli ogólnej. */
export const MIN_DUELS = 10;

export interface DuelTableRow {
  playerId: string;
  ranked: boolean; // ma dość spotkań na miejsce w tabeli
  points: number; // 3 za wygraną, 1 za remis
  pointsPerMatch: number;
  duelsWon: number;
  duelsDrawn: number;
  duelsPlayed: number;
  legsWon: number;
  legsLost: number;
  avg: number;
  doublesPct: number;
  tie: TieStats;
}

/**
 * Agregaty z wszystkich pojedynków (osobny zamknięty tryb). Kolejność: gracze z minimum spotkań,
 * punkty na mecz → bilans legów → `compareTiebreak`; pozostali tak samo, ale pod nimi.
 */
export function computeDuelTable(
  players: Player[],
  matches: Match[],
  minDuels = MIN_DUELS
): DuelTableRow[] {
  const duelLegs = matches.filter((m) => m.matchType === "duel");
  const summaries = groupDuels(duelLegs);

  interface Acc {
    duelsWon: number;
    duelsDrawn: number;
    duelsPlayed: number;
    legsWon: number;
    legsLost: number;
    darts: number;
    pts: number;
    dA: number;
    dH: number;
    tons: number;
    oneEighties: number;
  }
  const acc = new Map<string, Acc>();
  const ensure = (pid: string): Acc | undefined => {
    if (!players.some((p) => p.id === pid)) return undefined;
    let a = acc.get(pid);
    if (!a) {
      a = {
        duelsWon: 0,
        duelsDrawn: 0,
        duelsPlayed: 0,
        legsWon: 0,
        legsLost: 0,
        darts: 0,
        pts: 0,
        dA: 0,
        dH: 0,
        tons: 0,
        oneEighties: 0,
      };
      acc.set(pid, a);
    }
    return a;
  };

  for (const s of summaries) {
    if (!s.finished) continue;
    const a1 = ensure(s.p1Id);
    const a2 = ensure(s.p2Id);
    if (a1 && a2) {
      a1.duelsPlayed++;
      a2.duelsPlayed++;
      if (s.isDraw) {
        a1.duelsDrawn++;
        a2.duelsDrawn++;
      } else if (s.winnerId === s.p1Id) a1.duelsWon++;
      else if (s.winnerId === s.p2Id) a2.duelsWon++;
    }
  }

  for (const leg of duelLegs) {
    if (leg.status !== "completed") continue;
    for (const pid of leg.playerIds) {
      const a = ensure(pid);
      const st = leg.scores[pid];
      if (!a || !st) continue;
      // Remisowy leg (bez zwycięzcy) nie jest niczyją przegraną
      if (leg.winnerId === pid) a.legsWon++;
      else if (leg.winnerId) a.legsLost++;
      a.darts += st.dartsThrown;
      a.pts += st.pointsScored;
      a.dA += st.doublesAttempted;
      a.dH += st.doublesHit;
      a.tons += st.tonPlus;
      a.oneEighties += st.oneEighties;
    }
  }

  return [...acc.entries()]
    .map(([playerId, a]): DuelTableRow => ({
      playerId,
      ranked: a.duelsPlayed >= minDuels,
      points: a.duelsWon * 3 + a.duelsDrawn,
      pointsPerMatch: a.duelsPlayed > 0 ? (a.duelsWon * 3 + a.duelsDrawn) / a.duelsPlayed : 0,
      duelsWon: a.duelsWon,
      duelsDrawn: a.duelsDrawn,
      duelsPlayed: a.duelsPlayed,
      legsWon: a.legsWon,
      legsLost: a.legsLost,
      avg: a.darts > 0 ? (a.pts / a.darts) * 3 : 0,
      doublesPct: a.dA > 0 ? (a.dH / a.dA) * 100 : 0,
      tie: {
        matchesWon: a.duelsWon,
        totalPointsScored: a.pts,
        totalDartsThrown: a.darts,
        doublesHit: a.dH,
        doublesAttempted: a.dA,
        tonPlus: a.tons,
        oneEighties: a.oneEighties,
      },
    }))
    .sort(
      (x, y) =>
        Number(y.ranked) - Number(x.ranked) ||
        y.pointsPerMatch - x.pointsPerMatch ||
        (y.legsWon - y.legsLost) - (x.legsWon - x.legsLost) ||
        compareTiebreak(x.tie, y.tie)
    );
}
