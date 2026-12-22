#!/usr/bin/env python3
"""
Mostek Autodarts -> Ośmiornica.

Czyta rzuty z lokalnego Autodarts Board Managera (kamerki, port 3180) i wysyła
stan bieżącej wizyty (lotki przy tarczy) do aplikacji przez Supabase Realtime
Broadcast. Aplikacja na telefonie/komputerze odbiera je na żywo.

Tylko biblioteka standardowa Pythona 3.8+ — nic nie trzeba instalować.

Użycie:
    python3 bridge.py           # normalna praca
    python3 bridge.py --dump    # diagnostyka: wypisuje surowe dane z tablicy (i zapisuje dump.log)
    python3 bridge.py --test    # wysyła do aplikacji przykładowe lotki (bez tablicy)
"""

import base64
import json
import os
import re
import socket
import struct
import sys
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
DUMP = "--dump" in sys.argv


# ─── Konfiguracja (.env obok skryptu) ───

def load_env():
    env = {}
    path = os.path.join(HERE, ".env")
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    env.update({k: v for k, v in os.environ.items() if k in (
        "SUPABASE_URL", "SUPABASE_ANON_KEY", "BOARD_HOST", "BOARD_PORT", "CHANNEL")})
    return env


ENV = load_env()
SUPABASE_URL = ENV.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = ENV.get("SUPABASE_ANON_KEY", "")
BOARD_HOST = ENV.get("BOARD_HOST", "127.0.0.1")
BOARD_PORT = int(ENV.get("BOARD_PORT", "3180"))
CHANNEL = ENV.get("CHANNEL", "autodarts")
HEARTBEAT_S = 10


def log(*args):
    print(time.strftime("%H:%M:%S"), *args, flush=True)


def dump(label, raw):
    if not DUMP:
        return
    line = f"{time.strftime('%H:%M:%S')} [{label}] {raw}"
    print(line, flush=True)
    with open(os.path.join(HERE, "dump.log"), "a", encoding="utf-8") as f:
        f.write(line + "\n")


# ─── Supabase Realtime Broadcast (REST) ───

def broadcast(payload):
    if not SUPABASE_URL or not SUPABASE_KEY:
        return False
    body = json.dumps({"messages": [{"topic": CHANNEL, "event": "state", "payload": payload}]}).encode()
    req = urllib.request.Request(
        SUPABASE_URL + "/realtime/v1/api/broadcast",
        data=body,
        method="POST",
        headers={
            "apikey": SUPABASE_KEY,
            "Authorization": "Bearer " + SUPABASE_KEY,
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return 200 <= r.status < 300
    except (urllib.error.URLError, OSError) as e:
        log("Błąd wysyłki do Supabase:", e)
        return False


# ─── Rozpoznawanie lotek (format Autodarts bywa różny — parser jest tolerancyjny) ───

NAME_RE = re.compile(r"^([SDTM]?)(\d+)$")


def norm_throw(t):
    """Jedna lotka z Autodarts -> [segment, mnożnik] (0 = pudło, 25 = bull) albo None."""
    seg = t.get("segment", t) if isinstance(t, dict) else t
    if isinstance(seg, str):
        name, number, mult, bed = seg, None, None, ""
    elif isinstance(seg, dict):
        # Do 2.0: segment {name, number}; od 2.1: płasko segmentName, segmentNumber
        name = str(seg.get("name") or seg.get("segmentName") or "")
        number = seg.get("number", seg.get("segmentNumber"))
        mult, bed = seg.get("multiplier"), str(seg.get("bed", "") or "")
    else:
        return None
    n = name.strip().upper()
    bedl = bed.lower()
    try:
        number = int(number) if number is not None else None
    except (TypeError, ValueError):
        number = None
    try:
        mult = int(mult) if mult is not None else None
    except (TypeError, ValueError):
        mult = None

    m = NAME_RE.match(n)
    if number is None and m:
        number = int(m.group(2))
    if mult is None and m and m.group(1):
        mult = {"S": 1, "D": 2, "T": 3, "M": 0}[m.group(1)]
    if mult is None:
        mult = 3 if "triple" in bedl else 2 if "double" in bedl else 1

    if n.startswith("M") or "miss" in bedl or "outside" in bedl or mult == 0:
        return [0, 1]
    if n in ("BULL", "DB", "BULLSEYE") or number == 50:
        return [25, 2]
    if number == 25:
        return [25, 2 if mult == 2 or "inner" in bedl and "bull" in bedl else 1]
    if number == 0:
        return [0, 1]
    if number is not None and 1 <= number <= 20 and mult in (1, 2, 3):
        return [number, mult]
    return None


def extract_state(msg):
    """Wiadomość z tablicy -> słownik stanu albo None (inne typy, np. kamery)."""
    if not isinstance(msg, dict):
        return None
    typ = msg.get("type")
    if typ is not None and typ != "state":
        return None
    data = msg.get("data") if isinstance(msg.get("data"), dict) else msg
    if not any(k in data for k in ("throws", "numThrows", "status", "event")):
        return None
    return data


def norm_status(state):
    """(status, event) dla aplikacji, która zapisuje turę, gdy zobaczy w nich „takeout”.

    Tablica podaje status „Takeout” już razem z trzecią lotką (czeka na wyjęcie), a event
    „Takeout finished” zostaje do pierwszej lotki następnej wizyty. Przepuszczamy więc
    tylko faktyczne wyjmowanie. Zapis bywa różny: „Takeout in progress” / „takeoutInProgress”.
    """
    status = str(state.get("status", "") or "")
    event = str(state.get("event", "") or "")
    if status.replace(" ", "").lower() == "takeoutinprogress":
        return "Takeout", event
    if status.lower() == "takeout":
        status = "Throw"
    return status, "" if "takeout" in event.lower() else event


# ─── Stan wizyty ───

class Visit:
    def __init__(self):
        self.session = base64.urlsafe_b64encode(os.urandom(4)).decode().rstrip("=")
        self.n = 1
        self.darts = []
        self.status = ""
        self.event = ""
        self.last_sent = 0.0
        self.warned = set()

    def visit_id(self):
        return f"{self.session}-{self.n}"

    def update(self, state, throws):
        darts = []
        for t in throws or []:
            d = norm_throw(t)
            if d is None:
                key = json.dumps(t, sort_keys=True)[:200]
                if key not in self.warned:
                    self.warned.add(key)
                    log("Nieznany format lotki (pomijam):", key)
                continue
            darts.append(d)
        darts = darts[:3]
        status, event = norm_status(state)
        changed = darts != self.darts or status != self.status or event != self.event
        if len(darts) < len(self.darts):
            self.n += 1  # lotki wyjęte / reset -> nowa wizyta
        self.darts = darts
        self.status = status
        self.event = event
        return changed

    def payload(self):
        return {"v": 1, "visit": self.visit_id(), "darts": self.darts, "status": self.status, "event": self.event}

    def send(self, why):
        ok = broadcast(self.payload())
        self.last_sent = time.time()
        if why != "heartbeat":
            log(f"[{why}] wizyta {self.visit_id()} lotki={self.darts} status={self.status!r}", "" if ok else "(NIE wysłano)")


# ─── HTTP /api/state ───

def http_state():
    url = f"http://{BOARD_HOST}:{BOARD_PORT}/api/state"
    with urllib.request.urlopen(url, timeout=3) as r:
        raw = r.read().decode("utf-8", "replace")
    dump("GET /api/state", raw)
    return json.loads(raw)


# ─── Minimalny klient WebSocket (RFC 6455) ───

class WS:
    def __init__(self, host, port, path):
        self.sock = socket.create_connection((host, port), timeout=10)
        key = base64.b64encode(os.urandom(16)).decode()
        req = (f"GET {path} HTTP/1.1\r\nHost: {host}:{port}\r\nUpgrade: websocket\r\n"
               f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n")
        self.sock.sendall(req.encode())
        resp = b""
        while b"\r\n\r\n" not in resp:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise ConnectionError("brak odpowiedzi WebSocket")
            resp += chunk
        head, self.buf = resp.split(b"\r\n\r\n", 1)
        status = head.split(b"\r\n", 1)[0]
        if b" 101" not in status:
            raise ConnectionError("WebSocket odrzucony: " + status.decode("latin1"))

    def _read(self, n):
        while len(self.buf) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise ConnectionError("połączenie zamknięte")
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def send(self, opcode, data=b""):
        mask = os.urandom(4)
        n = len(data)
        head = bytes([0x80 | opcode])
        if n < 126:
            head += bytes([0x80 | n])
        elif n < 65536:
            head += bytes([0x80 | 126]) + struct.pack(">H", n)
        else:
            head += bytes([0x80 | 127]) + struct.pack(">Q", n)
        self.sock.sendall(head + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def recv_text(self):
        """Zwraca tekst następnej wiadomości; socket.timeout przepuszcza dalej."""
        parts = []
        while True:
            b1, b2 = self._read(2)
            fin, opcode = b1 & 0x80, b1 & 0x0F
            n = b2 & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._read(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._read(8))[0]
            mask = self._read(4) if b2 & 0x80 else None
            data = self._read(n)
            if mask:
                data = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
            if opcode == 0x9:
                self.send(0xA, data)
                continue
            if opcode == 0xA:
                continue
            if opcode == 0x8:
                raise ConnectionError("tablica zamknęła połączenie")
            if opcode in (0x0, 0x1, 0x2):
                parts.append(data)
                if fin:
                    return b"".join(parts).decode("utf-8", "replace")

    def close(self):
        try:
            self.sock.close()
        except OSError:
            pass


# ─── Pętle pracy ───

def apply_message(visit, msg):
    state = extract_state(msg)
    if state is None:
        return
    throws = state.get("throws")
    if throws is None:
        # Zdarzenie bez listy lotek — dociągamy pełny stan po HTTP
        try:
            full = extract_state(http_state()) or {}
            throws = full.get("throws", [])
            state = {**full, **state}
        except Exception as e:  # noqa: BLE001 — diagnostyka, pracujemy dalej
            log("Nie udało się pobrać /api/state:", e)
            if state.get("numThrows") != 0:
                return
            throws = []
    if visit.update(state, throws):
        visit.send("zmiana")


def run_ws(visit):
    ws = WS(BOARD_HOST, BOARD_PORT, "/api/events")
    log(f"Połączono z tablicą ws://{BOARD_HOST}:{BOARD_PORT}/api/events")
    ws.sock.settimeout(5)
    last_ping = time.time()
    try:
        # Stan początkowy
        try:
            apply_message(visit, http_state())
        except Exception:  # noqa: BLE001
            pass
        while True:
            try:
                raw = ws.recv_text()
            except socket.timeout:
                raw = None
            if raw is not None:
                dump("ws /api/events", raw)
                try:
                    apply_message(visit, json.loads(raw))
                except json.JSONDecodeError:
                    pass
            now = time.time()
            if now - visit.last_sent > HEARTBEAT_S:
                visit.send("heartbeat")
            if now - last_ping > 30:
                ws.send(0x9, b"ping")
                last_ping = now
    finally:
        ws.close()


def run_poll(visit):
    log(f"Tryb zapasowy: odpytywanie http://{BOARD_HOST}:{BOARD_PORT}/api/state co 0,5 s")
    fails = 0
    while fails < 20:
        try:
            apply_message(visit, http_state())
            fails = 0
        except Exception as e:  # noqa: BLE001
            fails += 1
            if fails == 1:
                log("Błąd odpytywania tablicy:", e)
        if time.time() - visit.last_sent > HEARTBEAT_S:
            visit.send("heartbeat")
        time.sleep(0.5)
    raise ConnectionError("tablica nie odpowiada")


def run_test():
    """Wysyła przykładową wizytę T20, T20, 20, a potem wyjęcie lotek."""
    visit = Visit()
    steps = [[], [[20, 3]], [[20, 3], [20, 3]], [[20, 3], [20, 3], [20, 1]]]
    for darts in steps:
        visit.update({"status": "Throw"}, [{"segment": {"number": s, "multiplier": m}} for s, m in darts])
        visit.send("test")
        time.sleep(2)
    visit.update({"status": "Takeout in progress"}, [])
    visit.send("test: wyjęcie lotek")


def main():
    if not SUPABASE_URL or not SUPABASE_KEY:
        log("Brak SUPABASE_URL / SUPABASE_ANON_KEY w pliku .env (skopiuj .env.example do .env).")
        if not DUMP:
            sys.exit(1)
    if "--test" in sys.argv:
        run_test()
        return
    log(f"Mostek Autodarts -> Ośmiornica | tablica {BOARD_HOST}:{BOARD_PORT} | kanał '{CHANNEL}'"
        + (" | DIAGNOSTYKA (dump.log)" if DUMP else ""))
    visit = Visit()
    while True:
        try:
            run_ws(visit)
        except (OSError, ConnectionError) as e:
            log("WebSocket niedostępny:", e)
            try:
                run_poll(visit)
            except (OSError, ConnectionError) as e2:
                log("Tablica niedostępna:", e2, "— ponawiam za 5 s")
        time.sleep(5)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        log("Zatrzymano.")
