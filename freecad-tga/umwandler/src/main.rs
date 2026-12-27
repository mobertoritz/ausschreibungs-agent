//! Wandelt eine Revit-Projektdatei in eine IFC-Datei um: `rvt-nach-ifc EIN.rvt AUS.ifc`
//!
//! Das Lesen macht BIMCraft (<https://github.com/ipedrax/bimcraft>, Apache-2.0). Hier kommt nur dazu, was das TGA-CAD braucht:
//! - Glasfassaden bekommen einen dünnen Körper. BIMCraft gibt sie ohne Form aus, dann blieben die Räume dahinter offen.
//! - Auf der Standardausgabe steht genau eine Zeile JSON:
//!   `{"revit":2024,"glas":12,"hinweise":["…"]}` oder `{"fehler":"version","revit":2014,"text":"…"}`
//!
//! Rückgabe: 0 = umgewandelt, 1 = Datei nicht lesbar (Grund steht in `fehler`), 2 = falsch aufgerufen.

use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::Path;
use std::process::ExitCode;

use bimcraft_core::ifc;
use bimcraft_core::model::{Element, Location, Model, Wall, WallType};
use bimcraft_rvt::{Error, Limits, Revit};
use serde_json::{Value, json};

/// Diese Fassungen kann der eingebaute Stand von BIMCraft lesen.
const FASSUNGEN: std::ops::RangeInclusive<u32> = 2015..=2027;
/// Name und Dicke der dünnen Wand, die für eine Glasfassade steht.
const GLAS: &str = "Glasfassade";
const GLAS_DICKE: f64 = 100.0;

fn main() -> ExitCode {
    let a: Vec<_> = std::env::args_os().collect();
    let [_, ein, aus] = a.as_slice() else {
        eprintln!("Aufruf: rvt-nach-ifc EIN.rvt AUS.ifc");
        return ExitCode::from(2);
    };
    // Eine kaputte Datei darf den Leser stolpern lassen, die Antwort bleibt trotzdem lesbar.
    std::panic::set_hook(Box::new(|p| eprintln!("{p}")));
    let antwort = catch_unwind(AssertUnwindSafe(|| umwandeln(Path::new(ein), Path::new(aus))))
        .unwrap_or_else(|_| Err(json!({"fehler": "absturz", "text": "reader panicked"})));
    let (wert, code) = match antwort {
        Ok(w) => (w, 0),
        Err(w) => (w, 1),
    };
    println!("{wert}");
    ExitCode::from(code)
}

fn umwandeln(ein: &Path, aus: &Path) -> Result<Value, Value> {
    let fehler = |art: &str, text: String| json!({"fehler": art, "text": text});
    if std::fs::metadata(ein).map_err(|e| fehler("lesen", e.to_string()))?.len() == 0 {
        return Err(fehler("leer", "empty file".into()));
    }
    let lese = |e: Error| {
        let art = match e {
            Error::NotRevit(_) => "kein-revit",
            Error::TooBig { .. } | Error::TooMuch { .. } => "zu-gross",
            Error::Io(_) => "lesen",
            _ => "beschaedigt",
        };
        fehler(art, e.to_string())
    };
    let revit = Revit::open(ein, Limits::default()).map_err(lese)?.basic_file_info().map_err(lese)?.release;
    let mit_jahr = |art: &str, text: String| json!({"fehler": art, "revit": revit, "text": text});
    if !FASSUNGEN.contains(&revit) {
        return Err(mit_jahr("version", format!("Revit {revit}")));
    }
    let mut haus = bimcraft_rvt::import_path(ein, "Revit").map_err(|t| mit_jahr("beschaedigt", t))?;
    let glas = glas_mit_koerper(&mut haus.model);
    let text = als_fassade(&ifc::export(&haus.model));
    std::fs::write(aus, text).map_err(|e| mit_jahr("schreiben", e.to_string()))?;
    Ok(json!({"revit": revit, "glas": glas, "hinweise": haus.skipped}))
}

/// Gibt jeder Glasfassade einen dünnen Wandkörper und liefert ihre Zahl. Glas, das in einer gemauerten Wand sitzt, bleibt,
/// wie es ist: Dort schließt schon die Wand den Raum.
fn glas_mit_koerper(m: &mut Model) -> usize {
    let ist_glas = |w: &Wall| m.types.wall.get(&w.type_name).is_some_and(|t| t.curtain.is_some());
    let waende: Vec<(u64, &Wall)> = m.elements.iter().filter_map(|(id, e)| if let Element::Wall(w) = e { Some((*id, w)) } else { None }).collect();
    let fest: Vec<&Wall> = waende.iter().map(|x| x.1).filter(|w| !ist_glas(w)).collect();
    let steckt = |g: &Wall| {
        fest.iter().any(|w| {
            let dicke = m.types.wall.get(&w.type_name).map_or(0.0, |t| t.thickness);
            w.arc == 0.0
                && m.own_base(w) < m.own_top(g) - 100.0
                && m.own_top(w) > m.own_base(g) + 100.0
                && [0.1, 0.5, 0.9].iter().all(|&t| auf_wand(g.start + (g.end - g.start) * t, w, dicke / 2.0 + 50.0))
        })
    };
    let neu: Vec<u64> = waende.iter().filter(|(_, w)| ist_glas(w) && !steckt(w)).map(|x| x.0).collect();
    if neu.is_empty() {
        return 0;
    }
    m.types.wall.insert(GLAS.into(), WallType { thickness: GLAS_DICKE, layers: Vec::new(), curtain: None, framing: None });
    for id in &neu {
        if let Some(Element::Wall(w)) = m.elements.get_mut(*id) {
            w.type_name = GLAS.into();
            w.location = Location::Centre;
        }
    }
    neu.len()
}

/// Die dünnen Wände heißen in der IFC wieder Fassade. Das CAD zeichnet sie dann als Außenwand mit großem Fenster.
/// IFCWALL und IFCCURTAINWALL haben in IFC4 dieselben neun Angaben.
fn als_fassade(text: &str) -> String {
    let name = format!("'{GLAS}'");
    text.split_inclusive('\n')
        .map(|z| if z.contains("=IFCWALL(") && z.contains(&name) { z.replacen("=IFCWALL(", "=IFCCURTAINWALL(", 1) } else { z.to_string() })
        .collect()
}

/// Liegt der Punkt höchstens `weit` mm neben der Wandachse und zwischen den Wandenden?
fn auf_wand(p: bimcraft_core::geom::P2, w: &Wall, weit: f64) -> bool {
    let (d, q) = (w.end - w.start, p - w.start);
    let l = d.0.hypot(d.1);
    if l < 1.0 {
        return false;
    }
    let (laengs, quer) = ((q.0 * d.0 + q.1 * d.1) / l, (q.0 * d.1 - q.1 * d.0) / l);
    quer.abs() <= weit && (-1.0..=l + 1.0).contains(&laengs)
}
