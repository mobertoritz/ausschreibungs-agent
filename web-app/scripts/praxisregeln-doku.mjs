// Schreibt PRAXISREGELN.md aus public/cad/praxisregeln.js. Aufruf: node scripts/praxisregeln-doku.mjs
import { writeFileSync } from "node:fs";
import { alsText } from "../public/cad/praxisregeln.js";
writeFileSync(new URL("../PRAXISREGELN.md", import.meta.url), alsText());
