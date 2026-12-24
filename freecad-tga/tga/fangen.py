"""Objektfang: findet Ecken, Mitten, Schnittpunkte, Lote, Kanten und Fluchten in der Nähe des Zeigers.

Reines Python ohne FreeCAD. Punkte und Strecken liegen in einem Raster, damit das auch bei großen hinterlegten Plänen flüssig bleibt.
Anschlüsse und Leitungen fängt werkzeuge.py selbst, sie gehen immer vor.
"""
import math

ARTEN = {"ecke": "Endpunkte und Ecken", "mitte": "Mitte", "schnitt": "Schnittpunkte", "zentrum": "Mittelpunkte (Kreise, Durchbrüche)", "lot": "Lot (senkrecht auf eine Linie)", "kante": "Wandkanten und Linien", "flucht": "Flucht zu gemerkten Punkten"}
NAMEN = {"ecke": "Ecke", "mitte": "Mitte", "schnitt": "Schnittpunkt", "zentrum": "Mittelpunkt", "lot": "Lot", "kante": "Kante", "flucht": "Flucht", "anschluss": "Anschluss", "ende": "Leitungsende", "rohr": "Leitung"}
ZELLE = 1.0  # m


def a(p, q):
    return math.hypot(p[0] - q[0], p[1] - q[1])


def lot(u, v, p, begrenzt=True):
    dx, dy = v[0] - u[0], v[1] - u[1]
    l2 = dx * dx + dy * dy
    t = ((p[0] - u[0]) * dx + (p[1] - u[1]) * dy) / l2 if l2 else 0
    if begrenzt:
        t = max(0, min(1, t))
    return (u[0] + dx * t, u[1] + dy * t)


def kreuz(p, q, u, v, strahl=False):
    """Schnittpunkt der Strecken p–q und u–v oder None. strahl: p–q gilt über q hinaus."""
    n = (q[0] - p[0]) * (v[1] - u[1]) - (q[1] - p[1]) * (v[0] - u[0])
    if abs(n) < 1e-9:
        return None
    s = ((u[0] - p[0]) * (v[1] - u[1]) - (u[1] - p[1]) * (v[0] - u[0])) / n
    t = ((u[0] - p[0]) * (q[1] - p[1]) - (u[1] - p[1]) * (q[0] - p[0])) / n
    return (p[0] + s * (q[0] - p[0]), p[1] + s * (q[1] - p[1])) if s >= -1e-6 and (strahl or s <= 1.000001) and -1e-6 <= t <= 1.000001 else None


class Raster:
    """punkt(q, art, el) und strecke(u, v, el) legen ab, nahe(p, r) liefert ([(q, art, el)], [(u, v, el)])."""
    def __init__(self):
        self.punkte, self.strecken = {}, {}

    def punkt(self, q, art, el=None):
        self.punkte.setdefault((math.floor(q[0] / ZELLE), math.floor(q[1] / ZELLE)), []).append(((q[0], q[1]), art, el))

    def strecke(self, u, v, el=None, enden=True):
        u, v = (u[0], u[1]), (v[0], v[1])
        l = a(u, v)
        if enden:
            self.punkt(u, "ecke", el)
            self.punkt(v, "ecke", el)
        if l < 0.002:
            return
        if l > 0.08:
            self.punkt(((u[0] + v[0]) / 2, (u[1] + v[1]) / 2), "mitte", el)
        s, n = (u, v, el), max(1, math.ceil(l / (ZELLE / 2)))
        for z in {(math.floor((u[0] + (v[0] - u[0]) * i / n) / ZELLE), math.floor((u[1] + (v[1] - u[1]) * i / n) / ZELLE)) for i in range(n + 1)}:
            self.strecken.setdefault(z, []).append(s)

    def zug(self, p, zu=False, el=None):
        """Linienzug. Viele Punkte = Kreis oder Bogen: Dann zählt der Mittelpunkt, nicht jede Ecke."""
        p = [(q[0], q[1]) for q in p]
        rund = len(p) > 10
        if rund and zu:
            x, y = [q[0] for q in p], [q[1] for q in p]
            self.punkt(((min(x) + max(x)) / 2, (min(y) + max(y)) / 2), "zentrum", el)
        elif not rund:
            for u, v in zip(p, p[1:] + (p[:1] if zu and len(p) > 2 else [])):
                self.strecke(u, v, el)

    def nahe(self, p, r):
        x0, x1, y0, y1 = (math.floor(w / ZELLE) for w in (p[0] - r, p[0] + r, p[1] - r, p[1] + r))
        pk = [q for x in range(x0, x1 + 1) for y in range(y0, y1 + 1) for q in self.punkte.get((x, y), ())]
        gesehen, st = set(), []
        for x in range(x0 - 1, x1 + 2):  # eine Strecke kann eine Zelle nur an der Ecke streifen
            for y in range(y0 - 1, y1 + 2):
                for s in self.strecken.get((x, y), ()):
                    if id(s) not in gesehen:
                        gesehen.add(id(s))
                        st.append(s)
        return pk, st


def suche(raster, p, r, an, ohne=(), von=None, winkel=None, rohre=(), spuren=()):
    """Bester Fangpunkt: (Punkt, Art, Hilfslinien) oder None.

    an: eingeschaltete Arten. ohne: Ids, die nicht zählen. von: letzter Punkt (für Lot und Winkel), winkel: Richtung im Bogenmaß, in die gerade
    gezeichnet wird. rohre: [(u, v)] in der Nähe, nur für Schnittpunkte. spuren: gemerkte Punkte für die Flucht.
    """
    r = min(r, 3.0)
    pk, st = [], []
    for x in raster:
        k, s = x.nahe(p, r)
        pk += k
        st += s
    pk = [(a(q, p), q, art) for q, art, el in pk if art in an and el not in ohne]
    st = sorted((d, u, v) for u, v, el in st if el not in ohne for d in [a(lot(u, v, p), p)] if d <= r)[:40]
    if "schnitt" in an:
        alle = [(u, v) for _, u, v in st] + list(rohre)
        pk += [(a(q, p), q, "schnitt") for i, k in enumerate(alle) for l in alle[i + 1:] for q in [kreuz(*k, *l)] if q]
    rang = {"ecke": 0, "schnitt": 0.02, "zentrum": 0.1, "mitte": 0.15}  # bei fast gleichem Abstand gilt die Ecke
    pk = [x for x in pk if x[0] <= r]
    if pk:
        _, q, art = min(pk, key=lambda x: x[0] + rang[x[2]] * r)
        return q, art, []
    if von and "lot" in an:
        l = [(a(q, p), q) for _, u, v in st for q in [lot(u, v, von, False)] if a(lot(u, v, q), q) < 1e-6 and a(q, p) <= r and a(q, von) > 0.01]
        if l:
            return min(l)[1], "lot", []
    if "kante" in an and st and st[0][0] <= r * 0.6:
        if von and winkel is not None:
            z = (von[0] + math.cos(winkel), von[1] + math.sin(winkel))
            l = [(a(q, p), q) for _, u, v in st for q in [kreuz(von, z, u, v, True)] if q and a(q, p) <= r]
            if l:
                return min(l)[1], "kante", []
        return lot(st[0][1], st[0][2], p), "kante", []
    if "flucht" in an and spuren:
        eng = r * 0.6
        x = min(((abs(s[0] - p[0]), s) for s in spuren if abs(s[0] - p[0]) <= eng), default=None)
        y = min(((abs(s[1] - p[1]), s) for s in spuren if abs(s[1] - p[1]) <= eng), default=None)
        if x and y and x[1] != y[1]:
            q = (x[1][0], y[1][1])
            return q, "flucht", [(x[1], q), (y[1], q)]
        k = min([w for w in (x, y) if w], default=None)
        if k:
            s, senkrecht = k[1], k is x
            q = (s[0], p[1]) if senkrecht else (p[0], s[1])
            if von and winkel is not None:  # wo die Zeichenrichtung die Fluchtlinie trifft
                c, n = math.cos(winkel), math.sin(winkel)
                t = ((s[0] - von[0]) / c if abs(c) > 1e-6 else None) if senkrecht else ((s[1] - von[1]) / n if abs(n) > 1e-6 else None)
                z = t and t > 0 and (von[0] + c * t, von[1] + n * t)
                if z and a(z, p) <= r:
                    q = z
            return q, "flucht", [(s, q)]
    return None
