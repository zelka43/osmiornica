import { describe, it, expect } from "vitest";
import { computeDuelTable, groupDuels } from "./duel";
import { bestDuelAvg, computeDuelAchievements, computeDuelTitles, duelRivals, duelWinStreak } from "./duelCards";
import { getPeriodRange } from "./statsCalculator";
import { createMatch } from "./matchEngine";
import type { Match, Player } from "@/types";

const players = ["a", "b", "c"].map((id) => ({ id, displayName: id.toUpperCase() }) as Player);

/** Seria: kolejni zwycięzcy legów (null = remis), punkty na 30 lotek domyślnie 300 */
function series(duelId: string, p1: string, p2: string, winners: (string | null)[], t: number, target = 1, pts = 300): Match[] {
  return winners.map((w, i) => {
    const m = createMatch({
      id: `${duelId}-${i}`,
      createdAt: t + i,
      gameMode: "301",
      startingScore: 301,
      playerIds: [p1, p2],
      playerNames: [p1, p2],
      matchType: "duel",
      duelId,
      legsTarget: target,
    });
    for (const pid of [p1, p2]) m.scores[pid] = { ...m.scores[pid], dartsThrown: 30, pointsScored: pts };
    return { ...m, status: "completed", winnerId: w, winnerName: w, completedAt: t + i };
  });
}
const many = (n: number, p1: string, p2: string, winner: string, t = 0) =>
  Array.from({ length: n }, (_, i) => series(`${p1}${p2}${winner}${t}-${i}`, p1, p2, [winner], t + i)).flat();

describe("tabela ogólna", () => {
  it("punkty na mecz przed sumą punktów, a poniżej 10 meczów na dole bez miejsca", () => {
    const legs = [
      ...many(5, "a", "b", "a", 0),
      ...many(10, "a", "b", "b", 100), // a: 15 meczów, 15 pkt; b: 15 meczów, 30 pkt
      ...many(9, "c", "x", "c", 200), // c: 9 meczów, 27 pkt (x spoza listy graczy)
    ];
    // rywal spoza listy: spotkania c nie liczą się do meczów
    expect(computeDuelTable(players, legs).find((r) => r.playerId === "c")?.duelsPlayed).toBe(0);

    const withC = [...many(12, "a", "b", "a", 0), ...many(9, "c", "a", "c", 500)];
    const t = computeDuelTable(players, withC);
    expect(t.map((r) => [r.playerId, r.ranked])).toEqual([["a", true], ["b", true], ["c", false]]);
    expect(t[2].pointsPerMatch).toBe(3);
    expect(computeDuelTable(players, [...withC, ...many(1, "c", "a", "c", 900)])[0].playerId).toBe("c");
  });
});

describe("karty z pojedynków", () => {
  it("mecz = seria: 2:1 to jedno zwycięstwo, niedokończona seria się nie liczy", () => {
    const legs = [
      ...series("d1", "a", "b", ["a", "b", "a"], 0, 2),
      ...series("d2", "b", "a", ["b"], 100, 2), // 1:0 do 2 — w toku
    ];
    expect(duelRivals(groupDuels(legs), "a").get("b")).toEqual({ won: 1, drawn: 0, lost: 0 });
    expect(duelRivals(groupDuels(legs), "b").get("a")).toEqual({ won: 0, drawn: 0, lost: 1 });
    expect(computeDuelTable(players, legs)[0]).toMatchObject({ playerId: "a", duelsPlayed: 1 });
  });

  it("remis przerywa serię zwycięstw", () => {
    const legs = [
      ...many(2, "a", "b", "a", 0),
      ...series("r", "a", "b", [null], 50),
      ...many(3, "b", "a", "a", 100),
    ];
    const duels = groupDuels(legs);
    expect(duelWinStreak(duels, "a")).toBe(3);
    expect(duelRivals(duels, "a").get("b")).toEqual({ won: 5, drawn: 1, lost: 0 });
  });

  it("najlepsza średnia liczona z całego spotkania", () => {
    const legs = [...series("x", "a", "b", ["a"], 0, 1, 450), ...series("y", "a", "b", ["b"], 10)];
    expect(bestDuelAvg(groupDuels(legs), "a")).toBeCloseTo(45);
  });

  it("tytuł tygodnia od 5 meczów i tylko za zakończony tydzień", () => {
    const last = getPeriodRange("weekly", -1).start + 1000;
    const current = getPeriodRange("weekly", 0).start + 1000;
    const legs = [...many(5, "a", "b", "a", last), ...many(4, "c", "a", "c", last + 100), ...many(9, "b", "a", "b", current)];
    const titles = computeDuelTitles(players, groupDuels(legs));
    expect(titles.get("a")!.weekly).toEqual({ gold: 1, silver: 0, bronze: 0 });
    expect(titles.get("b")!.weekly).toEqual({ gold: 0, silver: 1, bronze: 0 });
    expect(titles.get("c")!.weekly).toEqual({ gold: 0, silver: 0, bronze: 0 });
    expect(computeDuelAchievements(players, legs, titles).mostWeeklyTitles).toMatchObject({ leaderId: "a", value: 1 });
  });

  it("nie czyta statystyk rankingowych gracza", () => {
    const withRanked = players.map((p) => ({ ...p, stats: { matchesPlayed: 999, oneEighties: 99 } }) as Player);
    const a = computeDuelAchievements(withRanked, many(1, "a", "b", "a"), computeDuelTitles(withRanked, []));
    expect(a.mostMatches.value).toBe(1);
    expect(a.most180s.leaderId).toBeNull();
  });
});
