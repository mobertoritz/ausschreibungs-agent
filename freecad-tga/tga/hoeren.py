"""Eigener Prozess für die Spracheingabe: nimmt auf und schreibt mit. Wird von sprache.py mit FreeCADs Python gestartet.

Aufruf: python hoeren.py <Ordner mit pakete/ und modell/>. Befehle kommen als JSON-Zeilen herein, Meldungen gehen als JSON-Zeilen hinaus:
  {"tun": "an"} Aufnahme beginnen, {"tun": "fertig"} beenden und auswerten, {"tun": "weg"} verwerfen, {"tun": "datei", "pfad"} WAV auswerten (Tests)
  → {"art": "bereit" | "hoert" | "pegel" (wert 0…1) | "rechnet" | "text" (text) | "fehler" (text, grund)}
Der Ton bleibt im Arbeitsspeicher und verlässt den PC nicht.
"""
import json
import os
import queue
import sys
import threading
import time

ORDNER = sys.argv[1]
sys.path[:1] = [os.path.join(ORDNER, "pakete")]
RUHIG, STILL, LANG = 1.1, 8.0, 30.0  # Sekunden: Pause beendet den Satz, nichts gehört, längste Aufnahme


def sag(art, **mehr):
    sys.stdout.write(json.dumps({"art": art, **mehr}) + "\n")
    sys.stdout.flush()


def erkenner():
    import sherpa_onnx
    m = os.path.join(ORDNER, "modell")
    return sherpa_onnx.OfflineRecognizer.from_transducer(encoder=os.path.join(m, "encoder.int8.onnx"), decoder=os.path.join(m, "decoder.int8.onnx"), joiner=os.path.join(m, "joiner.int8.onnx"), tokens=os.path.join(m, "tokens.txt"),
                                                         num_threads=max(2, min(6, (os.cpu_count() or 4) // 2)), model_type="nemo_transducer")


def schreibe_mit(r, ton, rate):
    import numpy as np
    leer = np.zeros(int(rate * 0.6), dtype="float32")  # ohne Ruhe am Anfang und Ende gehen Wörter verloren
    laut = float(np.abs(ton).max()) if len(ton) else 0
    if 0 < laut < 0.3:
        ton = ton * (0.3 / laut)
    st = r.create_stream()
    st.accept_waveform(rate, np.concatenate([leer, ton, leer]).astype("float32"))
    r.decode_stream(st)
    return st.result.text.strip()


def aufnehmen(befehle):
    """→ (Ton, Rate) oder None (verworfen, nichts gehört oder Fehler)"""
    import numpy as np
    import sounddevice as sd
    try:
        geraet = sd.query_devices(kind="input")
        rate = int(geraet["default_samplerate"])
        stuecke = queue.Queue()
        strom = sd.InputStream(samplerate=rate, channels=1, dtype="float32", blocksize=int(rate * 0.05), callback=lambda d, *_: stuecke.put(np.clip(np.nan_to_num(d[:, 0]), -1, 1)))
        strom.start()
    except Exception as x:
        kein = isinstance(x, (ValueError, KeyError)) or "querying device" in str(x).lower()
        sag("fehler", grund="mikrofon", text="Es ist kein Mikrofon angeschlossen." if kein else "Das Mikrofon lässt sich nicht öffnen. Benutzt es gerade ein anderes Programm, oder ist es in den Windows-Einstellungen unter „Datenschutz“ gesperrt?")
        return None
    sag("hoert")
    alles, grund, gesprochen, zuletzt, anfang, k = [], [], 0.0, 0.0, time.time(), 0
    try:
        while True:
            try:
                b = befehle.get_nowait()
                if b is None or b["tun"] == "weg":
                    return None
                if b["tun"] == "fertig":
                    break
            except queue.Empty:
                pass
            try:
                s = stuecke.get(timeout=0.3)
            except queue.Empty:
                if time.time() - anfang > 3 and not alles:
                    sag("fehler", grund="mikrofon", text="Vom Mikrofon kommt kein Ton.")
                    return None
                continue
            alles.append(s)
            jetzt, laut = len(alles) * 0.05, float(np.sqrt((s ** 2).mean()))
            grund.append(laut)
            schwelle = max(0.004, 3 * sorted(grund)[len(grund) // 5])  # Grundrauschen des Raums
            if laut > schwelle:
                gesprochen, zuletzt = gesprochen + 0.05, jetzt
            k += 1
            if k % 2 == 0:
                sag("pegel", wert=round(min(1.0, laut * 8), 2))
            if gesprochen >= 0.2 and jetzt - zuletzt > RUHIG or jetzt > LANG:
                break
            if gesprochen < 0.2 and jetzt > STILL:
                stumm = max(grund) < 1e-5
                sag("fehler", grund="still", text="Das Mikrofon liefert nur Stille. Ist es stumm geschaltet oder in den Windows-Einstellungen unter „Datenschutz“ gesperrt?" if stumm else "Ich habe nichts gehört.")
                return None
    finally:
        strom.abort(); strom.close()
    return (np.concatenate(alles), rate) if alles else None


def main():
    befehle = queue.Queue()

    def lesen():
        for z in sys.stdin:
            try:
                befehle.put(json.loads(z))
            except ValueError:
                pass
        befehle.put(None)  # FreeCAD ist zu
    threading.Thread(target=lesen, daemon=True).start()
    try:
        r = erkenner()
    except Exception as x:
        sag("fehler", grund="laden", text=f"Die Spracherkennung lässt sich nicht laden ({type(x).__name__}).")
        return
    sag("bereit")
    while True:
        b = befehle.get()
        if b is None:
            return
        try:
            if b["tun"] == "an":
                a = aufnehmen(befehle)
            elif b["tun"] == "datei":
                import wave
                import numpy as np
                with wave.open(b["pfad"]) as w:
                    a = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype("float32") / 32768, w.getframerate()
            else:
                continue
            if a:
                sag("rechnet")
                sag("text", text=schreibe_mit(r, *a))
        except Exception as x:
            sag("fehler", grund="", text=f"Die Spracheingabe hat nicht geklappt ({type(x).__name__}: {x}).")


if __name__ == "__main__":
    main()
