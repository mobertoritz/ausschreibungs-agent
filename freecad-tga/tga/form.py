"""3D-Körper der Elemente. Eingang in Metern, Ausgang in Millimetern (FreeCAD)."""
import hashlib
import json
import math

import FreeCAD as App
import Part

from . import kern

M = 1000.0
V = App.Vector
# Höhen der Gegenstände für die 3D-Ansicht (Unterkante, Oberkante in m über Fußboden), nur zur Anschauung
bau = {"aufbau": 0.15, "decke": 0.2}  # Fußbodenaufbau und Rohdecke des Projekts in m, setzt die Sitzung
KOERPER = {"wc": (0, 0.42), "waschtisch": (0.7, 0.86), "doppelwaschtisch": (0.7, 0.86), "handwaschbecken": (0.72, 0.86), "dusche": (0, 0.04), "wanne": (0, 0.58), "bidet": (0, 0.42), "urinal": (0.6, 1.2),
           "spuele": (0, 0.9), "geschirrspueler": (0, 0.85), "waschmaschine": (0, 0.85), "ausguss": (0.5, 0.85), "bodenablauf": (-0.05, 0.01), "schacht": (-0.8, 0.0), "hebeanlage": (0, 0.7),
           "hausanschluss": (0.9, 1.1), "speicher": (0, 1.75), "durchlauferhitzer": (1.2, 1.7), "aussenzapfstelle": (0.55, 0.65), "heizkoerper": (0.12, 0.72), "badheizkoerper": (0.3, 1.8),
           "fbh_verteiler": (0.3, 0.9), "waermepumpe": (0.1, 1.2), "waermeerzeuger": (0.5, 1.6)}


def stand(e, g, teile, oeffnungen, wand, senkrecht=()):
    """Kennung der Eingaben. Gleich = Form muss nicht neu gebaut werden."""
    kern_ = {k: v for k, v in e.items() if k in ("typ", "punkte", "z", "dn", "abschnitte", "p", "drehung", "spiegel", "breite", "hoehe", "bruestung", "abstand", "a", "b", "dicke", "umriss", "pfeil", "art", "dnBerechnet", "dnFest", "form", "tiefe", "winkel")}
    umriss = teile[0].get("p") if teile and e["typ"] in ("wand", "gegenstand", "raum") else None
    return hashlib.md5(json.dumps([kern_, g["z"], g["hoehe"], umriss, oeffnungen, wand, senkrecht, *([bau["aufbau"], bau["decke"]] if e["typ"] == "durchbruch" else [])], sort_keys=True).encode()).hexdigest()


def _flaeche(punkte, z):
    p = [V(q[0] * M, q[1] * M, z * M) for q in punkte]
    return Part.Face(Part.makePolygon(p + [p[0]]))


def _prisma(punkte, z0, z1):
    return _flaeche(punkte, z0).extrude(V(0, 0, (z1 - z0) * M))


def _rohr(punkte, radius):
    """Leitung als Rohr: je Strecke ein Zylinder, an den Knicken eine Kugel."""
    k = []
    for a, b in zip(punkte, punkte[1:]):
        d = b.sub(a)
        if d.Length > 0.01:
            k.append(Part.makeCylinder(radius, d.Length, a, d))
    k += [Part.makeSphere(radius, q) for q in punkte[1:-1]]
    return k


def dn_bei(e, s):
    if not e.get("dnFest"):
        for x in e.get("abschnitte") or []:
            if x["von"] - 1e-6 <= s <= x["bis"] + 1e-6 and x.get("dn"):
                return x["dn"]
    return e.get("dn") or 15


def punkte3d(e, g):
    z = e.get("z") or 0
    return [V(q[0] * M, q[1] * M, (g["z"] + (q[2] if len(q) > 2 and q[2] is not None else z)) * M) for q in e["punkte"]]


def _in_wand(o, w, z0, tiefer=0.02):
    l = math.dist(w["a"][:2], w["b"][:2]) or 1
    u = ((w["b"][0] - w["a"][0]) / l, (w["b"][1] - w["a"][1]) / l)
    n, d = (-u[1], u[0]), w["dicke"] / 2 + tiefer
    ecke = lambda s, q: (w["a"][0] + u[0] * s + n[0] * q, w["a"][1] + u[1] * s + n[1] * q)
    s0, s1 = o["abstand"] - o["breite"] / 2, o["abstand"] + o["breite"] / 2
    return [ecke(s0, d), ecke(s1, d), ecke(s1, -d), ecke(s0, -d)]


def form(e, g, teile, oeffnungen, wand, senkrecht=()):
    try:
        return _form(e, g, teile, oeffnungen, wand, senkrecht)
    except Exception as x:  # eine missratene Form darf nie das ganze Projekt aufhalten
        App.Console.PrintWarning(f"TGA: 3D-Körper für {e['typ']} {e['id']} nicht möglich ({x})\n")
        return Part.Shape()


def _form(e, g, teile, oeffnungen, wand, senkrecht=()):
    t, gz = e["typ"], g["z"]
    if t == "wand":
        h = e.get("hoehe") or g["hoehe"]
        k = _prisma(teile[0]["p"] if teile else [], gz, gz + h)
        for o in oeffnungen:
            z0 = 0 if o["art"] == "tuer" else (o.get("bruestung") or 0)
            k = k.cut(_prisma(_in_wand(o, e, gz), gz + z0, gz + min(h, z0 + o["hoehe"])))
        return k
    if t == "oeffnung" and wand:
        z0 = 0 if e["art"] == "tuer" else (e.get("bruestung") or 0)
        return _prisma(_in_wand(e, {**wand, "dicke": 0.05}, gz, 0), gz + z0, gz + min(g["hoehe"], z0 + e["hoehe"]))
    if t == "raum":
        return _flaeche(e["umriss"], gz)
    if t == "bereich":
        return _flaeche(e["umriss"], gz + 0.005)
    if t == "leitung":
        p, s, k = punkte3d(e, g), 0.0, []
        for a, b in zip(p, p[1:]):  # je Strecke der Durchmesser aus der Berechnung
            l = b.sub(a).Length / M
            k += _rohr([a, b], dn_bei(e, s + l / 2) / 2)
            s += l
        k += [Part.makeSphere(dn_bei(e, 0) / 2, q) for q in p[1:-1]]
        for x, y, z0, z1 in senkrecht:
            k.append(Part.makeCylinder((e.get("dn") or 15) / 2, (z1 - z0) * M, V(x * M, y * M, z0 * M)))
        return Part.makeCompound(k)
    if t == "strang":
        f = kern.pfeile()[e["pfeil"]]
        r = (e.get("dn") if e.get("dnFest") else e.get("dnBerechnet") or e.get("dn") or 50) / 2
        z0, z1 = (0 if f["unten"] else 0.0), g["hoehe"] if f["oben"] else 0.3
        return Part.makeCylinder(r, (z1 - z0) * M, V(e["p"][0] * M, e["p"][1] * M, (gz + z0) * M))
    if t == "gegenstand":
        k = kern.katalog().get(e["art"], {})
        if k.get("papier"):
            return Part.makeSphere(40, V(e["p"][0] * M, e["p"][1] * M, (gz + (e.get("z") or 0)) * M))
        z0, z1 = KOERPER.get(e["art"], (0, 0.5))
        flaechen = [x["p"] for x in teile if x.get("p") and x.get("zu") and not x.get("anschluss") and len(x["p"]) > 2]
        if not flaechen:
            return Part.Shape()
        gross = max(flaechen, key=lambda p: (max(q[0] for q in p) - min(q[0] for q in p)) * (max(q[1] for q in p) - min(q[1] for q in p)))
        if e["art"] == "wc":  # Spülkasten höher als die Schüssel
            return Part.makeCompound([_prisma(flaechen[0], gz + 0.4, gz + 0.95), _prisma(flaechen[1], gz, gz + 0.42)])
        return _prisma(gross, gz + z0, gz + z1)
    if t == "durchbruch":
        return _durchbruch(e, g)
    if t == "linie":
        p = [V(q[0] * M, q[1] * M, gz * M) for q in e["punkte"]]
        return Part.makePolygon(p + [p[0]] if e.get("geschlossen") else p)
    return Part.Shape()


def _durchbruch(e, g):
    """Körper etwas dicker als das Bauteil, damit er in 3D auf beiden Seiten zu sehen ist."""
    d, b, rund = e["tiefe"] + 0.02, e["breite"], e["form"] == "rund"
    h = b if rund else e["hoehe"]
    if e["art"] not in ("decke", "boden"):  # in Wandrichtung liegend, Höhe nach oben
        k = Part.makeCylinder(b / 2 * M, d * M, V(0, -d / 2 * M, 0), V(0, 1, 0)) if rund else Part.makeBox(b * M, d * M, h * M, V(-b / 2 * M, -d / 2 * M, -h / 2 * M))
        z = g["z"] + e["z"]
    else:
        k = Part.makeCylinder(b / 2 * M, d * M) if rund else Part.makeBox(b * M, h * M, d * M, V(-b / 2 * M, -h / 2 * M, 0))
        z = g["z"] - bau["aufbau"] - bau["decke"] - 0.01 + (g["hoehe"] if e["art"] == "decke" else 0)
    k.Placement = App.Placement(V(e["p"][0] * M, e["p"][1] * M, z * M), App.Rotation(V(0, 0, 1), e.get("winkel") or 0))
    return Part.makeCompound([k])  # die Lage steckt im Körper, die Placement des Objekts bleibt leer


def versetzen(e, lage):
    """Verschiebung/Drehung aus FreeCAD (Placement) in die Daten des Elements übernehmen."""
    def q(p):
        v = lage.multVec(V(p[0] * M, p[1] * M, 0))
        return [round(v.x / M, 4), round(v.y / M, 4), *p[2:]]
    for f in ("a", "b", "p", "lage", "ziel", "textLage"):
        if isinstance(e.get(f), list):
            e[f] = q(e[f])
    for f in ("punkte", "umriss"):
        if isinstance(e.get(f), list):
            e[f] = [q(p) for p in e[f]]
    grad = math.degrees(math.atan2(*reversed(tuple(lage.Rotation.multVec(V(1, 0, 0)))[:2])))
    if abs(grad) > 1e-6 and "drehung" in e:
        e["drehung"] = round((e["drehung"] + grad) % 360, 3)
    if abs(grad) > 1e-6 and e["typ"] == "durchbruch":
        e["winkel"] = round(((e.get("winkel") or 0) + grad) % 360, 3)
    dz = lage.Base.z / M
    if abs(dz) > 1e-6 and e["typ"] == "leitung":
        e["z"] = round((e.get("z") or 0) + dz, 4)
        e["punkte"] = [[*p[:2], round(p[2] + dz, 4)] if len(p) > 2 and p[2] is not None else p for p in e["punkte"]]
