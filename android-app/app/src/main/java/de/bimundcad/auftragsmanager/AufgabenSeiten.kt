package de.bimundcad.auftragsmanager

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.LocalDate

fun prioFarbe(p: Int) = when (p) {
    1 -> Color(0xFFD1453B)
    2 -> Color(0xFFEB8909)
    3 -> Color(0xFF246FE0)
    else -> Color(0xFF9E9E9E)
}

/** Runder Haken wie bei Todoist, Rand in Prioritätsfarbe */
@Composable
fun Haken(a: Aufgabe, onClick: () -> Unit) {
    val f = prioFarbe(a.prioritaet)
    Box(
        Modifier.padding(end = 10.dp).size(24.dp).clickable(onClick = onClick)
            .semantics { contentDescription = if (a.erledigt) "Wieder öffnen" else "Abhaken" }
            .background(if (a.erledigt) f else f.copy(alpha = if (a.prioritaet < 4) 0.10f else 0f), CircleShape)
            .border(2.dp, f, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        if (a.erledigt) Icon(Icons.Filled.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
    }
}

@Composable
fun AufgabeZeile(m: AppModel, a: Aufgabe, mitDatum: Boolean = true, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 14.dp, vertical = 9.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Haken(a) { m.abhaken(a.id) }
        Column(Modifier.weight(1f)) {
            Text(
                a.titel, fontSize = 15.sp, maxLines = 2, overflow = TextOverflow.Ellipsis,
                color = if (a.erledigt) Grau else Color.Unspecified,
                textDecoration = if (a.erledigt) TextDecoration.LineThrough else null,
            )
            if (a.notiz.isNotEmpty()) Text(a.notiz, fontSize = 12.sp, color = Grau, maxLines = 1, overflow = TextOverflow.Ellipsis)
            val teile = mutableListOf<Pair<String, Color>>()
            if (mitDatum && a.faelligD != null) teile.add(datumKurz(a.faelligD) to if (a.ueberfaellig) Rot else Gruen)
            if (a.wiederholung.isNotEmpty()) teile.add("↻ " + (Aufgabe.WIEDERHOLUNG[a.wiederholung] ?: "") to Grau)
            if (teile.isNotEmpty() || a.projekt.isNotEmpty()) Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                teile.forEach { (t, f) -> Text(t, fontSize = 12.sp, color = f) }
                Spacer(Modifier.weight(1f))
                if (a.projekt.isNotEmpty()) Text("# ${a.projekt}", fontSize = 12.sp, color = Grau, maxLines = 1)
            }
        }
    }
    HorizontalDivider(Modifier.padding(start = 48.dp), color = Color(0xFFEEEEEE))
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AufgabenSeite(m: AppModel, onAufgabe: (String) -> Unit) {
    var eingabe by remember { mutableStateOf("") }
    var projektFilter by remember { mutableStateOf("Alle") }
    val heute = LocalDate.now()
    val vorschau = if (eingabe.isNotBlank()) schnellEingabe(eingabe) else null
    val projekte = m.aufgaben.map { it.projekt }.filter { it.isNotEmpty() }.distinct().sorted()
    val offen = m.aufgaben.filter { !it.erledigt && (projektFilter == "Alle" || it.projekt == projektFilter) }
    val sortiert = compareBy<Aufgabe>({ it.faelligD ?: LocalDate.MAX }, { it.prioritaet }, { it.reihenfolge })

    fun anlegen() {
        val v = vorschau ?: return
        if (v.titel.isBlank()) return
        // In "Heute" ohne Datum eingegeben: heute fällig (wie bei Todoist)
        val f = if (v.faellig.isEmpty() && m.todoAnsicht == "Heute") heute.toString() else v.faellig
        val p = if (v.projekt.isEmpty() && projektFilter != "Alle") projektFilter else v.projekt
        m.aufgabeSpeichern(v.copy(faellig = f, projekt = p))
        eingabe = ""
    }

    Column(Modifier.fillMaxSize()) {
        if (m.mitServer && m.aufgabenAmServer == false) Text(
            "Dein Server kennt die To-dos noch nicht (Web-App-Update fehlt noch). Die Aufgaben bleiben so lange auf dem Handy und werden danach übertragen.",
            fontSize = 12.sp, color = Color(0xFF744210),
            modifier = Modifier.fillMaxWidth().background(Color(0xFFFFF8E1)).padding(8.dp)
        )
        OutlinedTextField(
            eingabe, { eingabe = it },
            placeholder = { Text("Aufgabe hinzufügen …", fontSize = 14.sp) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
            keyboardActions = KeyboardActions(onDone = { anlegen() }),
            trailingIcon = { if (eingabe.isNotBlank()) IconButton(onClick = { anlegen() }) { Icon(Icons.AutoMirrored.Filled.Send, "Hinzufügen") } },
            modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 4.dp),
        )
        if (vorschau != null && (vorschau.faellig.isNotEmpty() || vorschau.prioritaet < 4 || vorschau.projekt.isNotEmpty() || vorschau.wiederholung.isNotEmpty())) {
            Row(Modifier.padding(horizontal = 14.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (vorschau.faellig.isNotEmpty()) Etikett(datumKurz(vorschau.faelligD), Gruen)
                if (vorschau.prioritaet < 4) Etikett("Priorität ${vorschau.prioritaet}", prioFarbe(vorschau.prioritaet))
                if (vorschau.projekt.isNotEmpty()) Etikett("# ${vorschau.projekt}", Grau)
                if (vorschau.wiederholung.isNotEmpty()) Etikett("↻ ${Aufgabe.WIEDERHOLUNG[vorschau.wiederholung]}", Grau)
            }
        }
        Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 10.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            val anzahl = mapOf(
                "Heute" to offen.count { it.heute }, "Demnächst" to offen.count { it.faelligD != null && !it.heute },
                "Alle" to offen.size, "Erledigt" to m.aufgaben.count { it.erledigt },
            )
            listOf("Heute", "Demnächst", "Alle", "Erledigt").forEach { a ->
                val t = "$a (${anzahl[a]})"
                if (m.todoAnsicht == a) FilledTonalButton(onClick = {}) { Text(t, fontSize = 13.sp) }
                else OutlinedButton(onClick = { m.todoAnsicht = a }) { Text(t, fontSize = 13.sp) }
            }
            if (projekte.isNotEmpty()) Auswahl(projektFilter, listOf("Alle") + projekte, anzeige = { if (it == "Alle") "Alle Projekte" else "# $it" }) { projektFilter = it }
        }

        LazyColumn(Modifier.fillMaxSize()) {
            fun gruppe(titel: String, liste: List<Aufgabe>, farbe: Color = Color.Unspecified, mitDatum: Boolean = true) {
                if (liste.isEmpty()) return
                item(key = "k$titel") {
                    Text("$titel  ${liste.size}", fontWeight = FontWeight.Bold, fontSize = 14.sp, color = farbe,
                        modifier = Modifier.padding(start = 14.dp, top = 12.dp, bottom = 2.dp))
                }
                items(liste, key = { titel + it.id }) { a -> AufgabeZeile(m, a, mitDatum) { onAufgabe(a.id) } }
            }
            when (m.todoAnsicht) {
                "Heute" -> {
                    gruppe("Überfällig", offen.filter { it.ueberfaellig }.sortedWith(sortiert), Rot)
                    gruppe("Heute · ${de(heute)}", offen.filter { it.faelligD == heute }.sortedWith(sortiert), mitDatum = false)
                    if (offen.none { it.heute }) item {
                        Text("Für heute ist alles erledigt. 🎉", color = Grau, modifier = Modifier.padding(20.dp))
                    }
                }
                "Demnächst" -> {
                    gruppe("Überfällig", offen.filter { it.ueberfaellig }.sortedWith(sortiert), Rot)
                    offen.filter { it.faelligD != null && !it.faelligD!!.isBefore(heute) }.groupBy { it.faelligD!! }
                        .toSortedMap().forEach { (d, l) -> gruppe(datumKurz(d) + if (d.isAfter(heute.plusDays(6))) "" else " · ${de(d)}", l.sortedWith(sortiert), mitDatum = false) }
                }
                "Alle" -> {
                    offen.groupBy { it.projekt }.toSortedMap(compareBy { if (it.isEmpty()) "￿" else it.lowercase() })
                        .forEach { (p, l) -> gruppe(if (p.isEmpty()) "Ohne Projekt" else "# $p", l.sortedWith(sortiert)) }
                    if (offen.isEmpty()) item { Text("Keine offenen Aufgaben.", color = Grau, modifier = Modifier.padding(20.dp)) }
                }
                else -> gruppe("Erledigt", m.aufgaben.filter { it.erledigt && (projektFilter == "Alle" || it.projekt == projektFilter) }
                    .sortedByDescending { it.erledigtAm }.take(100))
            }
            item {
                Text(
                    "Schnelleingabe: heute, morgen, freitag, 24.12., in 3 tagen, nächste woche · !1 bis !4 = Priorität · #Projekt · " +
                        "jeden tag, werktags, jede woche, jeden monat. Kreis antippen = erledigt.",
                    fontSize = 11.sp, color = Grau, modifier = Modifier.padding(14.dp)
                )
                Spacer(Modifier.height(30.dp))
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AufgabeSeite(m: AppModel, id: String, onAuftrag: (String) -> Unit, onWeg: () -> Unit) {
    val a = m.aufgabe(id)
    if (a == null) { Text("Aufgabe nicht gefunden.", Modifier.padding(16.dp)); return }
    var titel by remember(id) { mutableStateOf(a.titel) }
    var notiz by remember(id) { mutableStateOf(a.notiz) }
    var projekt by remember(id) { mutableStateOf(a.projekt) }
    var loeschen by remember { mutableStateOf(false) }
    val projekte = m.aufgaben.map { it.projekt }.filter { it.isNotEmpty() }.distinct().sorted()
    val heute = LocalDate.now()

    fun texteSpeichern() {
        val akt = m.aufgabe(id) ?: return
        if (titel.trim() != akt.titel || notiz != akt.notiz || projekt.trim() != akt.projekt)
            m.aufgabeSpeichern(akt.copy(titel = titel.trim().ifEmpty { akt.titel }, notiz = notiz, projekt = projekt.trim()))
    }
    androidx.compose.runtime.DisposableEffect(id) { onDispose { texteSpeichern() } }
    fun setze(f: (Aufgabe) -> Aufgabe) { texteSpeichern(); m.aufgabe(id)?.let { m.aufgabeSpeichern(f(it)) } }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Haken(a) { texteSpeichern(); m.abhaken(id) }
            OutlinedTextField(titel, { titel = it }, label = { Text("Aufgabe") }, modifier = Modifier.weight(1f))
        }
        OutlinedTextField(notiz, { notiz = it }, label = { Text("Beschreibung") }, minLines = 3, modifier = Modifier.fillMaxWidth().padding(top = 6.dp))

        Text("Fällig", fontWeight = FontWeight.Bold, color = Akzent, modifier = Modifier.padding(top = 12.dp))
        DatumFeld("Datum", a.faellig) { d -> setze { it.copy(faellig = d) } }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            listOf("Heute" to heute, "Morgen" to heute.plusDays(1),
                "Nächste Woche" to heute.with(java.time.temporal.TemporalAdjusters.next(java.time.DayOfWeek.MONDAY)))
                .forEach { (t, d) -> TextButton(onClick = { setze { it.copy(faellig = d.toString()) } }) { Text(t, fontSize = 13.sp) } }
        }
        Auswahl(a.wiederholung, Aufgabe.WIEDERHOLUNG.keys.toList(), beschriftung = "Wiederholen",
            anzeige = { Aufgabe.WIEDERHOLUNG[it] ?: it }) { w -> setze { it.copy(wiederholung = w, faellig = it.faellig.ifEmpty { if (w.isNotEmpty()) heute.toString() else "" }) } }

        Text("Priorität", fontWeight = FontWeight.Bold, color = Akzent, modifier = Modifier.padding(top = 12.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            (1..4).forEach { p ->
                val f = prioFarbe(p)
                if (a.prioritaet == p) Button(onClick = {}, colors = androidx.compose.material3.ButtonDefaults.buttonColors(containerColor = f)) { Text("P$p") }
                else OutlinedButton(onClick = { setze { it.copy(prioritaet = p) } }) { Text("P$p", color = f) }
            }
        }

        Text("Projekt", fontWeight = FontWeight.Bold, color = Akzent, modifier = Modifier.padding(top = 12.dp))
        OutlinedTextField(projekt, { projekt = it }, singleLine = true, placeholder = { Text("z. B. Akquise, Buchhaltung, Haus") }, modifier = Modifier.fillMaxWidth())
        if (projekte.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            projekte.filter { it != projekt }.forEach { p -> TextButton(onClick = { projekt = p }) { Text("# $p", fontSize = 13.sp) } }
        }
        // Bezug wie in der Web-App: "t:<Treffer-ID>" oder "b:<Büro-ID>" (alte App-Version: nur die Treffer-ID)
        val tid = if (a.bezug.startsWith("t:")) a.bezug.drop(2) else a.bezug
        val auftrag = m.eintrag(tid)
        val buero = if (a.bezug.startsWith("b:")) m.buero(a.bezug.drop(2)) else null
        if (auftrag != null) TextButton(onClick = { onAuftrag(auftrag.id) }) {
            Text("Zum Auftrag: ${auftrag.titel}", maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (buero != null) Text("Gehört zum Büro: ${buero.name}", fontSize = 13.sp, color = Grau, modifier = Modifier.padding(top = 6.dp))
        if (a.erledigt && a.erledigtAm.isNotEmpty()) Text("Erledigt am ${de(alsDatum(a.erledigtAm))}", color = Grau, fontSize = 13.sp, modifier = Modifier.padding(top = 8.dp))
        Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = { texteSpeichern(); onWeg() }) { Text("Fertig") }
            TextButton(onClick = { loeschen = true }) { Text("Löschen", color = Rot) }
        }
        Spacer(Modifier.height(40.dp))
    }
    if (loeschen) AlertDialog(
        onDismissRequest = { loeschen = false },
        title = { Text("Aufgabe löschen?") },
        text = { Text("„${a.titel}“ wird überall gelöscht.") },
        confirmButton = { Button(onClick = { loeschen = false; m.aufgabeLoeschen(id); onWeg() }) { Text("Löschen") } },
        dismissButton = { TextButton(onClick = { loeschen = false }) { Text("Abbrechen") } },
    )
}
