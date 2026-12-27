"""Bedient ein TGA-Fenster in unsichtbarem Chromium, während FreeCAD weiterläuft (Fernsteuerung über das Prüfprotokoll des Browsers)."""
import base64, json, os, shutil, socket, struct, subprocess, tempfile, time, urllib.request
from maus import ruhe


class Seite:
    def __init__(self, adresse, breite=640, hoehe=940, port=9341):
        self.lauf = subprocess.Popen([os.environ.get("CHROMIUM") or shutil.which("chromium") or "/opt/pw-browsers/chromium", "--headless=new", "--no-sandbox", f"--remote-debugging-port={port}", f"--window-size={breite},{hoehe}",
                                      "--user-data-dir=" + tempfile.mkdtemp(), adresse], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.nr, self.antworten, self.fehler, self.rest, ende = 0, {}, [], b"", time.time() + 20
        while True:
            try:
                ziel = next(z for z in json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=2)) if z["type"] == "page")
                break
            except (OSError, StopIteration, ValueError):
                if time.time() > ende:
                    raise
                ruhe(150)
        self.s = socket.create_connection(("127.0.0.1", port), 10)
        self.s.sendall(f"GET {ziel['webSocketDebuggerUrl'].split(str(port), 1)[1]} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {base64.b64encode(os.urandom(16)).decode()}\r\nSec-WebSocket-Version: 13\r\n\r\n".encode())
        kopf = b""
        while b"\r\n\r\n" not in kopf:
            kopf += self.s.recv(1)
        self.s.setblocking(False)
        self.ruf("Runtime.enable"); self.ruf("Emulation.setDeviceMetricsOverride", width=breite, height=hoehe, deviceScaleFactor=1, mobile=False)

    def _lesen(self):
        try:
            while True:
                t = self.s.recv(1 << 20)
                if not t:
                    break
                self.rest += t
        except BlockingIOError:
            pass
        while len(self.rest) > 1:
            n, k = self.rest[1] & 127, 2
            if n == 126:
                n, k = struct.unpack(">H", self.rest[2:4])[0], 4
            elif n == 127:
                n, k = struct.unpack(">Q", self.rest[2:10])[0], 10
            if len(self.rest) < k + n:
                return
            d, self.rest = json.loads(self.rest[k:k + n]), self.rest[k + n:]
            if "id" in d:
                self.antworten[d["id"]] = d
            elif d.get("method") == "Runtime.exceptionThrown":
                self.fehler.append(d["params"]["exceptionDetails"].get("exception", {}).get("description", "?"))
            elif d.get("method") == "Runtime.consoleAPICalled" and d["params"]["type"] == "error":
                self.fehler.append(" ".join(str(a.get("value") or a.get("description")) for a in d["params"]["args"]))

    def ruf(self, was, **k):
        self.nr += 1; nr = self.nr; t = json.dumps({"id": nr, "method": was, "params": k}).encode(); m = os.urandom(4)
        laenge = bytes([128 | len(t)]) if len(t) < 126 else b"\xfe" + struct.pack(">H", len(t)) if len(t) < 65536 else b"\xff" + struct.pack(">Q", len(t))
        self.s.setblocking(True); self.s.sendall(b"\x81" + laenge + m + bytes(b ^ m[i % 4] for i, b in enumerate(t))); self.s.setblocking(False)
        ende = time.time() + 30
        while nr not in self.antworten:
            if time.time() > ende:
                raise TimeoutError(was)
            ruhe(20); self._lesen()  # FreeCAD muss weiterlaufen, sonst bekommt das Fenster keine Antwort
        return self.antworten.pop(nr).get("result", {})

    def js(self, text):
        r = self.ruf("Runtime.evaluate", expression=text, returnByValue=True, awaitPromise=True)
        if "exceptionDetails" in r:
            raise RuntimeError(r["exceptionDetails"].get("exception", {}).get("description"))
        return r.get("result", {}).get("value")

    def text(self):
        return self.js("(document.querySelector('#seite')||{}).innerText") or ""  # leer, solange die Seite noch lädt

    def klick(self, wahl):
        """Echter Mausklick auf die Mitte des Elements"""
        o = self.js(f"(()=>{{const e=document.querySelector({json.dumps(wahl)});if(!e||e.disabled)return null;e.scrollIntoView({{block:'center'}});const r=e.getBoundingClientRect();return [r.x+Math.min(r.width/2,60),r.y+r.height/2]}})()")
        if not o:
            raise LookupError("nicht da oder gesperrt: " + wahl)
        for art in ("mousePressed", "mouseReleased"):
            self.ruf("Input.dispatchMouseEvent", type=art, x=o[0], y=o[1], button="left", clickCount=1)

    def foto(self, datei):
        os.makedirs(os.path.dirname(datei), exist_ok=True)
        with open(datei, "wb") as f:
            f.write(base64.b64decode(self.ruf("Page.captureScreenshot", format="png")["data"]))

    def zu(self):
        self.s.close(); self.lauf.terminate(); self.lauf.wait()
