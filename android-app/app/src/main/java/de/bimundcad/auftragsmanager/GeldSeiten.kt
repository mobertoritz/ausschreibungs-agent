package de.bimundcad.auftragsmanager

import android.app.Activity
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.LocalDate

private fun bereichFarbe(k: String) = Color(Geld.BEREICHE[k]?.farbe ?: 0xFF999999)

@Composable
private fun Punkt(farbe: Color) {
    Box(Modifier.size(9.dp).background(farbe, CircleShape))
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun GeldSeite(m: AppModel, onBuchung: (id: String?, art: String) -> Unit) {
    val c = LocalContext.current
    val alle = m.buchungen
    val jahr = m.geldJahr
    val nz = m.geldNachZahlung
    fun imBereich(b: Buchung) = m.geldBereich == "alle" || b.bereich == m.geldBereich
    val imJahr = alle.filter { it.imJahr(jahr, nz) }
    val ein = imJahr.filter { it.einnahme }
    val aus = imJahr.filter { !it.einnahme }
    val einB = ein.filter(::imBereich)
    val ausB = aus.filter(::imBereich)
    val offen = alle.filter { it.einnahme && it.status == "offen" && imBereich(it) }
    val vorjahrEin = alle.filter { it.einnahme && it.imJahr(jahr - 1, nz) && imBereich(it) }
    val kuJahr = netto(alle.filter { it.einnahme && it.imJahr(jahr, false) })
    val kuVorjahr = netto(alle.filter { it.einnahme && it.imJahr(jahr - 1, false) })
    val jahre = (setOf(jahr, LocalDate.now().year) + alle.mapNotNull { it.datum.take(4).toIntOrNull() }).sortedDescending()

    LazyColumn(Modifier.fillMaxSize()) {
        item {
            Column(Modifier.padding(horizontal = 10.dp, vertical = 6.dp)) {
                if (m.mitServer && m.geldAmServer == false) Hinweis(
                    "Dein Server kennt die Buchhaltung noch nicht (das Web-App-Update ist noch nicht übernommen). " +
                        "Du kannst trotzdem schon erfassen: Die App hebt die Buchungen auf und überträgt sie, sobald der Server so weit ist."
                )
                if (!m.mitServer) Hinweis(
                    "Ohne Server bleiben die Buchungen nur auf diesem Handy. Mit Server (Einstellungen) sind sie auch am PC in der Web-App."
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Auswahl(jahr.toString(), jahre.map { it.toString() }) { m.geldJahr = it.toInt() }
                    Auswahl(m.geldBereich, listOf("alle") + Geld.BEREICHE.keys,
                        anzeige = { if (it == "alle") "Beide Bereiche" else Geld.BEREICHE[it]!!.kurz }) { m.geldBereich = it }
                    Auswahl(if (nz) "zahlung" else "rechnung", listOf("rechnung", "zahlung"),
                        anzeige = { if (it == "zahlung") "nach Zahlungseingang" else "nach Rechnungsdatum" }) { m.geldBasisSetzen(it == "zahlung") }
                }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 4.dp)) {
                    Button(onClick = { onBuchung(null, "einnahme") }) { Text("+ Rechnung") }
                    OutlinedButton(onClick = { onBuchung(null, "ausgabe") }) { Text("+ Ausgabe") }
                    TextButton(onClick = { drucken(c as Activity, euerHtml(alle, jahr), "EÜR $jahr") }) { Text("EÜR $jahr") }
                }
            }
        }
        item {
            Row(
                Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                val vgl = if (vorjahrEin.isNotEmpty()) {
                    val d = summe(einB) - summe(vorjahrEin)
                    (if (d >= 0) "+" else "") + euro(d).ifEmpty { "0 €" } + " zu ${jahr - 1}"
                } else "${einB.size} Rechnungen"
                Kachel(eur(summe(einB)), "Einnahmen $jahr\n$vgl", Gruen)
                if (m.geldBereich == "alle") Geld.BEREICHE.forEach { (k, v) ->
                    val l = ein.filter { it.bereich == k }
                    Kachel(eur(summe(l)), "${v.name}\n${l.size} Rechnungen", bereichFarbe(k))
                }
                Kachel(eur(summe(offen)), "Offene Rechnungen\n${offen.size} nicht bezahlt", if (offen.any { it.ueberfaellig }) Rot else Akzent)
                Kachel(eur(summe(ausB)), "Ausgaben $jahr\n${ausB.size} Belege", Color(0xFF6B7785))
                Kachel(eur(summe(einB) - summe(ausB)), "Überschuss\nEinnahmen − Ausgaben")
            }
        }
        if (alle.isEmpty()) item {
            Hinweis("Noch keine Buchungen. Lege Rechnungen mit „+ Rechnung“ an. Am PC kannst du in der Web-App (Reiter Geld) auch eine Liste aus Excel/CSV einlesen.",
                Modifier.padding(10.dp))
        }
        item { Abschnitt("Einnahmen pro Monat $jahr") }
        item { MonatsBalken(einB, nz) }
        item { Abschnitt("Kleinunternehmer-Grenze") }
        item { KuKarte(kuJahr, kuVorjahr, jahr) }
        if (einB.isNotEmpty()) {
            item { Abschnitt("Kunden $jahr") }
            item { Rangliste(einB.groupBy { it.partner.ifEmpty { "(ohne Namen)" } }) }
        }
        if (ausB.isNotEmpty()) {
            item { Abschnitt("Ausgaben nach Art $jahr") }
            item { Rangliste(ausB.groupBy { it.kategorie.ifEmpty { "Sonstiges" } }) }
        }
        item {
            Row(Modifier.padding(start = 10.dp, top = 14.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("einnahme" to "Rechnungen (${einB.size})", "ausgabe" to "Ausgaben (${ausB.size})", "offen" to "Offen (${offen.size})")
                    .forEach { (k, t) ->
                        if (m.geldListe == k) FilledTonalButton(onClick = {}) { Text(t, fontSize = 13.sp) }
                        else OutlinedButton(onClick = { m.geldListe = k }) { Text(t, fontSize = 13.sp) }
                    }
            }
        }
        val liste = when (m.geldListe) {
            "ausgabe" -> ausB
            "offen" -> offen
            else -> einB
        }.sortedByDescending { it.datum }
        if (liste.isEmpty()) item { Text("Keine Einträge.", color = Grau, fontSize = 13.sp, modifier = Modifier.padding(14.dp)) }
        items(liste, key = { it.id }) { b -> BuchungKarte(m, b) { onBuchung(b.id, b.art) } }
        item {
            Text(
                "Übersicht für dich, keine Steuerberatung. Beträge sind Rechnungsbeträge (bei Kleinunternehmern ohne Umsatzsteuer). " +
                    "Stornierte Rechnungen zählen nicht mit. Fahrtkosten berechnest du am PC in der Web-App (Geld → ⋯).",
                fontSize = 12.sp, color = Grau, modifier = Modifier.padding(14.dp)
            )
            Spacer(Modifier.height(30.dp))
        }
    }
}

@Composable
private fun Hinweis(text: String, modifier: Modifier = Modifier) {
    Text(
        text, fontSize = 13.sp, color = Color(0xFF744210),
        modifier = modifier.fillMaxWidth().padding(bottom = 6.dp)
            .background(Color(0xFFFFF8E1), RoundedCornerShape(6.dp)).padding(8.dp)
    )
}

/** Gestapelte Balken je Monat, Farbe je Bereich */
@Composable
private fun MonatsBalken(liste: List<Buchung>, nachZahlung: Boolean) {
    val proMonat = (1..12).map { mo ->
        Geld.BEREICHE.keys.associateWith { k ->
            summe(liste.filter { it.bereich == k && it.stichtag(nachZahlung).drop(5).take(2).toIntOrNull() == mo })
        }
    }
    val max = proMonat.maxOf { it.values.sum() }.coerceAtLeast(1.0)
    Column(Modifier.padding(horizontal = 12.dp)) {
        Row(Modifier.fillMaxWidth().height(130.dp), verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
            proMonat.forEach { werte ->
                Column(Modifier.weight(1f).fillMaxHeight(), verticalArrangement = Arrangement.Bottom) {
                    val gesamt = werte.values.sum()
                    if (gesamt > 0) Text(kurz(gesamt), fontSize = 8.sp, color = Grau, maxLines = 1, softWrap = false, modifier = Modifier.align(Alignment.CenterHorizontally))
                    werte.entries.reversed().forEach { (k, v) ->
                        if (v > 0) Box(
                            Modifier.fillMaxWidth().height((110 * v / max).dp.coerceAtLeast(2.dp))
                                .background(bereichFarbe(k), RoundedCornerShape(2.dp))
                        )
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
            Geld.MONATE.forEach { Text(it, fontSize = 9.sp, color = Grau, modifier = Modifier.weight(1f), maxLines = 1) }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(top = 4.dp)) {
            Geld.BEREICHE.forEach { (k, v) ->
                Row(verticalAlignment = Alignment.CenterVertically) { Punkt(bereichFarbe(k)); Text(" ${v.kurz}", fontSize = 12.sp) }
            }
        }
    }
}

private fun kurz(v: Double) = if (v >= 1000) String.format(java.util.Locale.GERMANY, "%.1fT", v / 1000) else "${v.toInt()}"

@Composable
private fun KuKarte(umsatz: Double, vorjahr: Double, jahr: Int) {
    val (stufe, text) = kuHinweis(umsatz, jahr)
    val farbe = listOf(Gruen, Color(0xFFB7791F), Rot)[stufe]
    val anteil = (umsatz / Geld.KU_GRENZE_VORJAHR).coerceIn(0.0, 1.0).toFloat()
    Column(Modifier.padding(horizontal = 12.dp)) {
        Text("${eur(umsatz)} Umsatz $jahr, beide Bereiche zusammen", fontWeight = FontWeight.Bold)
        Box(Modifier.fillMaxWidth().height(12.dp).padding(vertical = 2.dp).background(Hell, RoundedCornerShape(4.dp))) {
            Box(Modifier.fillMaxWidth(anteil).fillMaxHeight().background(farbe, RoundedCornerShape(4.dp)))
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("0 €", fontSize = 11.sp, color = Grau); Text("25.000 €", fontSize = 11.sp, color = Grau)
        }
        Text((if (stufe == 0) "✓ " else "⚠ ") + text, color = farbe, fontSize = 13.sp)
        if (vorjahr > 0) Text("${jahr - 1}: ${eur(vorjahr)}", fontSize = 12.sp, color = Grau)
        Text("Regel seit 2025: Vorjahr höchstens 25.000 €, laufendes Jahr höchstens 100.000 € (netto). Beide Tätigkeiten zählen zusammen.",
            fontSize = 11.sp, color = Grau)
    }
}

@Composable
private fun Rangliste(gruppen: Map<String, List<Buchung>>) {
    val l = gruppen.mapValues { summe(it.value) }.toList().sortedByDescending { it.second }
    val max = l.firstOrNull()?.second?.coerceAtLeast(1.0) ?: 1.0
    Column(Modifier.padding(horizontal = 12.dp)) {
        l.take(8).forEach { (name, s) ->
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 2.dp)) {
                Column(Modifier.weight(1f)) {
                    Text(name, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Box(Modifier.fillMaxWidth((s / max).toFloat().coerceAtLeast(0.02f)).height(6.dp).background(Akzent.copy(alpha = 0.6f), RoundedCornerShape(3.dp)))
                }
                Text(eur(s), fontSize = 13.sp, modifier = Modifier.padding(start = 8.dp))
            }
        }
        if (l.size > 8) Text("… und ${l.size - 8} weitere", fontSize = 12.sp, color = Grau)
    }
}

@Composable
private fun BuchungKarte(m: AppModel, b: Buchung, onClick: () -> Unit) {
    Card(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 3.dp),
        colors = CardDefaults.cardColors(containerColor = if (b.status == "storniert") Color(0xFFF7F7F7) else Color.White),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) {
        Row(Modifier.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.width(4.dp).height(36.dp).background(bereichFarbe(b.bereich), RoundedCornerShape(2.dp)))
            Column(Modifier.weight(1f).padding(start = 8.dp)) {
                Text(b.partner.ifEmpty { "(ohne Namen)" }, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    color = if (b.status == "storniert") Grau else Color.Unspecified)
                val meta = listOf(de(b.datumD), if (b.nummer.isNotEmpty()) "Nr. ${b.nummer}" else "", b.beschreibung, b.kategorie)
                    .filter { it.isNotEmpty() }.joinToString(" · ")
                Text(meta, fontSize = 12.sp, color = Color(0xFF555555), maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(eur(b.betrag), fontWeight = FontWeight.Bold, color = if (b.einnahme) Color.Unspecified else Color(0xFF6B7785))
                if (b.einnahme) when {
                    b.status == "offen" -> TextButton(onClick = { m.bezahlt(b.id) }, contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp)) {
                        Text(if (b.ueberfaellig) "überfällig · bezahlt?" else "offen · bezahlt?", fontSize = 11.sp, color = if (b.ueberfaellig) Rot else Akzent)
                    }
                    b.status == "bezahlt" -> Text("bezahlt ${de(alsDatum(b.bezahltAm))}", fontSize = 11.sp, color = Gruen)
                    else -> Text("storniert", fontSize = 11.sp, color = Grau)
                }
            }
        }
    }
}

// ======================= Rechnung / Ausgabe bearbeiten =======================

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun BuchungSeite(m: AppModel, id: String?, art: String, onWeg: () -> Unit) {
    val alt = m.buchung(id)
    val start = alt ?: Buchung(
        id = "", art = art, bereich = if (m.geldBereich == "alle") "planung" else m.geldBereich,
        datum = LocalDate.now().toString(), status = if (art == "einnahme") "offen" else "bezahlt",
        kategorie = if (art == "ausgabe") "Sonstiges" else "",
    )
    val ein = start.einnahme
    var bereich by remember { mutableStateOf(start.bereich) }
    var datum by remember { mutableStateOf(start.datum) }
    var partner by remember { mutableStateOf(start.partner) }
    var nummer by remember { mutableStateOf(if (alt == null && ein) naechsteNummer(m.buchungen, start.bereich) else start.nummer) }
    var beschreibung by remember { mutableStateOf(start.beschreibung) }
    var kategorie by remember { mutableStateOf(start.kategorie) }
    var betrag by remember { mutableStateOf(if (start.betrag != 0.0) eurFeld(start.betrag) else "") }
    var ust by remember { mutableStateOf(if (start.ust != 0.0) eurFeld(start.ust) else "") }
    var status by remember { mutableStateOf(start.status) }
    var bezahltAm by remember { mutableStateOf(start.bezahltAm) }
    var beleg by remember { mutableStateOf(start.beleg) }
    var notiz by remember { mutableStateOf(start.notiz) }
    var loeschen by remember { mutableStateOf(false) }
    var fehler by remember { mutableStateOf("") }
    val bekannte = remember { m.buchungen.filter { it.art == start.art }.map { it.partner }.filter { it.isNotEmpty() }.distinct().sorted() }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp)) {
        Text(if (alt == null) (if (ein) "Neue Rechnung" else "Neue Ausgabe") else (if (ein) "Rechnung" else "Ausgabe"),
            fontWeight = FontWeight.Bold, fontSize = 18.sp)
        Auswahl(bereich, Geld.BEREICHE.keys.toList(), beschriftung = "Bereich",
            anzeige = { "${Geld.BEREICHE[it]!!.name} (${Geld.BEREICHE[it]!!.form})" }, modifier = Modifier.padding(vertical = 4.dp)) {
            if (alt == null && ein && nummer == naechsteNummer(m.buchungen, bereich)) nummer = naechsteNummer(m.buchungen, it)
            bereich = it
        }
        DatumFeld(if (ein) "Rechnungsdatum" else "Datum", datum) { datum = it }
        OutlinedTextField(partner, { partner = it }, label = { Text(if (ein) "Kunde" else "Lieferant / Händler") },
            singleLine = true, modifier = Modifier.fillMaxWidth())
        val vorschlaege = bekannte.filter { partner.length >= 1 && it.contains(partner, true) && it != partner }.take(4)
        if (vorschlaege.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            vorschlaege.forEach { v -> TextButton(onClick = { partner = v }) { Text(v, fontSize = 12.sp) } }
        }
        OutlinedTextField(nummer, { nummer = it }, label = { Text(if (ein) "Rechnungsnummer" else "Belegnummer (optional)") },
            singleLine = true, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(beschreibung, { beschreibung = it }, label = { Text(if (ein) "Leistung" else "Wofür") },
            modifier = Modifier.fillMaxWidth())
        if (!ein) Auswahl(kategorie.ifEmpty { "Sonstiges" }, Geld.AUSGABE_KAT, beschriftung = "Art", modifier = Modifier.padding(vertical = 4.dp)) { kategorie = it }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(betrag, { betrag = it }, label = { Text("Betrag (€)") }, singleLine = true, placeholder = { Text("450,00") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.weight(1f))
            OutlinedTextField(ust, { ust = it }, label = { Text("darin USt (€)") }, singleLine = true,
                placeholder = { Text(if (ein) "0" else "laut Beleg") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.weight(1f))
        }
        if (ein) Auswahl(status, Geld.STATUS, beschriftung = "Status", modifier = Modifier.padding(vertical = 4.dp)) {
            status = it
            if (it == "bezahlt" && bezahltAm.isEmpty()) bezahltAm = LocalDate.now().toString()
        }
        if (!ein || status == "bezahlt") DatumFeld(if (ein) "Bezahlt am" else "Bezahlt am (leer = Belegdatum)", bezahltAm) { bezahltAm = it }
        OutlinedTextField(beleg, { beleg = it }, label = { Text("Beleg / Dateiname (optional)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(notiz, { notiz = it }, label = { Text("Notiz") }, minLines = 2, modifier = Modifier.fillMaxWidth())
        if (fehler.isNotEmpty()) Text(fehler, color = Rot, fontSize = 13.sp)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
            Button(onClick = {
                val betr = alsEuro(betrag) ?: 0.0
                when {
                    datum.isEmpty() -> fehler = "Bitte ein Datum eingeben."
                    betr == 0.0 -> fehler = "Bitte einen Betrag eingeben."
                    else -> {
                        val st = if (ein) status else "bezahlt"
                        m.buchungSpeichern(start.copy(
                            bereich = bereich, datum = datum, partner = partner.trim(), nummer = nummer.trim(),
                            beschreibung = beschreibung.trim(), kategorie = if (ein) "" else kategorie.ifEmpty { "Sonstiges" },
                            betrag = betr, ust = alsEuro(ust) ?: 0.0, status = st,
                            bezahltAm = if (ein && st == "bezahlt" && bezahltAm.isEmpty()) datum else if (ein && st != "bezahlt") "" else bezahltAm,
                            beleg = beleg.trim(), notiz = notiz.trim(),
                        ))
                        m.meldung = "Gespeichert."
                        onWeg()
                    }
                }
            }) { Text("Speichern") }
            if (alt != null) TextButton(onClick = { loeschen = true }) { Text("Löschen", color = Rot) }
        }
        if (ein && alt != null && alt.status == "offen") {
            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            Text("Tipp: Zahlung eingegangen? Status „bezahlt“ wählen oder in der Liste auf „bezahlt?“ tippen.", fontSize = 12.sp, color = Grau)
        }
        Spacer(Modifier.height(40.dp))
    }
    if (loeschen) AlertDialog(
        onDismissRequest = { loeschen = false },
        title = { Text("Wirklich löschen?") },
        text = { Text("Die Buchung wird auch am PC gelöscht. Für eine falsche Rechnung ist „storniert“ meist besser, dann bleibt die Nummer nachvollziehbar.") },
        confirmButton = { Button(onClick = { loeschen = false; m.buchungLoeschen(alt!!.id); onWeg() }) { Text("Löschen") } },
        dismissButton = { TextButton(onClick = { loeschen = false }) { Text("Abbrechen") } },
    )
}

private fun eurFeld(v: Double) = String.format(java.util.Locale.GERMANY, "%.2f", v)
