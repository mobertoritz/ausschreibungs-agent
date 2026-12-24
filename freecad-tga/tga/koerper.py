"""3D-Körper der Gegenstände aus einfachen Formen. Die Maße stehen im Katalog (web-app/public/cad/katalog-abwasser.js, Feld „koerper“)."""
import math

import FreeCAD as App
import Part

M = 1000.0
V = App.Vector


def _oval(x, y, z, rx, ry, h):
    if abs(rx - ry) < 1e-6:
        return Part.makeCylinder(rx * M, h * M, V(x * M, y * M, z * M))
    mitte = V(x * M, y * M, z * M)
    # Part verlangt zuerst den größeren Halbmesser
    e = Part.Ellipse(mitte, rx * M, ry * M) if rx > ry else Part.Ellipse(mitte + V(0, ry * M, 0), mitte + V(rx * M, 0, 0), mitte)
    return Part.Face(Part.Wire(e.toShape())).extrude(V(0, 0, h * M))


def _teil(q):
    if q[0] == "p":
        ecken = [V(x * M, y * M, q[1] * M) for x, y in zip(q[3::2], q[4::2])]
        return Part.Face(Part.makePolygon(ecken + ecken[:1])).extrude(V(0, 0, q[2] * M))
    a, x, y, z, *r = q
    if a == "q":
        return Part.makeBox(r[0] * M, r[1] * M, r[2] * M, V(x * M, y * M, z * M))
    if a == "s":  # offene Wanne: Quader, innen ausgehöhlt
        b, t, h, w = r
        return Part.makeBox(b * M, t * M, h * M, V(x * M, y * M, z * M)).cut(Part.makeBox((b - 2 * w) * M, (t - 2 * w) * M, h * M, V((x + w) * M, (y + w) * M, (z + w) * M)))
    if a == "z":
        return Part.makeCylinder(r[0] * M, r[1] * M, V(x * M, y * M, z * M))
    if a == "o":
        return _oval(x, y, z, *r)
    if a == "r":
        return Part.makeCylinder(r[1] * M, r[0] * M, V(x * M, y * M, z * M), V(1, 0, 0))
    raise ValueError(f"unbekannte Form {a}")


def koerper(e, k, hoehe):
    """Körper des Gegenstands an seiner Stelle im Geschoss. hoehe = Bezugshöhe in m."""
    dehnen = e["breite"] / k["breite"] if k.get("streckbar") and (e.get("breite") or 0) > 0 else 1
    # Kleine Einbauteile wachsen mit dem Rohr (breite = Außendurchmesser), sonst verschwinden sie in dicken Leitungen
    gross = max(1, (e.get("breite") or 0) / 0.11) if k.get("papier") and k.get("einbau") else 1
    teile = []
    for q in k["koerper"]:
        q = list(q)
        if dehnen != 1 and q[0] in "qs":  # nur der lange Teil wird gestreckt, runde Abläufe bleiben rund
            q[1] *= dehnen
            q[4] *= dehnen
        teile.append(_teil([q[0], *(x * gross for x in q[1:])]))
    form = Part.makeCompound(teile)
    if e.get("spiegel"):
        form = form.mirror(V(0, 0, 0), V(1, 0, 0))
    # Lage gleich in die Form rechnen: Das Objekt selbst bleibt auf 0, daran erkennt FreeCAD ein Verschieben
    lage = App.Matrix()
    lage.rotateZ(math.radians(e.get("drehung") or 0))
    lage.move(V(e["p"][0] * M, e["p"][1] * M, hoehe * M))
    return form.transformed(lage, copy=True)


def rohrhoehe(e, leitungen):
    """(Höhe in m über Fußboden, Id der Leitung) an der Stelle, an der ein Einbauteil sitzt. None = keine Leitung dort."""
    best = None
    for l in leitungen:
        if l["geschoss"] != e["geschoss"]:
            continue
        z = lambda q: q[2] if len(q) > 2 and q[2] is not None else l.get("z") or 0
        for a, b in zip(l["punkte"], l["punkte"][1:]):
            dx, dy = b[0] - a[0], b[1] - a[1]
            q = dx * dx + dy * dy
            if q < 1e-9:
                continue
            t = max(0, min(1, ((e["p"][0] - a[0]) * dx + (e["p"][1] - a[1]) * dy) / q))
            d = math.hypot(a[0] + t * dx - e["p"][0], a[1] + t * dy - e["p"][1])
            if d < 0.1 and (best is None or d < best[0]):
                best = (d, z(a) + t * (z(b) - z(a)), l["id"])
    return best and best[1:]
