// Raum von Hand anlegen, wenn kein Grundriss da ist
import { bild, fc, projekt, pruefe, warte } from "../helfer.mjs";

export default async function () {
  await projekt("leer");
  await fc(`zeig(-1, -1, 7, 5); tafel._tafel.reiter.setCurrentIndex(0); druecke("Raum", tafel._tafel)`); await warte(400);
  await fc(`m = maus(); m.klick(0, 0); ruhe(80); m.hin(4.2, 3.4); ruhe(100); m.klick(4.2, 3.4); QtCore.QTimer.singleShot(0, lambda: maus().rechts(5, 4))`); await warte(700);
  await bild("zei-raum-name"); await fc(`f = fenster(); f.findChild(QtWidgets.QLineEdit).setText("Hausanschluss"); QtCore.QTimer.singleShot(0, f.accept)`); await warte(700);
  const r = await fc(`r = [e["name"] for e in elemente("raum")]`); pruefe("Raum angelegt", r.join() === "Hausanschluss", r); await bild("zei-raum", { ausschnitt: "zeichnung" });
}
