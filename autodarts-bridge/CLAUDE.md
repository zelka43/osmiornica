# CLAUDE.md — autodarts-bridge

Mostek: Autodarts Board Manager (lokalnie, port 3180) → Supabase Realtime Broadcast → aplikacja
Ośmiornica w tym samym repo (ekran meczu, przycisk „Kamery”). Działa na mini PC z Linuksem obok Autodarts.

- Tylko stdlib Pythona 3.8+ (własny minimalny klient WebSocket). Nie dodawaj zależności bez
  potrzeby; jeśli dojdą — `requirements.txt`.
- Konfiguracja w `.env` (gitignored): `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `BOARD_HOST`, `BOARD_PORT`, `CHANNEL`.
- Wejście: `ws://BOARD_HOST:3180/api/events` (wiadomości `{"type":"state","data":{...}}`);
  gdy w zdarzeniu brak `throws`, dociąga `GET /api/state`. Gdy WS niedostępny — odpytywanie `/api/state` co 0,5 s.
  `norm_throw` czyta format do Board Managera 2.0 (`segment: {name, number}`) i płaski od 2.1
  (`segmentName`, `segmentNumber`, status/event w camelCase). Źródło: publiczne nagrania w
  github.com/Dennis-Otto/homedarts-for-autodarts (issue 521). **Na tablicy użytkownika jeszcze
  niepotwierdzone** — po pierwszym uruchomieniu sprawdź `--dump` / `dump.log`. ioBroker.autodarts
  twierdzi, że od 2.0 lokalne API nie podaje lotek.
- **Status „takeout” przychodzi razem z trzecią lotką** (tablica czeka na wyjęcie), a aplikacja
  zapisuje turę na słowo „takeout” z poprzednim stanem lotek. `norm_status` przepuszcza więc tylko
  faktyczne wyjmowanie (`takeoutInProgress`) — inaczej ginie trzecia lotka.
- Wyjście: `POST {SUPABASE_URL}/realtime/v1/api/broadcast`, topic `autodarts`, event `state`,
  payload `{v:1, visit:"<sesja>-<n>", darts:[[segment, mnożnik],...], status, event}`.
  Segment 0 = pudło, 25 = bull (mnożnik 2 = bullseye). Heartbeat co 10 s.
- `visit` rośnie, gdy lotek w tarczy ubywa (wyjęcie/reset). Aplikacja używa `ad-<visit>` jako id tury
  (brak podwójnego zapisu). Sesja w id chroni przed kolizją po restarcie mostka.
- Odbiór w aplikacji: `../src/lib/autodarts.ts` (czysta logika + testy), `useAutodarts.ts`,
  `subscribeToAutodarts` w `store.ts`, obsługa w `src/app/match/[id]/page.tsx` (`handleBoard`).
- Testy: `python3 -m unittest` (`test_bridge.py`). Instalacja u użytkownika: `install.sh` (usługa systemd
  `osmiornica-bridge`); ponowne uruchomienie = aktualizacja. Nie uruchamiaj dwóch mostków naraz.
- Autodarts nie ma publicznego API na klucze (Board ID + API Key tylko łączą tablicę z kontem) — sprawdzone 22.12.2026.
- Test bez tablicy: symulator WS/HTTP + `BOARD_PORT=<port> python bridge.py --dump`; `--test` wysyła przykładową wizytę.
