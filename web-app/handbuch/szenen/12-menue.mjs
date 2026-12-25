export default async (h) => {
  const { schritt: s, bild } = h;
  h.titel("Menü ⋮");
  await s("Liste als Excel (CSV)", async () => { await h.neu(); await h.menue(); await Promise.all([h.p.waitForEvent("download"), h.klick("Liste als Excel (CSV)")]); });
  await s("Fristen in den Kalender (.ics)", async () => { await h.menue(); await Promise.all([h.p.waitForEvent("download"), h.klick("Fristen in den Kalender (.ics)")]); });
  await s("Datenschutz: suchen, Auskunft als Datei", async () => { await h.menue("Datenschutz: Auskunft und Löschen"); await h.p.locator(".dialog input").first().fill("keller@kunde.example"); await h.klick("Suchen", 1200); await h.hoch(1000); await bild("datenschutz", { um: "css=.dialog" }); await h.hoch(); await Promise.all([h.p.waitForEvent("download"), h.klick(/Auskunft (als|herunter)/)]); });
  await s("Datenschutz: Löschen fragt noch einmal nach", async () => { h.antworte(false); await h.klick(/[Ll]öschen …|löschen/, 700); h.antworte(true); await h.zu(); });
};
