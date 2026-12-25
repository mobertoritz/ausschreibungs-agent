// Rechnet „Automatisch verbinden“ im Hintergrund, damit Fenster und Zeichnung bedienbar bleiben. Aufrufer: verbinden-fenster.js
import { loesungen, verbinden } from "./verbinden.js";
self.onmessage = ({ data: { nr, p, opt, max } }) => {
  try {
    const erste = verbinden(p, opt); self.postMessage({ nr, erste });
    if (max > 1) for (const e of loesungen(p, opt, erste, max)) if (e) self.postMessage({ nr, weiter: e });
    self.postMessage({ nr, fertig: true });
  } catch (e) { self.postMessage({ nr, fehler: String((e && e.message) || e) }); }
};
