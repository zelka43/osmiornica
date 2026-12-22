# Mostek Autodarts → Ośmiornica

Mały program, który czyta rzuty z kamerek **Autodarts** i wysyła je na żywo do aplikacji
Ośmiornica (dart-scorer). Uruchamiasz go na **mini PC z Autodarts** (Linux).

```
kamerki → Autodarts Board Manager (mini PC, port 3180)
        → bridge.py (ten sam mini PC)
        → Supabase Realtime (internet)
        → Ośmiornica w przeglądarce (telefon / komputer)
```

Czemu mostek? Aplikacja działa na https (Vercel), a przeglądarka nie pozwala takiej stronie
łączyć się z urządzeniem w sieci domowej (`http://192.168…:3180`). Mostek robi to za nią.

## Instalacja na mini PC (Linux)

Potrzebny tylko Python 3.8+ (na Linuksie zwykle jest: `python3 --version`).
Bez dodatkowych bibliotek, więc nie ma `requirements.txt`.

1. Skopiuj folder `autodarts-bridge` na mini PC (np. pendrive, `scp`).
2. Skopiuj też ukryty plik `.env` z danymi Supabase. Nie ma go na GitHubie, jest tylko na komputerze.
   Gdy go brakuje: skopiuj `.env.example` do `.env` i wpisz `SUPABASE_URL` i `SUPABASE_ANON_KEY`.
   To te same wartości co `NEXT_PUBLIC_SUPABASE_*` w `.env.local` aplikacji (folder wyżej). `BOARD_HOST` zostaw `127.0.0.1`.
   Board Manager Autodarts musi być uruchomiony, z włączonym wykrywaniem.
3. W tym folderze uruchom raz:
   ```bash
   sh install.sh
   ```
   Skrypt sprawdzi ustawienia i zainstaluje mostek jako usługę. Od tej pory startuje sam
   po włączeniu mini PC. Logi: `journalctl -u osmiornica-bridge -f`, powinno tam być
   `Połączono z tablicą ws://127.0.0.1:3180/api/events`.

**Aktualizacja:** podmień pliki i uruchom `sh install.sh` jeszcze raz.
**Bez instalowania** (np. na próbę): `sh start.sh`.

## W aplikacji

Na ekranie meczu, na **jednym** urządzeniu (tym przy tarczy), włącz przycisk **Kamery**
obok „Szybki / Szczegółowy”. Kropka pokazuje stan: zielona = mostek online, czerwona = offline.

- Lotki z kamer wskakują w pole wpisu szczegółowego.
- Pomyłka kamery: **Cofnij** usuwa ostatnią lotkę, potem wybierz właściwą. Kolejne lotki z kamer
  dochodzą na koniec.
- Tura zapisuje się po **wyjęciu lotek** z tarczy albo od razu przyciskiem **Potwierdź**.
  **Checkout** zapisuje się od razu.
- Zła tura po zapisie: zwykłe „Cofnij turę”.
- Kamery włączaj tylko na jednym urządzeniu. Inne urządzenia widzą mecz normalnie,
  przez synchronizację meczu.

## Diagnostyka

Najpierw zatrzymaj usługę, bo dwa mostki naraz mieszają tury w aplikacji:

```bash
sudo systemctl stop osmiornica-bridge
./start.sh --dump   # wypisuje surowe dane z tablicy i zapisuje je do dump.log
./start.sh --test   # wysyła do aplikacji przykładowe lotki T20, T20, 20 (bez tablicy)
sudo systemctl start osmiornica-bridge
```

Dokładny format rzutów Autodarts nie jest oficjalnie opisany. Parser przyjmuje format do wersji 2.0
i płaski format od 2.1 (`segmentName`, `segmentNumber`), a także warianty takie jak `{"segment":{"name":"T20","number":20,"multiplier":3,"bed":"Triple"}}`, `"T20"` czy `"Bull"`.
Gdy w logu pojawi się `Nieznany format lotki`, wyślij `dump.log` do poprawki parsera
(`norm_throw` w `bridge.py`).

## Pliki

- `bridge.py`: mostek (WebSocket `/api/events` + zapasowo `GET /api/state`, wysyłka Broadcast REST)
- `.env`: dane Supabase (nie commitować)
- `install.sh`: instalacja jako usługa (Linux z systemd)
- `test_bridge.py`: testy, `python3 -m unittest`
- `start.sh`: Linux; `start.bat`: Windows (gdyby Board Manager był na Windowsie)
