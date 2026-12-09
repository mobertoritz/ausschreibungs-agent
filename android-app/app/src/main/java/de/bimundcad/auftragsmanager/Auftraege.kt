package de.bimundcad.auftragsmanager

import android.app.Activity
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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

// ======================= Heute =======================

@Composable
fun HeuteSeite(
    m: AppModel, onAuftrag: (String) -> Unit, onBuero: (String) -> Unit, onEinstellungen: () -> Unit,
    onAufgabe: (String) -> Unit = {}, onTodos: () -> Unit = {},
) {
    val t = m.treffer
    val offen = t.filter { !it.erledigt }
    val heute = LocalDate.now()
    val wochentag = listOf("Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag")[heute.dayOfWeek.value - 1]
    val gewonnen = t.filter { it.status in K.PROJEKT || it.status == "Abgeschlossen" }
    val entschieden = gewonnen.size + t.count { it.status == "Verloren" }
    val pipelineWert = t.filter { it.status in setOf("Interessant", "Angefragt", "Angebot abgegeben") }.sumOf { alsEuro(it.auftragswert) ?: 0.0 }
    val warten = offen.filter { it.status in setOf("Angefragt", "Angebot abgegeben") && it.tageSeitStatus() >= 14 && it.wvDatum == null }
    val bueroWv = m.bueros.filter { b -> b.wvDatum?.let { !it.isAfter(heute) } == true && b.status != K.SPERRE }

    LazyColumn(Modifier.fillMaxSize()) {
        item {
            Column(Modifier.padding(12.dp)) {
                Text("Guten Tag! Heute ist $wochentag, ${de(heute)}.", fontWeight = FontWeight.Bold, fontSize = 18.sp)
                val quelle = if (m.mitServer) (if (m.angemeldet) "Gemeinsame Daten (Server)" else "Server: nicht angemeldet")
                else "Nur auf diesem Handy"
                Text(
                    "$quelle · Stand ${m.stand.ifEmpty { "–" }}" + (if (m.warteschlange.isNotEmpty()) " · " + wartenText(m.warteschlange.size) else ""),
                    fontSize = 12.sp, color = Grau
                )
                if (m.neueVersion != null) {
                    val c = LocalContext.current
                    FilledTonalButton(onClick = { oeffnen(c, K.DOWNLOAD_URL) }, modifier = Modifier.padding(top = 6.dp)) {
                        Text("Neue App-Version ${m.neueVersion} herunterladen")
                    }
                }
                if (!m.mitServer) {
                    TextButton(onClick = onEinstellungen) { Text("Mit PC und Web-App teilen? Server einrichten …") }
                }
            }
        }
        item {
            Row(
                Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Kachel(t.count { !it.gelesen }.toString(), "Ungelesen") { m.ansicht = "Ungelesen" }
                Kachel(offen.size.toString(), "Offen")
                Kachel(t.count { it.fristBald }.toString(), "Frist ≤ 7 Tage", if (t.any { it.fristBald }) Rot else Akzent)
                Kachel(t.count { it.wvFaellig }.toString(), "Wiedervorlage fällig", if (t.any { it.wvFaellig }) Rot else Akzent)
                Kachel(t.count { it.status in setOf("Angefragt", "Angebot abgegeben") }.toString(), "Anfragen / Angebote")
                Kachel(t.count { it.status in K.PROJEKT }.toString(), "Laufende Projekte", Gruen)
                Kachel(if (entschieden > 0) "${100 * gewonnen.size / entschieden} %" else "–", "Erfolgsquote")
                Kachel(euro(pipelineWert).ifEmpty { "–" }, "Wert in der Pipeline")
                Kachel(m.bueros.count { it.status !in setOf("Neu", "Brief geplant") }.toString(), "Büros angeschrieben")
            }
        }
        fun bereich(titel: String, liste: List<Treffer>, zusatz: (Treffer) -> String = { "" }) {
            item { Abschnitt(titel, liste.size) }
            if (liste.isEmpty()) item { Text("Nichts zu tun.", color = Grau, fontSize = 13.sp, modifier = Modifier.padding(horizontal = 14.dp)) }
            items(liste.take(10), key = { titel + it.id }) { x -> TrefferKarte(m, x, zusatz(x)) { onAuftrag(x.id) } }
            if (liste.size > 10) item { Text("… und ${liste.size - 10} weitere unter „Aufträge“", color = Grau, fontSize = 13.sp, modifier = Modifier.padding(horizontal = 14.dp)) }
        }
        val todos = m.aufgaben.filter { it.heute }.sortedWith(compareBy({ it.faelligD }, { it.prioritaet }))
        item { Abschnitt("To-dos für heute", todos.size) }
        if (todos.isEmpty()) item { Text("Nichts zu tun.", color = Grau, fontSize = 13.sp, modifier = Modifier.padding(horizontal = 14.dp)) }
        items(todos.take(10), key = { "a" + it.id }) { a -> AufgabeZeile(m, a) { onAufgabe(a.id) } }
        if (todos.size > 10) item { TextButton(onClick = onTodos) { Text("… alle ${todos.size} unter „To-dos“") } }
        bereich("Wiedervorlagen fällig", offen.filter { it.wvFaellig })
        bereich("Fristen in den nächsten 7 Tagen", offen.filter { it.fristBald }.sortedBy { it.fristDatum })
        bereich("Laufende Projekte", t.filter { it.status in K.PROJEKT })
        bereich("Nachfassen? (seit 14+ Tagen ohne Antwort)", warten) { "seit ${it.tageSeitStatus()} Tagen" }
        item { Abschnitt("Büros: Wiedervorlage fällig", bueroWv.size) }
        if (bueroWv.isEmpty()) item { Text("Nichts zu tun.", color = Grau, fontSize = 13.sp, modifier = Modifier.padding(horizontal = 14.dp)) }
        items(bueroWv.take(10), key = { "b" + it.id }) { b -> BueroKarte(m, b) { onBuero(b.id) } }
        bereich("Neue Treffer, noch nicht angesehen",
            t.filter { !it.gelesen }.sortedWith(compareByDescending<Treffer> { it.top }.thenByDescending { it.punkte }))
        item { Spacer(Modifier.height(24.dp)) }
    }
}

// ======================= Aufträge (Liste) =======================

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AuftraegeSeite(m: AppModel, onAuftrag: (String) -> Unit) {
    var neuDialog by remember { mutableStateOf(false) }
    var schnell by remember { mutableStateOf<Treffer?>(null) }
    val liste = m.gefiltert()

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            OutlinedTextField(
                value = m.suche, onValueChange = { m.suche = it },
                placeholder = { Text("Suchen (Titel, Ort, PLZ, Notiz …)") },
                leadingIcon = { Icon(Icons.Filled.Search, null) },
                trailingIcon = { if (m.suche.isNotEmpty()) IconButton(onClick = { m.suche = "" }) { Icon(Icons.Filled.Clear, "Leeren") } },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 4.dp),
            )
            FilterLeiste(m, mitAnsicht = true)
            Text(
                "${liste.size} Einträge", fontSize = 12.sp, color = Grau,
                modifier = Modifier.padding(horizontal = 12.dp)
            )
            LazyColumn(Modifier.fillMaxSize()) {
                items(liste, key = { it.id }) { t ->
                    TrefferKarte(m, t) { onAuftrag(t.id) }
                }
                item {
                    Text(
                        "Tipp: Eintrag öffnen, dann unten mit „Interessant“, „Passt nicht“ oder „Angefragt“ schnell sichten.",
                        fontSize = 12.sp, color = Grau, modifier = Modifier.padding(16.dp)
                    )
                    Spacer(Modifier.height(64.dp))
                }
            }
        }
        FloatingActionButton(
            onClick = { neuDialog = true },
            modifier = Modifier.align(Alignment.BottomEnd).padding(16.dp),
        ) { Icon(Icons.Filled.Add, contentDescription = "Eigener Auftrag") }
    }
    if (neuDialog) EigenerAuftragDialog(m, onFertig = { id -> neuDialog = false; if (id != null) onAuftrag(id) })
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun FilterLeiste(m: AppModel, mitAnsicht: Boolean, mitSortierung: Boolean = true) {
    FlowRow(
        Modifier.fillMaxWidth().padding(horizontal = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (mitAnsicht) Auswahl(m.ansicht, K.ANSICHTEN) { m.ansicht = it }
        Auswahl(m.fach, listOf("Alle") + K.FACHGEBIETE.values, anzeige = { if (it == "Alle") "Alle Fachgebiete" else it }) { m.fach = it }
        if (m.heimat != null) {
            Auswahl(m.umkreis.toString(), listOf("0", "25", "50", "100", "150", "200", "300", "500"),
                anzeige = { if (it == "0") "Überall" else "≤ $it km" }) { m.umkreis = it.toInt() }
        }
        if (mitSortierung) Auswahl(
            m.sortierung,
            listOf("Neueste", "Punkte", "Frist", "Wiedervorlage", "PLZ") + (if (m.heimat != null) listOf("Entfernung") else emptyList()),
            beschriftung = "Sortiert"
        ) { m.sortierung = it }
    }
}

@Composable
fun EigenerAuftragDialog(m: AppModel, onFertig: (String?) -> Unit) {
    var titel by remember { mutableStateOf("") }
    var ag by remember { mutableStateOf("") }
    var ort by remember { mutableStateOf("") }
    var frist by remember { mutableStateOf("") }
    var link by remember { mutableStateOf("") }
    var text by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = { onFertig(null) },
        title = { Text("Eigener Auftrag") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                Text("Für Anfragen, die nicht vom Agenten kommen (z. B. per Telefon).", fontSize = 13.sp, color = Grau)
                OutlinedTextField(titel, { titel = it }, label = { Text("Titel / Projekt *") }, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(ag, { ag = it }, label = { Text("Auftraggeber") }, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(ort, { ort = it }, label = { Text("PLZ Ort") }, modifier = Modifier.fillMaxWidth())
                DatumFeld("Frist", frist, Modifier.padding(top = 6.dp)) { frist = it }
                OutlinedTextField(link, { link = it }, label = { Text("Link (optional)") }, modifier = Modifier.fillMaxWidth(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
                OutlinedTextField(text, { text = it }, label = { Text("Beschreibung") }, modifier = Modifier.fillMaxWidth(), minLines = 3)
            }
        },
        confirmButton = {
            Button(enabled = titel.isNotBlank(), onClick = {
                onFertig(m.eigenerAuftrag(titel.trim(), ag.trim(), ort.trim(), frist, link.trim(), text.trim()))
            }) { Text("Anlegen") }
        },
        dismissButton = { TextButton(onClick = { onFertig(null) }) { Text("Abbrechen") } },
    )
}

// ======================= Auftrag (Detail) =======================

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AuftragDetail(m: AppModel, id: String, onBuero: (String) -> Unit, onWeg: () -> Unit, onAufgabe: (String) -> Unit = {}) {
    val t = m.eintrag(id)
    val c = LocalContext.current
    if (t == null) {
        Text("Eintrag nicht gefunden.", Modifier.padding(16.dp)); return
    }
    LaunchedEffect(id) { m.gelesen(id) }
    var notiz by remember(id) { mutableStateOf(t.notiz) }
    var wert by remember(id) { mutableStateOf(t.auftragswert) }
    var grundDialog by remember { mutableStateOf(false) }
    var mailWarnung by remember { mutableStateOf(false) }
    var nachMail by remember { mutableStateOf(false) }
    var loeschen by remember { mutableStateOf(false) }

    // Notiz und Wert beim Verlassen der Seite speichern
    androidx.compose.runtime.DisposableEffect(id) {
        onDispose {
            m.eintrag(id)?.let { a ->
                val f = mutableMapOf<String, Any>()
                if (notiz != a.notiz) f["notiz"] = notiz
                if (wert != a.auftragswert) f["auftragswert"] = wert
                if (f.isNotEmpty()) m.bearbeiten(id, f)
            }
        }
    }

    fun entwurfText(): Pair<Entwurf, String>? {
        val e = t.entwurf ?: return null
        var text = e.text
        m.e("sig_name").takeIf { it.isNotEmpty() }?.let { text = text.replace("DEIN NAME", it) }
        m.e("sig_tel").takeIf { it.isNotEmpty() }?.let { text = text.replace("DEINE TELEFONNUMMER", it) }
        return e to text
    }

    fun mailOeffnen() {
        val (e, text) = entwurfText() ?: return
        mailEntwurf(c, e.an, e.betreff, text)
        if (t.status in setOf("Neu", "Interessant")) nachMail = true
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(12.dp)) {
        Text(t.titel, fontWeight = FontWeight.Bold, fontSize = 17.sp)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.padding(vertical = 6.dp)) {
            Etikett(t.status, statusFarbe(t.status))
            Etikett(t.fachName, Color(0xFF4A5568))
            if (t.art.isNotEmpty()) Etikett(t.art, Color(0xFF6B46C1))
            if (t.kategorie.isNotEmpty()) Etikett(t.kategorie, Color(0xFF2C7A7B))
            if (t.punkte > 0) Etikett("${t.punkte} Punkte", if (t.top) Rot else Grau)
        }
        @Composable
        fun zeile(name: String, wert: String, farbe: Color = Color.Unspecified) {
            if (wert.isBlank()) return
            Row(Modifier.padding(vertical = 1.dp)) {
                Text("$name: ", fontSize = 14.sp, color = Grau, modifier = Modifier.width(110.dp))
                Text(wert, fontSize = 14.sp, color = farbe)
            }
        }
        zeile("Auftraggeber", t.auftraggeber)
        val km = m.km(t)
        zeile("Ort", t.ort + (if (km != null) " ($km km)" else ""))
        t.fristDatum?.let { zeile("Frist", "${de(it)} (${tageText(it)})", if (t.fristBald) Rot else Color.Unspecified) }
        zeile("Gewinner", t.gewinner)
        zeile("Gefunden", de(alsDatum(t.gefunden)))
        zeile("Quelle", t.quelle)

        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(vertical = 6.dp)) {
            if (t.link.isNotEmpty()) Button(onClick = { oeffnen(c, t.link) }) { Text("Bekanntmachung öffnen") }
            if (t.entwurf != null) OutlinedButton(onClick = {
                if (t.art == "Zuschlag" && t.gewinner.isNotEmpty()) mailWarnung = true else mailOeffnen()
            }) { Text("Anfrage-Entwurf") }
            if (t.entwurf != null) TextButton(onClick = {
                entwurfText()?.let { (e, text) -> kopieren(c, "An: ${e.an}\nBetreff: ${e.betreff}\n\n$text", "Entwurf kopiert") }
            }) { Text("Entwurf kopieren") }
            TextButton(onClick = {
                val a = m.aufgabeSpeichern(Aufgabe(id = "", titel = t.titel.take(80), projekt = "Aufträge", bezug = "t:$id",
                    faellig = LocalDate.now().plusDays(1).toString(), prioritaet = 2))
                onAufgabe(a.id)
            }) { Text("+ To-do") }
            if (t.gewinner.isNotEmpty()) {
                val bid = bueroId(t.gewinner.split(";")[0])
                if (m.buero(bid) != null) OutlinedButton(onClick = { onBuero(bid) }) { Text("Gewinner-Büro") }
            }
        }

        HorizontalDivider(Modifier.padding(vertical = 8.dp))
        Text("Schnell sichten", fontWeight = FontWeight.Bold, color = Akzent)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            FilledTonalButton(onClick = { m.statusSetzen(id, "Interessant"); onWeg() }) { Text("Interessant") }
            FilledTonalButton(onClick = { grundDialog = true }) { Text("Passt nicht …") }
            FilledTonalButton(onClick = {
                m.bearbeiten(id, mapOf("status" to "Angefragt", "gelesen" to true,
                    "wiedervorlage" to LocalDate.now().plusDays(7).toString()))
            }) { Text("Angefragt (+WV 1 Woche)") }
        }

        HorizontalDivider(Modifier.padding(vertical = 8.dp))
        Text("Bearbeitung", fontWeight = FontWeight.Bold, color = Akzent)
        Auswahl(t.status, K.STATUS, beschriftung = "Status", modifier = Modifier.padding(vertical = 4.dp)) {
            if (it == "Passt nicht") grundDialog = true else m.statusSetzen(id, it)
        }
        if (t.status == "Passt nicht" && t.grund.isNotEmpty()) Text("Grund: ${t.grund}", fontSize = 13.sp, color = Grau)
        DatumFeld("Wiedervorlage", t.wiedervorlage) { m.bearbeiten(id, mapOf("wiedervorlage" to it)) }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            listOf(1 to "morgen", 3 to "+3 Tage", 7 to "+1 Woche", 14 to "+2 Wochen", 28 to "+4 Wochen").forEach { (n, s) ->
                TextButton(onClick = { m.bearbeiten(id, mapOf("wiedervorlage" to LocalDate.now().plusDays(n.toLong()).toString())) }) { Text(s, fontSize = 12.sp) }
            }
        }
        OutlinedTextField(
            wert, { wert = it }, label = { Text("Auftragswert (€)") }, singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
        )
        OutlinedTextField(notiz, { notiz = it }, label = { Text("Notizen") }, minLines = 3, modifier = Modifier.fillMaxWidth().padding(top = 4.dp))
        if (notiz != t.notiz || wert != t.auftragswert) {
            Button(onClick = { m.bearbeiten(id, mapOf("notiz" to notiz, "auftragswert" to wert)) }, modifier = Modifier.padding(top = 4.dp)) {
                Text("Speichern")
            }
        }

        if (t.beschreibung.isNotEmpty()) {
            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            Text("Beschreibung", fontWeight = FontWeight.Bold, color = Akzent)
            Text(t.beschreibung, fontSize = 14.sp)
        }
        if (t.gruende.isNotEmpty()) {
            Text("Warum gefunden: " + t.gruende.joinToString(", "), fontSize = 12.sp, color = Grau, modifier = Modifier.padding(top = 6.dp))
        }
        if (t.verlauf.isNotEmpty()) {
            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            Text("Verlauf", fontWeight = FontWeight.Bold, color = Akzent)
            t.verlauf.asReversed().forEach { e ->
                Text("${e.getOrElse(0) { "" }}  ${e.getOrElse(1) { "" }}", fontSize = 12.sp, color = Color(0xFF555555))
            }
        }
        if (t.eigen) {
            TextButton(onClick = { loeschen = true }, modifier = Modifier.padding(top = 8.dp)) { Text("Eigenen Auftrag löschen", color = Rot) }
        }
        Spacer(Modifier.height(40.dp))
    }

    if (grundDialog) GrundDialog(t.grund, onFertig = { g ->
        grundDialog = false
        if (g != null) { m.statusSetzen(id, "Passt nicht", g); onWeg() }
    })
    if (mailWarnung) AlertDialog(
        onDismissRequest = { mailWarnung = false },
        title = { Text("Lieber einen Brief?") },
        text = {
            Text("Werbe-Mails an Firmen ohne vorherige Einwilligung sind unzulässig. Für den Erstkontakt mit dem " +
                "Gewinner-Büro ist ein Brief der sichere Weg. Den erstellst du beim Büro unter „Büros & Akquise“.")
        },
        confirmButton = {
            Button(onClick = {
                mailWarnung = false
                val bid = bueroId(t.gewinner.split(";")[0])
                if (m.buero(bid) != null) onBuero(bid)
            }) { Text("Zum Büro (Brief)") }
        },
        dismissButton = {
            TextButton(onClick = { mailWarnung = false; mailOeffnen() }) { Text("Trotzdem Mail (wir kennen uns)") }
        },
    )
    if (nachMail) AlertDialog(
        onDismissRequest = { nachMail = false },
        title = { Text("Mail abgeschickt?") },
        text = { Text("Status auf „Angefragt“ setzen und Wiedervorlage in 1 Woche? Erst bestätigen, wenn die Mail wirklich raus ist.") },
        confirmButton = {
            Button(onClick = {
                nachMail = false
                m.bearbeiten(id, mapOf("status" to "Angefragt", "wiedervorlage" to LocalDate.now().plusDays(7).toString()))
            }) { Text("Ja") }
        },
        dismissButton = { TextButton(onClick = { nachMail = false }) { Text("Noch nicht") } },
    )
    if (loeschen) AlertDialog(
        onDismissRequest = { loeschen = false },
        title = { Text("Wirklich löschen?") },
        text = { Text("„${t.titel}“ wird mit Notizen und Verlauf gelöscht.") },
        confirmButton = { Button(onClick = { loeschen = false; m.eigenenLoeschen(id); onWeg() }) { Text("Löschen") } },
        dismissButton = { TextButton(onClick = { loeschen = false }) { Text("Abbrechen") } },
    )
}

@Composable
fun GrundDialog(vorher: String, onFertig: (String?) -> Unit) {
    var grund by remember { mutableStateOf(vorher) }
    AlertDialog(
        onDismissRequest = { onFertig(null) },
        title = { Text("Passt nicht – warum?") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                Text("Der Grund hilft, die Regeln des Agenten nachzuschärfen.", fontSize = 13.sp, color = Grau)
                K.GRUENDE.forEach { g ->
                    TextButton(onClick = { onFertig(g) }) { Text(g) }
                }
                OutlinedTextField(grund, { grund = it }, label = { Text("Eigener Grund") }, modifier = Modifier.fillMaxWidth())
            }
        },
        confirmButton = { Button(onClick = { onFertig(grund.trim()) }) { Text("Übernehmen") } },
        dismissButton = { TextButton(onClick = { onFertig(null) }) { Text("Abbrechen") } },
    )
}

// ======================= Pipeline =======================

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun PipelineSeite(m: AppModel, onAuftrag: (String) -> Unit) {
    Column(Modifier.fillMaxSize()) {
        FilterLeiste(m, mitAnsicht = false, mitSortierung = false)
        Text("Mit ◀ ▶ in die nächste Spalte schieben. Seitlich wischen für weitere Spalten.", fontSize = 12.sp, color = Grau,
            modifier = Modifier.padding(horizontal = 12.dp))
        val zustand = androidx.compose.foundation.lazy.rememberLazyListState()
        LazyRow(
            Modifier.fillMaxSize().padding(top = 6.dp),
            state = zustand,
            // Spalten rasten beim Wischen ein, statt halb stehen zu bleiben
            flingBehavior = androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior(zustand),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 8.dp)) {
            items(K.PIPELINE, key = { it }) { spalte ->
                val karten = m.treffer.filter { it.status == spalte && m.passtFilter(it, mitAnsicht = false) }
                    .sortedBy { it.wvDatum ?: it.fristDatum ?: LocalDate.MAX }
                val summe = karten.sumOf { alsEuro(it.auftragswert) ?: 0.0 }
                val breite = (androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp * 0.82f).coerceAtMost(300f).dp
                Column(
                    Modifier.width(breite).fillMaxHeight().padding(horizontal = 4.dp)
                        .background(Hell, RoundedCornerShape(8.dp)).padding(6.dp)
                ) {
                    Text("$spalte (${karten.size})", fontWeight = FontWeight.Bold, color = statusFarbe(spalte))
                    if (summe > 0) Text(euro(summe), fontSize = 12.sp, color = Gruen)
                    LazyColumn(Modifier.fillMaxSize()) {
                        items(karten, key = { it.id }) { t -> PipelineKarte(m, t, spalte, onAuftrag) }
                    }
                }
            }
        }
    }
}

@Composable
private fun PipelineKarte(m: AppModel, t: Treffer, spalte: String, onAuftrag: (String) -> Unit) {
    val i = K.PIPELINE.indexOf(spalte)
    Card(
        onClick = { onAuftrag(t.id) },
        modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
    ) {
        Column(Modifier.padding(8.dp)) {
            Text(t.titel, fontSize = 13.sp, maxLines = 3, overflow = TextOverflow.Ellipsis, fontWeight = FontWeight.Medium)
            if (t.auftraggeber.isNotEmpty()) Text(t.auftraggeber, fontSize = 11.sp, color = Grau, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Row(verticalAlignment = Alignment.CenterVertically) {
                val info = listOfNotNull(
                    euro(alsEuro(t.auftragswert)).ifEmpty { null },
                    t.wvDatum?.let { "WV ${de(it)}" },
                    t.fristDatum?.let { "Frist ${de(it)}" },
                ).joinToString(" · ")
                Text(info, fontSize = 11.sp, color = if (t.wvFaellig || t.fristBald) Rot else Color(0xFF555555), modifier = Modifier.weight(1f))
                IconButton(enabled = i > 0, onClick = { m.statusSetzen(t.id, K.PIPELINE[i - 1]) }) {
                    Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, "Zurück schieben")
                }
                IconButton(enabled = i < K.PIPELINE.size - 1, onClick = { m.statusSetzen(t.id, K.PIPELINE[i + 1]) }) {
                    Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, "Weiter schieben")
                }
            }
        }
    }
}
