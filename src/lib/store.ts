import { Player, Match, H2HRecord, PlayerStats, Tournament, League, GameMode, emptyStats } from "@/types";
import { supabase } from "./supabase";
import { parseRoundLimit, type DuelRoundLimits } from "./matchEngine";
import { AUTODARTS_CHANNEL } from "./autodarts";
import { v4 as uuidv4 } from "uuid";

// ─── Players ───

export async function getPlayers(): Promise<Player[]> {
  const { data, error } = await supabase
    .from("players")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) {
    console.error("getPlayers error:", error);
    return [];
  }
  return (data ?? []).map(mapPlayer);
}

export async function addPlayer(name: string): Promise<Player | null> {
  const player: Player = {
    id: uuidv4(),
    displayName: name.trim(),
    avatarUrl: null,
    createdAt: Date.now(),
    stats: { ...emptyStats },
  };
  const { error } = await supabase.from("players").insert(toPlayerRow(player));
  if (error) {
    console.error("addPlayer error:", error);
    return null;
  }
  return player;
}

export async function removePlayer(id: string): Promise<boolean> {
  const { error } = await supabase.from("players").delete().eq("id", id);
  if (error) console.error("removePlayer error:", error);
  return !error;
}

export async function updatePlayer(player: Player): Promise<boolean> {
  const { error } = await supabase
    .from("players")
    .update(toPlayerRow(player))
    .eq("id", player.id);
  if (error) console.error("updatePlayer error:", error);
  return !error;
}

export async function getPlayerById(id: string): Promise<Player | undefined> {
  const { data, error } = await supabase
    .from("players")
    .select("*")
    .eq("id", id)
    .single();
  if (error || !data) return undefined;
  return mapPlayer(data);
}

// ─── Matches ───

// Kolumny meczu bez historii rzutów — do list (dashboard, historia, drabinki)
const MATCH_LIST_COLUMNS =
  "id, game_mode, starting_score, player_ids, player_names, status, current_player_index, scores, winner_id, winner_name, created_at, completed_at, match_type, tournament_id, duel_id, legs_target, bull_winner";

// PostgREST zwraca maks. 1000 wierszy na zapytanie — pobieramy stronami
const PAGE_SIZE = 1000;

async function fetchAllPages(
  label: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  page: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: unknown }>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any[] | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows: any[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) {
      console.error(`${label} error:`, error);
      return null;
    }
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

export async function getMatches(
  options?: { withTurns?: boolean }
): Promise<Match[]> {
  const withTurns = options?.withTurns ?? true;
  const rows = await fetchAllPages("getMatches", (from, to) =>
    supabase
      .from("matches")
      .select(withTurns ? "*" : MATCH_LIST_COLUMNS)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to)
  );
  return (rows ?? []).map(mapMatch);
}

/** Legi jednego turnieju lub jednej serii pojedynku (domyślnie bez historii rzutów). */
export async function getSeriesLegs(
  by: { tournamentId: string } | { duelId: string },
  options?: { withTurns?: boolean }
): Promise<Match[]> {
  const [column, value] =
    "tournamentId" in by ? ["tournament_id", by.tournamentId] : ["duel_id", by.duelId];
  const { data, error } = await supabase
    .from("matches")
    .select(options?.withTurns ? "*" : MATCH_LIST_COLUMNS)
    .eq(column, value)
    .order("created_at", { ascending: true });
  if (error) {
    console.error("getSeriesLegs error:", error);
    return [];
  }
  return (data ?? []).map(mapMatch);
}

/** Lekka lista ukończonych meczów (legów) jednego trybu: id + odcisk do walidacji cache. */
export async function getCompletedFingerprints(
  type: "ranked" | "duel"
): Promise<{ id: string; fingerprint: string }[] | null> {
  const rows = await fetchAllPages("getCompletedFingerprints", (from, to) =>
    supabase
      .from("matches")
      .select("id, completed_at, scores")
      .eq("status", "completed")
      // Stare wiersze mogą mieć match_type = null — traktujemy je jak ranked
      .or(type === "ranked" ? "match_type.eq.ranked,match_type.is.null" : "match_type.eq.duel")
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to)
  );
  if (!rows) return null;
  return rows.map((r) => ({
    id: r.id,
    fingerprint: `${r.completed_at}|${JSON.stringify(r.scores)}`,
  }));
}

/** Pełne mecze (z rzutami) o podanych id. */
export async function getMatchesByIds(ids: string[]): Promise<Match[] | null> {
  const out: Match[] = [];
  // Partie po 100 — długość URL
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase
      .from("matches")
      .select("*")
      .in("id", ids.slice(i, i + 100));
    if (error) {
      console.error("getMatchesByIds error:", error);
      return null;
    }
    out.push(...(data ?? []).map(mapMatch));
  }
  return out;
}


export async function saveMatch(match: Match): Promise<boolean> {
  const { error } = await supabase
    .from("matches")
    .upsert(toMatchRow(match), { onConflict: "id" });
  if (error) console.error("saveMatch error:", error);
  return !error;
}

export async function getMatchById(id: string): Promise<Match | undefined> {
  const { data, error } = await supabase
    .from("matches")
    .select("*")
    .eq("id", id)
    .single();
  if (error || !data) return undefined;
  return mapMatch(data);
}

export async function deleteMatch(id: string): Promise<boolean> {
  const { error } = await supabase.from("matches").delete().eq("id", id);
  if (error) console.error("deleteMatch error:", error);
  return !error;
}

export async function getActiveMatch(): Promise<Match | null> {
  const { data, error } = await supabase
    .from("app_state")
    .select("value")
    .eq("key", "active_match_id")
    .single();
  if (error || !data || data.value === null) return null;
  const matchId = data.value as string;
  if (!matchId) return null;
  const match = await getMatchById(matchId);
  return match ?? null;
}

export async function setActiveMatch(match: Match | null): Promise<void> {
  const { error } = await supabase
    .from("app_state")
    .upsert({ key: "active_match_id", value: match ? match.id : null });
  if (error) console.error("setActiveMatch error:", error);
}

// ─── Tournaments ───

export async function getTournaments(): Promise<Tournament[]> {
  const { data, error } = await supabase
    .from("tournaments")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) {
    console.error("getTournaments error:", error);
    return [];
  }
  return (data ?? []).map(mapTournament);
}

export async function getTournamentById(id: string): Promise<Tournament | undefined> {
  const { data, error } = await supabase
    .from("tournaments")
    .select("*")
    .eq("id", id)
    .single();
  if (error || !data) return undefined;
  return mapTournament(data);
}

export async function saveTournament(tournament: Tournament): Promise<boolean> {
  const { error } = await supabase
    .from("tournaments")
    .upsert(toTournamentRow(tournament), { onConflict: "id" });
  if (error) console.error("saveTournament error:", error);
  return !error;
}

export async function deleteTournament(id: string): Promise<boolean> {
  // Usuń legi powiązane z turniejem, potem sam turniej
  await supabase.from("matches").delete().eq("tournament_id", id);
  const { error } = await supabase.from("tournaments").delete().eq("id", id);
  if (error) console.error("deleteTournament error:", error);
  return !error;
}

export async function deleteDuel(duelId: string): Promise<boolean> {
  // Usuń wszystkie legi danej serii pojedynku
  const { error } = await supabase.from("matches").delete().eq("duel_id", duelId);
  if (error) console.error("deleteDuel error:", error);
  return !error;
}

// ─── Ligi pojedynków ───
// Definicja ligi (gracze, terminarz) w app_state pod kluczem "league:<id>" — bez migracji bazy.
// Legi spotkań to zwykłe mecze pojedynków z duel_id = id spotkania.

const LEAGUE_PREFIX = "league:";

export async function getLeagues(): Promise<League[]> {
  const { data, error } = await supabase
    .from("app_state")
    .select("value")
    .like("key", `${LEAGUE_PREFIX}%`);
  if (error) {
    console.error("getLeagues error:", error);
    return [];
  }
  return (data ?? [])
    .map((r) => r.value as League)
    .filter((l) => l && Array.isArray(l.fixtures))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function getLeague(id: string): Promise<League | null> {
  const { data, error } = await supabase
    .from("app_state")
    .select("value")
    .eq("key", LEAGUE_PREFIX + id)
    .maybeSingle();
  if (error) console.error("getLeague error:", error);
  return (data?.value as League | undefined) ?? null;
}

export async function saveLeague(league: League): Promise<boolean> {
  const { error } = await supabase
    .from("app_state")
    .upsert({ key: LEAGUE_PREFIX + league.id, value: league });
  if (error) console.error("saveLeague error:", error);
  return !error;
}

/** Usuwa ligę razem z legami wszystkich jej spotkań. */
export async function deleteLeague(league: League): Promise<boolean> {
  const { error: legsError } = await supabase
    .from("matches")
    .delete()
    .in("duel_id", league.fixtures.map((f) => f.id));
  if (legsError) {
    console.error("deleteLeague legs error:", legsError);
    return false;
  }
  const { error } = await supabase.from("app_state").delete().eq("key", LEAGUE_PREFIX + league.id);
  if (error) console.error("deleteLeague error:", error);
  return !error;
}

// ─── H2H ───

function getH2HKey(p1: string, p2: string): string {
  return [p1, p2].sort().join("_");
}

export async function getH2HRecords(): Promise<H2HRecord[]> {
  const { data, error } = await supabase.from("h2h_records").select("*");
  if (error) {
    console.error("getH2HRecords error:", error);
    return [];
  }
  return (data ?? []).map(mapH2H);
}

export async function getH2H(
  player1Id: string,
  player2Id: string
): Promise<H2HRecord | null> {
  const key = getH2HKey(player1Id, player2Id);
  const { data, error } = await supabase
    .from("h2h_records")
    .select("*")
    .eq("id", key)
    .single();
  if (error || !data) return null;
  return mapH2H(data);
}

export async function getMatchesBetweenPlayers(
  p1Id: string,
  p2Id: string
): Promise<Match[]> {
  const { data, error } = await supabase
    .from("matches")
    .select("*")
    .eq("status", "completed")
    .contains("player_ids", [p1Id])
    .contains("player_ids", [p2Id]);
  if (error) {
    console.error("getMatchesBetweenPlayers error:", error);
    return [];
  }
  return (data ?? []).map(mapMatch).filter((m) => (m.matchType ?? "ranked") === "ranked");
}

export async function updateH2H(
  winnerId: string,
  loserId: string
): Promise<void> {
  const key = getH2HKey(winnerId, loserId);
  const existing = await getH2H(winnerId, loserId);

  if (existing) {
    const updates: Partial<H2HRecord> = {
      totalMatches: existing.totalMatches + 1,
      lastPlayed: Date.now(),
      player1Wins:
        existing.player1Id === winnerId
          ? existing.player1Wins + 1
          : existing.player1Wins,
      player2Wins:
        existing.player2Id === winnerId
          ? existing.player2Wins + 1
          : existing.player2Wins,
    };
    const { error } = await supabase
      .from("h2h_records")
      .update({
        player1_wins: updates.player1Wins,
        player2_wins: updates.player2Wins,
        total_matches: updates.totalMatches,
        last_played: updates.lastPlayed,
      })
      .eq("id", key);
    if (error) console.error("updateH2H error:", error);
  } else {
    const [p1, p2] = [winnerId, loserId].sort();
    const record: H2HRecord = {
      id: key,
      player1Id: p1,
      player2Id: p2,
      player1Wins: p1 === winnerId ? 1 : 0,
      player2Wins: p2 === winnerId ? 1 : 0,
      totalMatches: 1,
      lastPlayed: Date.now(),
    };
    const { error } = await supabase
      .from("h2h_records")
      .insert(toH2HRow(record));
    if (error) console.error("updateH2H insert error:", error);
  }
}

// ─── Admin / Dev ───

export async function deleteMatchesSince(sinceTimestamp: number): Promise<void> {
  const { error } = await supabase
    .from("matches")
    .delete()
    .gte("created_at", sinceTimestamp);
  if (error) console.error("deleteMatchesSince error:", error);
}

export async function recalculateAllPlayerStats(): Promise<void> {
  const players = await getPlayers();
  // Statystyki liczone są wyłącznie z `scores` — historia rzutów niepotrzebna
  const matches = (await getMatches({ withTurns: false })).filter(
    (m) => m.status === "completed" && (m.matchType ?? "ranked") === "ranked"
  );

  for (const player of players) {
    const stats: PlayerStats = { ...emptyStats };

    for (const m of matches) {
      const state = m.scores[player.id];
      if (!state) continue;

      stats.matchesPlayed++;
      if (m.winnerId === player.id) stats.matchesWon++;
      stats.totalDartsThrown += state.dartsThrown;
      stats.totalPointsScored += state.pointsScored;
      stats.oneEighties += state.oneEighties;
      stats.tonPlus += state.tonPlus;
      stats.doublesAttempted += state.doublesAttempted;
      stats.doublesHit += state.doublesHit;

      const matchAvg =
        state.dartsThrown > 0
          ? (state.pointsScored / state.dartsThrown) * 3
          : 0;
      if (matchAvg > stats.bestThreeDartAvg) stats.bestThreeDartAvg = matchAvg;
    }

    await updatePlayer({ ...player, stats });
  }

  // Recalculate H2H records — tak samo jak finalizeMatch: zwycięzca vs każdy
  // przegrany (także w meczach 3–4 osobowych), goście pomijani
  await supabase.from("h2h_records").delete().neq("id", "");
  const h2hMap = new Map<string, H2HRecord>();
  for (const m of matches) {
    const winner = m.winnerId;
    if (!winner || winner.startsWith("guest_")) continue;
    for (const loser of m.playerIds) {
      if (loser === winner || loser.startsWith("guest_")) continue;
      const [p1, p2] = [winner, loser].sort();
      const key = `${p1}_${p2}`;
      const record: H2HRecord = h2hMap.get(key) ?? {
        id: key,
        player1Id: p1,
        player2Id: p2,
        player1Wins: 0,
        player2Wins: 0,
        totalMatches: 0,
        lastPlayed: 0,
      };
      record.totalMatches++;
      if (record.player1Id === winner) record.player1Wins++;
      else record.player2Wins++;
      record.lastPlayed = Math.max(record.lastPlayed, m.createdAt);
      h2hMap.set(key, record);
    }
  }
  if (h2hMap.size > 0) {
    const { error } = await supabase
      .from("h2h_records")
      .insert([...h2hMap.values()].map(toH2HRow));
    if (error) console.error("recalculate h2h insert error:", error);
  }
}

// Recalculate doublesAttempted/doublesHit from detailed-mode turn data.
// Only processes turns where darts array is filled (dart-by-dart mode).
// Returns number of matches that were updated.
export async function recalculateDoublesFromHistory(): Promise<number> {
  const isDoubleTerritory = (r: number) =>
    (r <= 40 && r % 2 === 0 && r > 0) || r === 50;

  const matches = (await getMatches()).filter((m) => m.status === "completed");
  let matchesFixed = 0;

  for (const match of matches) {
    const newScores = { ...match.scores };
    let changed = false;

    for (const playerId of match.playerIds) {
      const playerTurns = match.turns.filter(
        (t) => t.playerId === playerId && t.darts.length > 0
      );
      if (playerTurns.length === 0) continue;

      let doublesAttempted = 0;
      let doublesHit = 0;

      for (const turn of playerTurns) {
        // Reconstruct remaining before this turn
        const remainingBefore = turn.isBust
          ? turn.remainingAfter
          : turn.remainingAfter + turn.turnTotal;
        let r = remainingBefore;

        for (const dart of turn.darts) {
          if (isDoubleTerritory(r)) {
            doublesAttempted++;
            if (r - dart.score === 0 && dart.multiplier === 2) doublesHit++;
          }
          r -= dart.score;
          if (r <= 0) break;
        }
      }

      if (
        newScores[playerId] &&
        (newScores[playerId].doublesAttempted !== doublesAttempted ||
          newScores[playerId].doublesHit !== doublesHit)
      ) {
        newScores[playerId] = {
          ...newScores[playerId],
          doublesAttempted,
          doublesHit,
        };
        changed = true;
      }
    }

    if (changed) {
      await saveMatch({ ...match, scores: newScores });
      matchesFixed++;
    }
  }

  // Re-aggregate player stats from corrected match data
  await recalculateAllPlayerStats();
  return matchesFixed;
}

export async function clearAllData(): Promise<void> {
  await supabase.from("matches").delete().neq("id", "");
  await supabase.from("tournaments").delete().neq("id", "");
  await supabase.from("players").delete().neq("id", "");
  await supabase.from("h2h_records").delete().neq("id", "");
  await supabase.from("app_state").delete().like("key", `${LEAGUE_PREFIX}%`);
  await supabase
    .from("app_state")
    .update({ value: null })
    .eq("key", "active_match_id");
}

interface BackupData {
  players?: Player[];
  matches?: Match[];
  h2h?: H2HRecord[];
  tournaments?: Tournament[];
  leagues?: League[];
  activeMatch?: Match | null;
}

export async function exportAllData(): Promise<string> {
  const [players, matches, h2h, tournaments, leagues, activeMatch] = await Promise.all([
    getPlayers(),
    getMatches(),
    getH2HRecords(),
    getTournaments(),
    getLeagues(),
    getActiveMatch(),
  ]);
  const data: BackupData = { players, matches, h2h, tournaments, leagues, activeMatch };
  return JSON.stringify(data);
}

// Wstawia wiersze partiami; rzuca błąd przy pierwszej nieudanej partii
async function insertInChunks(table: string, rows: object[]): Promise<void> {
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await supabase.from(table).insert(rows.slice(i, i + 200));
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}

async function writeBackup(data: BackupData): Promise<void> {
  await insertInChunks("players", (data.players ?? []).map(toPlayerRow));
  await insertInChunks("matches", (data.matches ?? []).map(toMatchRow));
  await insertInChunks("h2h_records", (data.h2h ?? []).map(toH2HRow));
  await insertInChunks("tournaments", (data.tournaments ?? []).map(toTournamentRow));
  await insertInChunks(
    "app_state",
    (data.leagues ?? []).map((l) => ({ key: LEAGUE_PREFIX + l.id, value: l }))
  );
  if (data.activeMatch) await setActiveMatch(data.activeMatch);
}

export async function importAllData(json: string): Promise<void> {
  // Waliduj CAŁE dane zanim cokolwiek usuniemy z bazy
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("Plik nie zawiera poprawnego JSON-a");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Nieprawidłowa struktura pliku");
  }
  const data = parsed as BackupData;
  for (const [key, value] of [
    ["players", data.players],
    ["matches", data.matches],
    ["h2h", data.h2h],
    ["tournaments", data.tournaments],
    ["leagues", data.leagues],
  ] as const) {
    if (value === undefined) continue;
    if (!Array.isArray(value)) {
      throw new Error(`Pole "${key}" powinno być tablicą`);
    }
    if (value.some((r) => !r || typeof r.id !== "string")) {
      throw new Error(`Nieprawidłowe rekordy w polu "${key}"`);
    }
  }

  // Kopia bieżących danych — przywracana, gdy zapis importu się nie powiedzie
  const current = JSON.parse(await exportAllData()) as BackupData;

  await clearAllData();
  try {
    await writeBackup(data);
  } catch (importError) {
    console.error("importAllData error, restoring previous data:", importError);
    await clearAllData();
    try {
      await writeBackup(current);
    } catch (restoreError) {
      console.error("importAllData restore error:", restoreError);
      throw new Error(
        "Import nie powiódł się i nie udało się przywrócić poprzednich danych — wgraj ostatni backup."
      );
    }
    throw new Error(
      `Import nie powiódł się (${(importError as Error).message}). Przywrócono poprzednie dane.`
    );
  }
}

// ─── App Settings ───

export async function getAppSetting(key: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("app_state")
    .select("value")
    .eq("key", key)
    .maybeSingle(); // brak klucza = null, bez błędu 406
  if (error || !data) return null;
  return data.value as string | null;
}

export async function setAppSetting(key: string, value: string): Promise<boolean> {
  const { error } = await supabase
    .from("app_state")
    .upsert({ key, value });
  if (error) console.error("setAppSetting error:", error);
  return !error;
}

// Limit tur do remisu w pojedynkach — klucze app_state "duel_max_rounds_301" / "_501"
const duelRoundsKey = (mode: GameMode) => `duel_max_rounds_${mode}`;

export async function getDuelRoundLimits(): Promise<DuelRoundLimits> {
  const [r301, r501] = await Promise.all([
    getAppSetting(duelRoundsKey("301")),
    getAppSetting(duelRoundsKey("501")),
  ]);
  return { "301": parseRoundLimit(r301), "501": parseRoundLimit(r501) };
}

export async function setDuelRoundLimit(mode: GameMode, rounds: number): Promise<boolean> {
  return setAppSetting(duelRoundsKey(mode), String(rounds));
}

// ─── Real-time ───

export function subscribeToMatch(
  id: string,
  callback: (match: Match) => void
): () => void {
  const channel = supabase
    .channel(`match-realtime-${id}`)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "matches",
        filter: `id=eq.${id}`,
      },
      (payload) => {
        callback(mapMatch(payload.new));
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// Autodarts: stan tarczy z mostka (Realtime Broadcast, bez tabeli i migracji)
export function subscribeToAutodarts(callback: (payload: unknown) => void): () => void {
  const channel = supabase
    .channel(AUTODARTS_CHANNEL)
    .on("broadcast", { event: "state" }, (msg) => callback(msg.payload))
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

// ─── Avatar Upload ───

export async function uploadAvatar(
  playerId: string,
  file: File
): Promise<string | null> {
  const ext = file.name.split(".").pop() ?? "jpg";
  const path = `${playerId}.${ext}`;

  // Delete old avatar if exists
  await supabase.storage.from("avatars").remove([path]);

  const { error } = await supabase.storage
    .from("avatars")
    .upload(path, file, { upsert: true });

  if (error) {
    console.error("uploadAvatar error:", error);
    return null;
  }

  const { data } = supabase.storage.from("avatars").getPublicUrl(path);
  // Add cache buster to force refresh
  return data.publicUrl + "?t=" + Date.now();
}

export async function deleteAvatar(playerId: string): Promise<void> {
  // Try common extensions
  const extensions = ["jpg", "jpeg", "png", "gif", "webp"];
  const paths = extensions.map((ext) => `${playerId}.${ext}`);
  await supabase.storage.from("avatars").remove(paths);
}

// ─── Row mapping helpers ───

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapPlayer(row: any): Player {
  return {
    id: row.id,
    displayName: row.display_name,
    avatarUrl: row.avatar_url ?? null,
    createdAt: row.created_at,
    stats: row.stats ?? { ...emptyStats },
  };
}

function toPlayerRow(player: Player) {
  return {
    id: player.id,
    display_name: player.displayName,
    avatar_url: player.avatarUrl,
    created_at: player.createdAt,
    stats: player.stats,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapMatch(row: any): Match {
  return {
    id: row.id,
    gameMode: row.game_mode,
    startingScore: row.starting_score,
    playerIds: row.player_ids,
    playerNames: row.player_names,
    status: row.status,
    currentPlayerIndex: row.current_player_index,
    scores: row.scores ?? {},
    winnerId: row.winner_id,
    winnerName: row.winner_name,
    createdAt: row.created_at,
    completedAt: row.completed_at,
    turns: row.turns ?? [],
    matchType: row.match_type ?? "ranked",
    tournamentId: row.tournament_id ?? undefined,
    duelId: row.duel_id ?? undefined,
    legsTarget: row.legs_target ?? undefined,
    bullWinnerId: row.bull_winner ?? null,
  };
}

function toMatchRow(match: Match) {
  return {
    id: match.id,
    game_mode: match.gameMode,
    starting_score: match.startingScore,
    player_ids: match.playerIds,
    player_names: match.playerNames,
    status: match.status,
    current_player_index: match.currentPlayerIndex,
    scores: match.scores,
    winner_id: match.winnerId,
    winner_name: match.winnerName,
    created_at: match.createdAt,
    completed_at: match.completedAt,
    turns: match.turns,
    match_type: match.matchType,
    tournament_id: match.tournamentId ?? null,
    duel_id: match.duelId ?? null,
    legs_target: match.legsTarget ?? null,
    bull_winner: match.bullWinnerId ?? null,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapTournament(row: any): Tournament {
  return {
    id: row.id,
    name: row.name,
    gameMode: row.game_mode,
    legsToWin: row.legs_to_win,
    seeding: row.seeding,
    status: row.status,
    playerIds: row.player_ids,
    playerNames: row.player_names,
    bracket: row.bracket ?? [],
    championId: row.champion_id ?? null,
    createdAt: row.created_at,
    completedAt: row.completed_at ?? null,
  };
}

function toTournamentRow(t: Tournament) {
  return {
    id: t.id,
    name: t.name,
    game_mode: t.gameMode,
    legs_to_win: t.legsToWin,
    seeding: t.seeding,
    status: t.status,
    player_ids: t.playerIds,
    player_names: t.playerNames,
    bracket: t.bracket,
    champion_id: t.championId,
    created_at: t.createdAt,
    completed_at: t.completedAt,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapH2H(row: any): H2HRecord {
  return {
    id: row.id,
    player1Id: row.player1_id,
    player2Id: row.player2_id,
    player1Wins: row.player1_wins,
    player2Wins: row.player2_wins,
    totalMatches: row.total_matches,
    lastPlayed: row.last_played,
  };
}

function toH2HRow(record: H2HRecord) {
  return {
    id: record.id,
    player1_id: record.player1Id,
    player2_id: record.player2Id,
    player1_wins: record.player1Wins,
    player2_wins: record.player2Wins,
    total_matches: record.totalMatches,
    last_played: record.lastPlayed,
  };
}
