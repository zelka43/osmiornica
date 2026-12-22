import type { Match, Turn } from "@/types";

// Szczegółowe statystyki spotkania (jeden leg albo cała seria). Czyste funkcje — bez Supabase.

export interface DuelPlayerStats {
  playerId: string;
  legsWon: number;
  avg: number;
  first9Avg: number;
  darts: number;
  doublesHit: number;
  doublesAttempted: number;
  highestCheckout: number; // 0 = brak zamknięcia
  highestTurn: number;
  // Rozłączne przedziały tur jak w statystykach PDC (tura 140 nie liczy się do 100+)
  sixtyPlus: number; // 60–99
  hundredPlus: number; // 100–139
  oneFortyPlus: number; // 140–179
  oneEighties: number;
  busts: number;
  bestLegDarts: number | null; // najmniej lotek w wygranym legu
}

/** 1 lotka, 22 lotki, 12 lotek */
export const dartsLabel = (n: number) =>
  `${n} ${n === 1 ? "lotka" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "lotki" : "lotek"}`;

const turnDarts = (t: Turn) => t.dartsCount ?? (t.darts.length > 0 ? t.darts.length : 3);

/** Statystyki gracza z podanych legów. Średnie z sumy punktów i lotek, nie ze średnich legów. */
export function computeDuelPlayerStats(legs: Match[], playerId: string): DuelPlayerStats {
  const out: DuelPlayerStats = {
    playerId,
    legsWon: 0,
    avg: 0,
    first9Avg: 0,
    darts: 0,
    doublesHit: 0,
    doublesAttempted: 0,
    highestCheckout: 0,
    highestTurn: 0,
    sixtyPlus: 0,
    hundredPlus: 0,
    oneFortyPlus: 0,
    oneEighties: 0,
    busts: 0,
    bestLegDarts: null,
  };
  let points = 0;
  let first9Points = 0;
  let first9Darts = 0;

  for (const leg of legs) {
    const st = leg.scores[playerId];
    if (!st) continue;
    points += st.pointsScored;
    out.darts += st.dartsThrown;
    out.doublesHit += st.doublesHit;
    out.doublesAttempted += st.doublesAttempted;
    if (leg.status === "completed" && leg.winnerId === playerId) {
      out.legsWon++;
      out.bestLegDarts = Math.min(out.bestLegDarts ?? Infinity, st.dartsThrown);
    }

    const turns = leg.turns.filter((t) => t.playerId === playerId);
    turns.forEach((t, i) => {
      const scored = t.isBust ? 0 : t.turnTotal;
      if (i < 3) {
        first9Points += scored;
        first9Darts += turnDarts(t);
      }
      if (t.isBust) out.busts++;
      if (scored === 180) out.oneEighties++;
      else if (scored >= 140) out.oneFortyPlus++;
      else if (scored >= 100) out.hundredPlus++;
      else if (scored >= 60) out.sixtyPlus++;
      out.highestTurn = Math.max(out.highestTurn, scored);
      if (t.isCheckout) out.highestCheckout = Math.max(out.highestCheckout, scored);
    });
  }

  out.avg = out.darts > 0 ? (points / out.darts) * 3 : 0;
  out.first9Avg = first9Darts > 0 ? (first9Points / first9Darts) * 3 : 0;
  return out;
}

/** Przebieg lega w rundach: n-ta tura jednego gracza obok n-tej tury drugiego. */
export function legRounds(leg: Match): (Turn | undefined)[][] {
  const perPlayer = leg.playerIds.map((pid) => leg.turns.filter((t) => t.playerId === pid));
  const rounds = Math.max(0, ...perPlayer.map((t) => t.length));
  return Array.from({ length: rounds }, (_, i) => perPlayer.map((turns) => turns[i]));
}
