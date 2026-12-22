import type { Dart } from "@/types";
import { processDartByDartTurn } from "@/lib/dartLogic";

/**
 * Autodarts (kamerki) — stan bieżącej wizyty przy tarczy, wysyłany przez mostek
 * (`autodarts-bridge/bridge.py` na mini PC) kanałem Supabase Realtime Broadcast.
 * Logika czysta: bez Reacta i Supabase.
 */
export const AUTODARTS_CHANNEL = "autodarts";
/** Klucz localStorage: to urządzenie przyjmuje rzuty z kamer (tylko jedno naraz!). */
export const AUTODARTS_DEVICE_KEY = "dart_autodarts";
/** Mostek wysyła stan co ≤10 s — dłuższa cisza = offline. */
export const AUTODARTS_OFFLINE_MS = 25000;

export interface BoardState {
  visit: string; // id wizyty (zmienia się po wyjęciu lotek)
  darts: Dart[]; // lotki w tarczy (0–3)
  status: string;
  event: string;
}

/** Ręczna korekta lotek wizyty: lista po poprawkach + ile lotek z kamer już obejmuje. */
export interface DartEdit {
  visit: string | null;
  darts: Dart[];
  boardLen: number;
}

const dart = (segment: number, multiplier: 1 | 2 | 3): Dart => ({ segment, multiplier, score: segment * multiplier });

/** Wiadomość z mostka → BoardState albo null, gdy format się nie zgadza. */
export function parseBoardPayload(p: unknown): BoardState | null {
  if (!p || typeof p !== "object") return null;
  const o = p as Record<string, unknown>;
  if (typeof o.visit !== "string" || !Array.isArray(o.darts)) return null;
  const darts: Dart[] = [];
  for (const d of o.darts) {
    if (!Array.isArray(d)) return null;
    const [seg, mult] = d as unknown[];
    if (typeof seg !== "number" || typeof mult !== "number") return null;
    if (seg === 0) darts.push(dart(0, 1));
    else if (seg === 25 && (mult === 1 || mult === 2)) darts.push(dart(25, mult));
    else if (seg >= 1 && seg <= 20 && (mult === 1 || mult === 2 || mult === 3)) darts.push(dart(seg, mult));
    else return null;
  }
  return {
    visit: o.visit,
    darts: darts.slice(0, 3),
    status: typeof o.status === "string" ? o.status : "",
    event: typeof o.event === "string" ? o.event : "",
  };
}

/** Gracz wyjmuje lotki z tarczy. */
export function isTakeout(b: BoardState | null): boolean {
  if (!b) return false;
  return /takeout/i.test(b.status) || /takeout/i.test(b.event);
}

export const autoTurnId = (visit: string) => `ad-${visit}`;

// Wizyty zapisane jako tura → id meczu. Lotki checkoutu zostają w tarczy po przejściu do
// kolejnego lega/rewanżu — nie mogą trafić do nowego meczu. Moduł przeżywa nawigację
// klienta, sessionStorage przeładowanie strony.
const VISITS_KEY = "dart_autodarts_visits";
let visitOwners: Map<string, string> | null = null;

function owners(): Map<string, string> {
  if (!visitOwners) {
    visitOwners = new Map();
    try {
      const raw = sessionStorage.getItem(VISITS_KEY);
      if (raw) for (const [v, m] of JSON.parse(raw) as [string, string][]) visitOwners.set(v, m);
    } catch {}
  }
  return visitOwners;
}

export function rememberAutoVisit(visit: string, matchId: string): void {
  const map = owners();
  map.set(visit, matchId);
  try {
    sessionStorage.setItem(VISITS_KEY, JSON.stringify([...map].slice(-30)));
  } catch {}
}

/** Czy lotki tej wizyty są już policzone: tura w tym meczu albo zapis w innym meczu. */
export function isVisitUsed(visit: string, match: { id: string; turns: { id: string }[] }): boolean {
  if (match.turns.some((t) => t.id === autoTurnId(visit))) return true;
  const owner = owners().get(visit);
  return owner !== undefined && owner !== match.id;
}

/**
 * Lotki do pokazania w polu wpisu: lotki z kamer + ręczne poprawki tej wizyty.
 * Wizyta już zapisana jako tura (`committed`) → pusto (lotki jeszcze w tarczy, ale policzone).
 */
export function effectiveDarts(board: BoardState | null, edit: DartEdit | null, committed: boolean): Dart[] {
  const visit = board?.visit ?? null;
  const fromBoard = board && !committed ? board.darts : [];
  if (edit && edit.visit === visit) {
    return [...edit.darts, ...fromBoard.slice(edit.boardLen)].slice(0, 3);
  }
  return fromBoard;
}

/** Tura do zapisu: brakujące lotki jako pudła (jak przycisk Potwierdź), chyba że bust/checkout. */
export function padTurn(remaining: number, darts: Dart[]): Dart[] {
  const r = processDartByDartTurn(remaining, darts);
  const out = [...darts];
  while (out.length < 3 && !r.isBust && !r.isCheckout) out.push(dart(0, 1));
  return out;
}
