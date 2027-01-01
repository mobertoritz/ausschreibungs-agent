"""3D-Körper der Elemente. Eingang in Metern, Ausgang in Millimetern (FreeCAD)."""
import hashlib
import json
import math

import FreeCAD as App
import Part

from . import kern
from .koerper import koerper

M = 1000.0
V = App.Vector
# Höhen der Gegenstände für die 3D-Ansicht (Unterkante, Oberkante in m über Fußboden), nur zur Anschauung
bau = {"aufbau": 0.15, "decke": 0.2}  # Fußbodenaufbau und Rohdecke des Projekts in m, setzt die Sitzung
# Entwässerung: genauere Körper stehen im Katalog (Feld „koerper“), gebaut in koerper.py
KOERPER = {"hausanschluss": (0.9, 1.1), "speicher": (0, 1.75), "durchlauferhitzer": (1.2, 1.7), "aussenzapfstelle": (0.55, 0.65), "heizkoerper": (0.12, 0.72), "badheizkoerper": (0.12, 1.8),
           "fbh_verteiler": (0.3, 0.9), "waermepumpe": (0.1, 1.2), "waermeerzeuger": (0.5, 1.7), "pufferspeicher": (0, 1.75), "hz_mag": (0.6, 1.2), "tw_mag": (0.6, 1.1)}


def stand(e, g, teile, oeffnungen, wand, senkrecht=(), rohr=None):
    """Kennung der Eingaben. Gleich = Form muss nicht neu gebaut werden."""
    kern_ = {k: v for k, v in e.items() if k in ("typ", "punkte", "z", "dn", "abschnitte", "p", "drehung", "spiegel", "breite", "hoehe", "bruestung", "abstand", "a", "b", "dicke", "umriss", "pfeil", "art", "ohneScheiben", "einbau", "vorwand", "dnBerechnet", "dnFest", "form", "tiefe", "winkel", "oben")}
    umriss = teile[0].get("p") if teile and e["typ"] in ("wand", "gegenstand", "raum") else None
    stutzen = [x["p"] for x in teile if x.get("anschluss") and not x.get("zu")] if e["typ"] == "gegenstand" else []
    if e["typ"] == "gegenstand" and (e.get("werte") or {}):  # Typ, Bauhöhe, Anschlussart: ändert den Körper, nicht immer den Umriss
        stutzen.append(kern.eintrag(e).get("koerper"))
    mischer = ["mischer"] if (e.get("berechnet") or {}).get("mischer") and e["typ"] == "gegenstand" else []
    return hashlib.md5(json.dumps([kern_, *mischer, *([stutzen] if stutzen else []), g["z"], g["hoehe"], umriss, oeffnungen, wand, senkrecht, {k: v for k, v in (rohr or {}).items() if k != "farbe"}, *([bau["aufbau"], bau["decke"]] if e["typ"] == "durchbruch" else [])], sort_keys=True).encode()).hexdigest()


def _flaeche(punkte, z):
    p = [V(q[0] * M, q[1] * M, z * M) for q in punkte]
    return Part.Face(Part.makePolygon(p + [p[0]]))


def _prisma(punkte, z0, z1):
    return _flaeche(punkte, z0).extrude(V(0, 0, (z1 - z0) * M))


def _rohr(rohr):
    """Leitung aus rohrkoerper (rohre.js): gerade Stücke, Bögen und Verbinder mit echtem Außendurchmesser."""
    v, k = lambda q: V(q[0] * M, q[1] * M, q[2] * M), []
    for a, b, r in rohr["zylinder"]:
        d = v(b).sub(v(a))
        if d.Length > 0.01:
            k.append(Part.makeCylinder(r * M, d.Length, v(a), d))
    for a, u, mitte, winkel, r in rohr["bogen"]:
        a, u, mitte = v(a), V(*u), v(mitte)
        k.append(Part.Face(Part.Wire(Part.makeCircle(r * M, a, u))).revolve(mitte, u.cross(mitte.sub(a)), winkel))
    k += [Part.makeSphere(r * M, v(q)) for q, r in rohr["kugeln"]]
    return k


def _stutzen(punkte, radius):
    """Kurzes Stück vom Gerät zum Anschluss: je Strecke ein Zylinder, an den Knicken eine Kugel."""
    k = [Part.makeCylinder(radius, b.sub(a).Length, a, b.sub(a)) for a, b in zip(punkte, punkte[1:]) if b.sub(a).Length > 0.01]
    return k + [Part.makeSphere(radius, q) for q in punkte[1:-1]]


def _schraege(k, w, z0, h):
    """Wand unter dem Dach: alles über dem Verlauf [[Weg ab a, Höhe], …] abschneiden."""
    l = math.dist(w["a"][:2], w["b"][:2]) or 1
    u, d = ((w["b"][0] - w["a"][0]) / l, (w["b"][1] - w["a"][1]) / l), w["dicke"] / 2 + 0.05
    p = [[s, max(0.0, min(z, h))] for s, z in w["oben"]]
    p = [[p[0][0] - 3, p[0][1]], *p, [p[-1][0] + 3, p[-1][1]]]
    ecke = lambda s, z: V((w["a"][0] + u[0] * s + u[1] * d) * M, (w["a"][1] + u[1] * s - u[0] * d) * M, (z0 + z) * M)
    rand = [ecke(s, z) for s, z in p] + [ecke(p[-1][0], h + 1), ecke(p[0][0], h + 1)]
    rest = k.cut(Part.Face(Part.makePolygon(rand + rand[:1])).extrude(V(-u[1] * 2 * d * M, u[0] * 2 * d * M, 0)))
    return k if rest.isNull() or not rest.Solids else rest


def _in_wand(o, w, z0, tiefer=0.02):
    l = math.dist(w["a"][:2], w["b"][:2]) or 1
    u = ((w["b"][0] - w["a"][0]) / l, (w["b"][1] - w["a"][1]) / l)
    n, d = (-u[1], u[0]), w["dicke"] / 2 + tiefer
    ecke = lambda s, q: (w["a"][0] + u[0] * s + n[0] * q, w["a"][1] + u[1] * s + n[1] * q)
    s0, s1 = o["abstand"] - o["breite"] / 2, o["abstand"] + o["breite"] / 2
    return [ecke(s0, d), ecke(s1, d), ecke(s1, -d), ecke(s0, -d)]


def form(e, g, teile, oeffnungen, wand, senkrecht=(), rohr=None):
    try:
        return _form(e, g, teile, oeffnungen, wand, senkrecht, rohr)
    except Exception as x:  # eine missratene Form darf nie das ganze Projekt aufhalten
        App.Console.PrintWarning(f"TGA: 3D-Körper für {e['typ']} {e['id']} nicht möglich ({x})\n")
        return Part.Shape()


def _gegenstand(e, g, teile):
    gz = g["z"]
    k = kern.eintrag(e)
    if e.get("vorwand"):  # steht vor einer Vorwand: Das Gerät rückt um deren Tiefe vor
        w = math.radians(e.get("drehung") or 0)
        e = {**e, "p": [e["p"][0] - math.sin(w) * e["vorwand"], e["p"][1] + math.cos(w) * e["vorwand"]]}
    if k.get("papier") and not k.get("koerper"):
        return Part.makeSphere(40, V(e["p"][0] * M, e["p"][1] * M, (gz + (e.get("z") or 0)) * M))
    if k.get("koerper"):
        k3 = koerper(e, k, gz + (e.get("z") or 0))
    else:
        z0, z1 = k.get("hoehen") or KOERPER.get(e["art"], (0, 0.5))
        flaechen = [x["p"] for x in teile if x.get("p") and x.get("zu") and not x.get("anschluss") and not x.get("vorwand") and len(x["p"]) > 2]
        if not flaechen:
            return Part.Shape()
        gross = max(flaechen, key=lambda p: (max(q[0] for q in p) - min(q[0] for q in p)) * (max(q[1] for q in p) - min(q[1] for q in p)))
        z = gz + (e.get("z") or 0)  # z: Höhe über dem Fußboden, etwa bei der Wärmepumpe auf dem Gelände
        k3 = _prisma(gross, z + z0, z + z1)
        if e["art"] == "fbh_verteiler" and (e.get("berechnet") or {}).get("mischer"):
            k3 = Part.makeCompound([k3, *_mischer(e, k, z)])
    # Kurzes Stück vom Gerät bis zum runden Anschluss, auf der Höhe des Anschlusses
    an = [a for a in e.get("anschluesse") or k.get("anschluesse") or [] if a.get("stutzen")]
    for a, x in zip(an, [x for x in teile if x.get("anschluss") and not x.get("zu")]):
        p = [V(q[0] * M, q[1] * M, (gz + (e.get("z") or 0) + (a["p"][2] or 0)) * M) for q in x["p"]]
        k3 = Part.makeCompound([k3, *_stutzen(p, (a.get("dn") or 15) / 2), Part.makeSphere((a.get("dn") or 15) * 0.8, p[-1])])
    return k3


def _mischer(e, k, z):
    """Mischer und Pumpe des eigenen Heizkreises: hängen unter dem Verteiler, auf der Seite der Anschlüsse."""
    w, s = math.radians(e.get("drehung") or 0), -1 if e.get("spiegel") else 1
    b = (e.get("breite") or k["breite"]) / 2
    def ort(x, y, h):
        return V((e["p"][0] + s * x * math.cos(w) - y * math.sin(w)) * M, (e["p"][1] + s * x * math.sin(w) + y * math.cos(w)) * M, (z + h) * M)
    raus = V(-math.sin(w), math.cos(w), 0)
    return [Part.makeCylinder(45, 130, ort(-b + 0.09, 0.01, 0.22), raus), Part.makeCylinder(12, 130, ort(-b + 0.09, 0.06, 0.18)),
            Part.makeCylinder(28, 90, ort(-b + 0.24, 0.02, 0.22), raus), Part.makeCylinder(12, 130, ort(-b + 0.24, 0.06, 0.18))]


def _scheiben(e, g, teile):
    """Wandscheiben an den Trinkwasseranschlüssen: Platte hinter dem Rohr, das Gewindestück endet an der Wandfläche (Maße aus szene.js)."""
    w, aus = math.radians(e.get("drehung") or 0), []
    raus = V(-math.sin(w), math.cos(w), 0)
    for t in teile:
        s = t.get("scheibe")
        if s:
            q, lang = V(s["p"][0] * M, s["p"][1] * M, (g["z"] + s["p"][2]) * M) + raus * (s["ab"] * M), (s["bis"] - s["ab"]) * M
            aus += [Part.makeCylinder(26, 6, q, raus), Part.makeCylinder(14, lang, q, raus).cut(Part.makeCylinder(9, 14, q + raus * (lang - 14), raus))]
    return aus


def _vorwand(g, teile):
    """Ständerwerk mit Platten hinter dem Gegenstand"""
    return [_prisma(t["p"], g["z"], g["z"] + t["vorwand"]) for t in teile if t.get("vorwand")]


def _form(e, g, teile, oeffnungen, wand, senkrecht=(), rohr=None):
    t, gz = e["typ"], g["z"]
    if t == "wand":
        h = e.get("hoehe") or g["hoehe"]
        k = _prisma(teile[0]["p"] if teile else [], gz, gz + h)
        if e.get("oben"):
            k = _schraege(k, e, gz, h)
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
        k = _rohr(rohr)
        for x, y, z0, z1 in senkrecht:
            k.append(Part.makeCylinder(rohr["r"] * M, (z1 - z0) * M, V(x * M, y * M, z0 * M)))
        return Part.makeCompound(k)
    if t == "heizkreis":
        return Part.makeCompound(_rohr(rohr))
    if t == "strang":
        f = kern.pfeile()[e["pfeil"]]
        z0, z1 = rohr.get("unten", gz), rohr.get("oben", gz + (g["hoehe"] if f["oben"] else 0.3))  # unten: Fallleitung endet über den Bögen am Fuß, oben: Strang hört vor der Decke auf
        return Part.makeCylinder(rohr["r"] * M, max(0.01, z1 - z0) * M, V(e["p"][0] * M, e["p"][1] * M, z0 * M))
    if t == "gegenstand":
        k3, an = _gegenstand(e, g, teile), [*_scheiben(e, g, teile), *_vorwand(g, teile)]
        return Part.makeCompound([x for x in [k3, *an] if not x.isNull()]) if an else k3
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
