import { describe, it, expect } from "vitest";
import { computeDuelPlayerStats, legRounds } from "./duelStats";
import { createMatch, applyQuickTurn, applyDetailedTurn } from "./matchEngine";
import type { Dart, Match } from "@/types";

const d = (segment: number, multiplier: 1 | 2 | 3): Dart => ({ segment, multiplier, score: segment * multiplier });
const T20 = d(20, 3);
const MISS = d(0, 1);

function newLeg(starter = 0): Match {
  return createMatch({
    id: "leg",
    createdAt: 1,
    gameMode: "301",
    startingScore: 301,
    playerIds: ["a", "b"],
    playerNames: ["A", "B"],
    matchType: "duel",
    duelId: "duel",
    legsTarget: 2,
    currentPlayerIndex: starter,
  });
}

function play(leg: Match, turns: Dart[][]): Match {
  return turns.reduce((m, darts, i) => applyDetailedTurn(m, darts, `t${i}`, 100 + i), leg);
}

// A: 180, 81, zamknięcie 40 pierwszą lotką (7 lotek). B: 60, 45.
const legWonByA = play(newLeg(), [
  [T20, T20, T20],
  [d(20, 1), d(20, 1), d(20, 1)],
  [T20, d(20, 1), d(1, 1)],
  [d(15, 1), d(15, 1), d(15, 1)],
  [d(20, 2)],
]);

describe("computeDuelPlayerStats", () => {
  it("jeden leg: średnie, zamknięcie, progi i double", () => {
    expect(legWonByA.winnerId).toBe("a");
    const a = computeDuelPlayerStats([legWonByA], "a");
    expect(a).toMatchObject({
      legsWon: 1,
      darts: 7,
      highestCheckout: 40,
      highestTurn: 180,
      oneEighties: 1,
      hundredPlus: 0,
      oneFortyPlus: 0,
      sixtyPlus: 1,
      doublesHit: 1,
      doublesAttempted: 1,
      bestLegDarts: 7,
    });
    expect(a.avg).toBeCloseTo((301 / 7) * 3);
    expect(a.first9Avg).toBeCloseTo((301 / 7) * 3);

    const b = computeDuelPlayerStats([legWonByA], "b");
    expect(b).toMatchObject({ legsWon: 0, darts: 6, highestCheckout: 0, sixtyPlus: 1, bestLegDarts: null });
    expect(b.avg).toBeCloseTo(52.5);
  });

  it("seria: średnia z sumy punktów i lotek, nie ze średnich legów", () => {
    const second = play(newLeg(1), [[MISS, MISS, MISS], [MISS, MISS, MISS]]);
    const a = computeDuelPlayerStats([legWonByA, second], "a");
    expect(a.darts).toBe(10);
    expect(a.avg).toBeCloseTo((301 / 10) * 3);
    expect(a.first9Avg).toBeCloseTo((301 / 10) * 3);
    expect(a.legsWon).toBe(1);
  });

  it("bust nie daje punktów ani progów", () => {
    const start = newLeg();
    start.scores.a = { ...start.scores.a, remaining: 50 };
    const a = computeDuelPlayerStats([play(start, [[T20]])], "a");
    expect(a).toMatchObject({ busts: 1, sixtyPlus: 0, highestTurn: 0, avg: 0 });
  });

  it("przedziały są rozłączne: 60+, 100+, 140+, 180", () => {
    const leg = [59, 60, 99, 100, 139, 140, 177, 180].reduce<Match>(
      (m, score, i) => applyQuickTurn(applyQuickTurn(m, score, false, 0, `a${i}`, i), 0, false, 0, `b${i}`, i),
      { ...newLeg(), scores: { a: { ...newLeg().scores.a, remaining: 2000 }, b: newLeg().scores.b } }
    );
    const a = computeDuelPlayerStats([leg], "a");
    expect(a).toMatchObject({ sixtyPlus: 2, hundredPlus: 2, oneFortyPlus: 2, oneEighties: 1 });
    // Zgodność z licznikami zapisanymi w legu (tonPlus = 100–179)
    expect(a.hundredPlus + a.oneFortyPlus).toBe(leg.scores.a.tonPlus);
    expect(a.oneEighties).toBe(leg.scores.a.oneEighties);
  });

  it("tryb szybki (bez lotek) liczy turę jako 3 lotki", () => {
    const leg = applyQuickTurn(newLeg(), 100, false, 0, "t", 1);
    const a = computeDuelPlayerStats([leg], "a");
    expect(a).toMatchObject({ darts: 3, hundredPlus: 1, avg: 100, first9Avg: 100 });
  });
});

describe("legRounds", () => {
  it("układa tury parami, brak ostatniej tury drugiego gracza = undefined", () => {
    const rounds = legRounds(legWonByA);
    expect(rounds).toHaveLength(3);
    expect(rounds[0].map((t) => t?.turnTotal)).toEqual([180, 60]);
    expect(rounds[2][1]).toBeUndefined();
  });

  it("kolumny trzymają się graczy, gdy zaczyna drugi", () => {
    const leg = play(newLeg(1), [[T20, MISS, MISS]]);
    expect(legRounds(leg)[0].map((t) => t?.turnTotal)).toEqual([undefined, 60]);
  });
});
