"""Testy mostka: python3 -m unittest (bez tablicy i bez internetu)."""

import unittest

from bridge import Visit, norm_throw


def flat(name, number, mult, bed):
    """Lotka w formacie Board Managera 2.1"""
    return {"bed": bed, "bouncer": False, "coordsX": 0.1, "coordsY": 0.1, "failed": False,
            "method": "UnanimousCam", "multiplier": mult, "segmentName": name, "segmentNumber": number}


def nested(name, number, mult, bed):
    """Lotka w formacie do 2.0"""
    return {"segment": {"name": name, "number": number, "bed": bed, "multiplier": mult}, "coords": {"x": 0, "y": 0}}


THROWS = [
    ("S3", 3, 1, "SingleInner", [3, 1]),
    ("S11", 11, 1, "SingleOuter", [11, 1]),
    ("D11", 11, 2, "Double", [11, 2]),
    ("T20", 20, 3, "Triple", [20, 3]),
    ("25", 25, 1, "Single", [25, 1]),
    ("Bull", 25, 2, "Double", [25, 2]),
    ("M14", 14, 0, "Outside", [0, 1]),
    ("Miss", 0, 0, "Outside", [0, 1]),
]


def saved_turns(frames):
    """Tury, które zapisze aplikacja (ta sama reguła co handleBoard w match/[id]/page.tsx)."""
    visit, prev, saved = Visit(), None, {}
    takeout = lambda p: "takeout" in (p["status"] + p["event"]).lower()  # noqa: E731
    for status, event, throws in frames:
        visit.update({"status": status, "event": event}, throws)
        cur = visit.payload()
        if prev and (prev["visit"] != cur["visit"] or (takeout(cur) and not takeout(prev))):
            if prev["darts"]:
                saved.setdefault(prev["visit"], prev["darts"])
        prev = cur
    return list(saved.values())


class NormThrow(unittest.TestCase):
    def test_both_formats(self):
        for name, number, mult, bed, expected in THROWS:
            for make in (flat, nested):
                with self.subTest(name=name, format=make.__name__):
                    self.assertEqual(norm_throw(make(name, number, mult, bed)), expected)


class Visits(unittest.TestCase):
    def test_board_manager_2_1(self):
        a, b, c = flat("T20", 20, 3, "Triple"), flat("S1", 1, 1, "SingleInner"), flat("M5", 5, 0, "Outside")
        self.assertEqual(saved_turns([
            ("throw", "started", []),
            ("throw", "throwDetected", [a]),
            ("throw", "throwDetected", [a, b]),
            ("takeout", "throwDetected", [a, b, c]),  # trzecia lotka razem ze statusem takeout
            ("takeoutInProgress", "takeoutStarted", [a, b, c]),
            ("throw", "takeoutFinished", []),
            ("throw", "takeoutFinished", [b]),  # pierwsza lotka nowej wizyty ze starym eventem
            ("throw", "throwDetected", [b]),
            ("takeoutInProgress", "takeoutStarted", [b]),
            ("throw", "takeoutFinished", []),
        ]), [[[20, 3], [1, 1], [0, 1]], [[1, 1]]])

    def test_board_manager_2_0(self):
        a, b = nested("T20", 20, 3, "Triple"), nested("Bull", 25, 2, "Double")
        self.assertEqual(saved_turns([
            ("Throw", "Started", []),
            ("Throw", "Throw detected", [a]),
            ("Throw", "Throw detected", [a, a]),
            ("Takeout", "Throw detected", [a, a, b]),
            ("Takeout in progress", "Takeout started", [a, a, b]),
            ("Throw", "Takeout finished", []),
        ]), [[[20, 3], [20, 3], [25, 2]]])


if __name__ == "__main__":
    unittest.main()
