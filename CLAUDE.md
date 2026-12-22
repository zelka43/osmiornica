@AGENTS.md

# Ośmiornica — dart-scorer

Aplikacja PWA do liczenia punktów w rzutkach (501/301), używana na telefonie podczas gry.
Język UI: **polski**. Repo: `github.com/zelka43/osmiornica`, push do `main` = deploy (Vercel).

## Komendy

```bash
npm run dev     # serwer dev
npm run build   # build + typecheck (obowiązkowo przed commitem)
npm run lint    # eslint (musi być 0 errors; warnings istniejące: <img> awatarów, `rank` w players)
npm test        # vitest — testy czystej logiki (src/**/*.test.ts)
```

## Stack

Next.js 16 (App Router, klient jako `"use client"`) · React 19 · TypeScript · Tailwind CSS 4
· Framer Motion · Supabase (Postgres + Storage + Realtime). **Uwaga: to nowszy Next.js niż
w danych treningowych — patrz ostrzeżenie w AGENTS.md i docs w `node_modules/next/dist/docs/`.**

## Struktura

```
src/app/
  page.tsx                  Start: aktywny mecz, liga w toku, nowy pojedynek/liga, ostatnie spotkania
                            (5 tapnięć w tytuł → /dev)
  match/new/                zakładka Graj: pojedynek/liga, turniej, trening, klasyczne + ranked/ friendly
  match/[id]/page.tsx       RDZEŃ: liczenie meczu (~1500 linii) — wszystkie tryby
  match/history/            historia klasycznych meczów (ranked/friendly) (+ szczegóły /history/[id])
  players/, players/manage/ karty graczy z pojedynków i lig, awatary (Supabase Storage)
  stats/                    zakładka Statystyki: tabela pojedynków, H2H, wejścia do klasycznych
  stats/h2h/                H2H z pojedynków i lig
  stats/classic/, stats/h2h/classic/, players/classic/  klasyczny ranking, H2H i karty (tylko ranked)
  tournament/, tournament/[id]  drabinka pucharowa 3–8 graczy
  duel/                     zakładka Mecze: ligi + wszystkie spotkania
  duel/new/                 tworzenie pojedynku lub ligi
  duel/[id]                 szczegóły spotkania (id = duel_id): porównanie graczy, legi tura po turze
  duel/league/[id]          liga: mini-tabela, następny mecz, terminarz kolejkami
  training/*                5 trybów treningowych (checkout/single/double/triple/punkty)
  settings/page.tsx         ustawienia: wybór wyglądu (zębatka na ekranie startowym)
  dev/page.tsx              panel admina (hasło "dart2024" w kodzie — tylko kosmetyka)
src/lib/
  store.ts                  JEDYNA warstwa dostępu do Supabase (CRUD + mapowanie pól)
  dartLogic.ts              zasady 501/301: bust (<0, ==1, 0 bez double-out), validDarts,
                            niemożliwe sumy (163,166…), bogey numbers, strefa doubli
  matchEngine.ts            CZYSTA logika tury: applyQuickTurn/applyDetailedTurn/undoLastTurn,
                            createMatch, seriesStarterIndex, countLegWins (+ matchEngine.test.ts)
  matchCache.ts             cache IndexedDB ukończonych meczów z rzutami, osobna baza dla ranked i duel (staty/karty)
  useWakeLock.ts            ekran nie gaśnie w trakcie meczu
  checkouts.ts              tabela zakończeń 2–170
  statsCalculator.ts        statystyki, RTG, medale, osiągnięcia, tabela turniejowa
  tournament.ts             generowanie drabinki, applyLegResult, isPlayable
  duel.ts                   seriesResult (remisy, limit 2N−1 legów), grupowanie serii, tabela pojedynków
  duelCards.ts              karty i H2H z pojedynków: bilans z rywalami, tytuły, osiągnięcia (+ duelCards.test.ts)
  duelStats.ts              szczegółowe statystyki spotkania/lega, rundy do przebiegu (+ duelStats.test.ts)
  league.ts                 terminarz metodą kołową, stan spotkań, mini-tabela ligi (+ league.test.ts)
  voice.ts                  zapowiedzi głosowe (Web Speech API, pl/en)
src/types/index.ts          Player, Match, Turn, Dart, Tournament, TournamentMatch…
```

## Baza danych (Supabase)

Tabele: `players`, `matches` (JSONB `scores`, `turns`), `tournaments` (drabinka w JSONB
`bracket`), `h2h_records`, `app_state` (klucz-wartość: aktywny mecz, ranking_mode).
Kolumny dodane migracjami: `matches.tournament_id`, `matches.duel_id`,
`matches.legs_target`, `matches.bull_winner`.

**Setup/migracje:** uruchamia się je RĘCZNIE w Supabase SQL Editor:
`supabase-schema.sql` (pełny setup), `supabase-migration-avatars.sql`,
`supabase-migration-duels.sql`. Po każdym DDL trzeba odświeżyć cache PostgREST:
`NOTIFY pgrst, 'reload schema';` — inaczej API "nie widzi" nowych tabel/kolumn
(błąd "not in the schema cache", a aplikacja milcząco pokazuje puste listy).

RLS: polityki `FOR ALL USING (true)` + anon key (`NEXT_PUBLIC_*` jest publiczny z natury).
Świadomy brak auth — aplikacja prywatna; każdy z URL-em bazy może modyfikować dane.

## Tryby meczu i ZASADA ZAMKNIĘTYCH TRYBÓW

`MatchType`: `ranked` | `friendly` | `tournament` | `duel`.

- **Tylko `ranked` zasila** `players.stats`, tabelę `h2h_records` i ekrany `*/classic`.
- **Karty, H2H i tabela ogólna liczą się z pojedynków i lig** (`computeDuelTable`, `duelCards.ts`), zawsze z historii
  legów, nigdy z `players.stats`. Trybów nie mieszamy w jednym obliczeniu.
- Turnieje i pojedynki są **w pełni zamknięte**: mają własne tabele agregujące
  (`computeTournamentTable`, `computeDuelTable`) i nie mogą przeciekać do standardu.

Przy DOWOLNYM nowym obliczeniu z meczów filtruj:
`(m.matchType ?? "ranked") === "ranked"` (helper `rankOnly()` w statsCalculator).
Turniejowe/duel legi mają `matchType !== "ranked"` — stary kod bez filtra to bug.

## Pojedynki: remisy i mini-ligi

- **Remis po N turach**: leg pojedynku (`matchType "duel"`) bez zamknięcia, gdy KAŻDY gracz
  ma N tur → `applyRoundLimit` kończy go remisem (`completed`, `winnerId: null`, `isDrawnLeg`).
  N ustawia admin w `/dev` osobno dla 301 i 501 (`app_state`: `duel_max_rounds_301` / `_501`,
  `getDuelRoundLimits`/`parseRoundLimit`; brak = `DUEL_MAX_ROUNDS` 20; 0 = bez remisów). Ekran meczu
  czyta limit raz przy otwarciu; remisowy leg pokazuje liczbę tur z danych. Turnieje bez remisów.
- **Seria „do N”** ma maks. 2N−1 legów (`seriesResult`): ktoś ma N → wygrywa; po 2N−1 legach
  więcej legów = zwycięzca, równo = remis spotkania. Tabela pojedynków: 3 pkt wygrana, 1 remis;
  kolejność wg **punktów na mecz**, od `MIN_DUELS` (10) spotkań (reszta pod tabelą, bez miejsca), potem bilans legów,
  potem `compareTiebreak`. Remisowy leg nie jest nikomu liczony jako przegrany.
- **Mini-liga** (3–8 graczy): definicja `League` (gracze, terminarz) w `app_state` pod kluczem
  `league:<id>` — BEZ migracji bazy. Każde spotkanie (`LeagueFixture.id`) = zwykła seria pojedynku
  (`duel_id`), więc wpada też do ogólnej tabeli pojedynków. Raz lub dwa razy każdy z każdym.
  Mecze **tylko po kolei** (`nextFixture` = pierwsze nierozstrzygnięte). Mini-tabela: punkty →
  bilans legów → bezpośrednie mecze w grupie remisujących → średnia. Ekran meczu wykrywa ligę
  (`leagueId`) i wraca do niej; w lidze brak rewanżu. Ligi są w eksporcie/imporcie `/dev`.
- **Szczegóły spotkania** `/duel/[id]`: wejście z terminarza ligi, list spotkań i okna końca serii.
  `DuelCompare` (wspólny dla ekranu i okna) dostaje legi z rzutami — jeden leg albo całą serię;
  średnie zawsze z sumy punktów i lotek. Działa wstecz dla wszystkich pojedynków, bez migracji.
  Przedziały tur rozłączne jak w PDC: 60+ (60–99), 100+ (100–139), 140+ (140–179), 180 — liczone z tur;
  `scores.tonPlus` to nadal 100–179 (stary tryb i tiebreak).
- **Listy i tabele**: `DuelRow` (wiersz spotkania: rozegrane → szczegóły, w toku → ostatni leg) na Starcie i w Meczach,
  `DuelTable` (Pkt, M, W-R-P, Legi, Śr, Dbl%) w lidze i Statystykach. Spotkania ligi nie da się usunąć z Meczów,
  bo zniknąłby wynik z tabeli ligi.
- **Karty i H2H**: mecz = cała seria (data = `lastActivity`), nie leg. Tytuły okresowe: punkty na mecz, od 5 spotkań
  w tygodniu, 10 w miesiącu, 20 w roku (`MIN_DUELS_PERIOD`). Remis przerywa serię zwycięstw. Funkcje liczące z rzutów
  w `statsCalculator` domyślnie biorą `ranked`; dla pojedynków podaj typ `"duel"`.
- **Menu**: Start / Graj / Mecze / Statystyki / Gracze; podświetlenie: `activeTab` w `NavBar`.
- **Cel: pojedynki i ligi głównym trybem** (propozycja z 22.12.2026). Zrobione: 1) szczegóły spotkań, 2) nowy Start, menu
  i lista meczów, 3) statystyki, H2H i karty z pojedynków; stary tryb jest pod „Klasyczne”. Wyników ranked nie mieszamy z pojedynkami.

## Autodarts (kamerki)

- Mostek `autodarts-bridge/bridge.py` (mini PC z Autodarts) czyta Board Managera (port 3180)
  i wysyła stan wizyty kanałem Supabase **Realtime Broadcast** `autodarts` (bez tabeli/migracji).
- Odbiór: `subscribeToAutodarts` (store) → `useAutodarts` → `handleBoard` w `match/[id]`.
  Czysta logika i testy: `lib/autodarts.ts`. Włączane per urządzenie przyciskiem „Kamery”
  (localStorage `dart_autodarts`), tylko w trybie szczegółowym; `DartInput` w trybie sterowanym
  (`darts`/`onDartsChange`) = lotki z kamer + ręczne poprawki (`DartEdit`).
- Zapis tury: po wyjęciu lotek (status/event „Takeout” albo nowa wizyta), checkout od razu,
  albo „Potwierdź”. Id tury `ad-<visit>` → ta sama wizyta nie zapisze się dwa razy; cofnięcie
  takiej tury przywraca lotki z tarczy do poprawki.

## Seria legów (turnieje i pojedynki)

- Każdy leg = osobny wiersz `matches`. Seria łączy je przez `tournament_id`
  (węzeł drabinki trzyma `legMatchIds`) lub `duel_id`.
- Po checkoutcie `afterCheckout → chainOrFinishSeriesLeg`: jeśli nikt nie osiągnął
  celu (`legsToWin`/`legsTarget`), tworzony jest kolejny leg i `router.replace` —
  gracze zostają w jednym widoku meczu do rozstrzygnięcia.
- **Rzut na bulla** tylko przed 1. legiem; zwycięzca startuje, kolejne legi
  naprzemiennie (`starterIdx = legNumber%2===1 ? bullIdx : 1-bullIdx`).
  Zapis bulla: turniej → `bracket[node].bullWinnerId`; pojedynek → `matches.bull_winner`.
- Pasek górny meczu serii: `Leg N · X–Y · do T` (state `legInfo`).
- Porzucony mecz otwarty w `/match/[id]` **automatycznie wraca do active**
  (obsłużone w `load()`).

## Konwencje i pułapki

- **Mapowanie pól**: DB snake_case ↔ TS camelCase wyłącznie przez `mapX/toXRow`
  w `store.ts`. Nowa kolumna = aktualizacja mapowania ORAZ `MATCH_LIST_COLUMNS`.
- **Lekkie zapytania**: listy (dashboard, historia) używają
  `getMatches({ withTurns: false })` — bez ciężkiego JSONB `turns`. Legi jednej serii:
  `getSeriesLegs({ tournamentId } | { duelId })` (z rzutami: `{ withTurns: true }`). Staty/karty: `getRankedCompletedMatches()`, `getCompletedDuelLegs()`
  (matchCache — dociąga tylko nowe/zmienione mecze po odcisku completed_at+scores).
  `getMatches` pobiera stronami po 1000 (limit PostgREST).
- **Błędy nie są połykane**: mutacje zwracają `boolean`/`null`; krytyczne miejsca
  (persistMatch, addPlayer) informują użytkownika. Czytajace zwracają `[]`+console.error.
- **Logika tury tylko w `matchEngine.ts`** (strona meczu woła te funkcje). Undo korzysta
  z delt tury: `Turn.dartsCount`, `doublesAttemptedDelta`, `doublesHitDelta` (fallback dla
  starych danych: darts.length||3, isCheckout?1:0). Bust nie liczy lotki kończącej ani
  180/ton+. Zmieniając logikę tury — zaktualizuj undo i testy.
- **Cofanie checkoutu**: możliwe tylko dla checkoutu wpisanego w tej sesji. Ranked →
  `recalculateAllPlayerStats()` (statystyki i H2H były już zapisane). Seria (turniej/pojedynek)
  → modal „Leg dla X: Cofnij / Dalej” przed utworzeniem kolejnego lega; „Kontynuuj serię”
  na zakończonym legu nie tworzy duplikatu, jeśli następny leg już istnieje.
- **Tryb szybki**: przy każdym checkoucie pytamy o próby na double (min. 1 — CO% ≤ 100%).
  Pusty OK nic nie robi (0 = NO SCORE). Blokada 600 ms przeciw podwójnemu tapnięciu.
- **Zapis meczu**: `persistMatch` kolejkuje zapisy (kolejność w bazie = kolejność tur).
  Przy błędzie stan trafia do localStorage `dart_unsaved_match`, baner „Brak połączenia”,
  ponawianie co 5 s / po `online`. Realtime ignoruje echo własnych zapisów (odcisk stanu,
  15 s) i zmiany zdalne, gdy dla tego meczu czeka niezapisany stan.
- **Statystyki po checkoucie** (`finalizeMatch`) liczą się dopiero po UDANYM zapisie meczu
  (klucz `dart_pending_finalize`) — także gdy zapis przejdzie później, po odzyskaniu sieci.
- **`recalculateAllPlayerStats`** liczy H2H jak `finalizeMatch`: zwycięzca vs każdy przegrany
  (także mecze 3–4 osobowe), bez gości. Tabeli `h2h_records` nie czyta żaden ekran
  (H2H/nemesis liczone z historii meczów) — trzymana dla eksportu.
- **Lint react-hooks (compiler)**:
  - `Date.now()`/impure w funkcjach komponentu → wrapper modułowy `const now = () => Date.now()`;
  - zero synchronicznego setState w ciele efektu (async IIFE jest OK);
  - stan wyliczalny derivuj w renderze zamiast useEffect.
- **Live sync**: Supabase Realtime (`subscribeToMatch`) + fallback polling 30 s.
  Wymaga publikacji `supabase_realtime` dla tabeli `matches` (sekcja 5 schematu).
- **localStorage/sessionStorage/IndexedDB**: `dart_theme`, `dart_input_mode`, `dart_voice_lang`, `dart_autodarts`,
  `dart_unsaved_match`, IndexedDB `osmiornica-cache` i `osmiornica-cache-duel`,
  `history-cache`, `history-scroll`. Goście mają id `guest_*` (pomijani w statystykach).
- **Design system i motywy: patrz DESIGN.md.** Dwa motywy (Odświeżony / Drogowskaz),
  tokeny w `globals.css`. Kolory przez role: `bg-accent` (wypełnienie), `text-accent-ink` /
  `border-accent-ink` (tekst/linie), `text-on-accent` (tekst na wypełnieniu); to samo dla
  `danger/warn/info/extra`. `text-accent` bez `-ink` tylko na ciemnym tle w `drog:`; nigdy `white/N` (użyj `foreground/N`).
  Różnice układu tylko wariantem `drog:`. Nowy ekran sprawdzaj w obu motywach (`/settings`).
  `glass`/`glow-*` są w `@layer components` — utility z markupu (border-*, bg-*) je nadpisują.
  Opcja wyboru: zaznaczona `glass border border-accent-ink ring-1 ring-accent-ink bg-accent/10
  drog:bg-accent drog:text-on-accent`, niezaznaczona `bg-surface border border-border`.
- Format daty: `pl-PL`. Waluta/kwoty nie występują.

## Deploy / środowisko

- `.env.local` (gitignored): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- Deploy: push do `main` → Vercel. Zmiany schematu bazy NIE idą przez deploy —
  ręczny SQL w Supabase (patrz wyżej).
- **Keep-alive Supabase (anty-pause)**: endpoint `/api/keep-alive` odpytuje bazę.
  Zarządzany przez Vercel Cron (`vercel.json`, codziennie) oraz GitHub Actions
  (`.github/workflows/keep-alive.yml`, co 3 dni), dzięki czemu darmowe Supabase nigdy nie zasypia po 7 dniach.
- **Backup**: `.github/workflows/backup.yml` (pon./czw.) zapisuje surowe tabele jako artefakt
  GitHub na 90 dni. Oba workflowy wymagają sekretów repo `SUPABASE_URL` i `SUPABASE_ANON_KEY`.
- **Eksport/import w /dev** obejmuje też turnieje; import przy błędzie przywraca poprzednie dane.
- Firebase został usunięty (martwy kod) — nie przywracać.

## Pomysły na przyszłość (zebrane od użytkownika)

Pula wpisowa/zadania dla przegranych, galeria mistrzów + tytuł przy nicku,
MVP turnieju, sezony z rankingiem pkt, typowanie drabinki.
