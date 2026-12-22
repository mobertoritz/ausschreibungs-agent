package de.bimundcad.auftragsmanager

import android.app.Activity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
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
import androidx.compose.runtime.DisposableEffect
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
import org.json.JSONArray

@Composable
fun BueroKarte(m: AppModel, b: Buero, onClick: () -> Unit) {
    val km = m.kmBuero(b)
    Card(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 4.dp),
        colors = CardDefaults.cardColors(containerColor = if (b.status == K.SPERRE) Color(0xFFF7F7F7) else Color.White),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) {
        Column(Modifier.padding(10.dp)) {
            Text(b.name, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            val unter = listOf(b.ort, b.leistung).filter { it.isNotBlank() }.joinToString(" · ")
            if (unter.isNotEmpty()) Text(unter, fontSize = 13.sp, color = Color(0xFF555555), maxLines = 1)
            Row(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                Etikett(b.status, bueroFarbe(b.status))
                if (km != null) Text("$km km", fontSize = 11.sp, color = Grau)
                b.wvDatum?.let { Text("WV ${de(it)}", fontSize = 11.sp, color = if (!it.isAfter(java.time.LocalDate.now())) Rot else Grau) }
                if (b.strasse.isBlank()) Text("Adresse fehlt", fontSize = 11.sp, color = Rot)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun BuerosSeite(m: AppModel, onBuero: (String) -> Unit, onVorlagen: () -> Unit) {
    val c = LocalContext.current
    var neu by remember { mutableStateOf(false) }
    var serie by remember { mutableStateOf<List<Pair<Buero, String>>?>(null) }
    var serieFertig by remember { mutableStateOf<List<Pair<Buero, String>>?>(null) }
    val import = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            val roh = runCatching { c.contentResolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull()
            if (roh == null) m.meldung = "Datei konnte nicht gelesen werden."
            else {
                val zeilen = buerosAusCsv(roh)
                val n = m.buerosAnlegen(zeilen)
                m.meldung = "$n neue Büros übernommen (${zeilen.size} Zeilen gelesen)."
            }
        }
    }
    val liste = m.buerosGefiltert()

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            OutlinedTextField(
                value = m.bueroSuche, onValueChange = { m.bueroSuche = it },
                placeholder = { Text("Büro, Stadt, PLZ, Leistung …") },
                leadingIcon = { Icon(Icons.Filled.Search, null) },
                trailingIcon = { if (m.bueroSuche.isNotEmpty()) IconButton(onClick = { m.bueroSuche = "" }) { Icon(Icons.Filled.Clear, "Leeren") } },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 4.dp),
            )
            Row(Modifier.padding(horizontal = 10.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Auswahl(m.bueroFilter, listOf("Alle") + K.BUERO_STATUS, anzeige = { if (it == "Alle") "Alle Status" else it }) { m.bueroFilter = it }
                if (m.heimat != null) Auswahl(m.umkreis.toString(), listOf("0", "25", "50", "100", "200", "500"),
                    anzeige = { if (it == "0") "Überall" else "≤ $it km" }) { m.umkreis = it.toInt() }
            }
            FlowRow(Modifier.padding(horizontal = 6.dp)) {
                TextButton(onClick = {
                    val kandidaten = liste.filter { it.status == "Neu" || it.status == "Brief geplant" }
                    serie = kandidaten.mapNotNull { b ->
                        val l = m.leistungFuer(b)
                        if (b.strasse.isBlank() || b.ort.isBlank() || l == null) null else b to l
                    }
                }) { Text("Briefe für die Liste") }
                TextButton(onClick = { import.launch(arrayOf("text/*", "application/vnd.ms-excel", "application/octet-stream")) }) { Text("CSV importieren") }
                TextButton(onClick = onVorlagen) { Text("Vorlagen") }
            }
            Text(
                "${liste.size} Büros · Erstkontakt nur per Brief, E-Mail erst nach Antwort.",
                fontSize = 12.sp, color = Grau, modifier = Modifier.padding(horizontal = 12.dp)
            )
            LazyColumn(Modifier.fillMaxSize()) {
                items(liste, key = { it.id }) { b -> BueroKarte(m, b) { onBuero(b.id) } }
                item { Spacer(Modifier.height(80.dp)) }
            }
        }
        FloatingActionButton(onClick = { neu = true }, modifier = Modifier.align(Alignment.BottomEnd).padding(16.dp)) {
            Icon(Icons.Filled.Add, contentDescription = "Büro hinzufügen")
        }
    }

    if (neu) BueroNeuDialog(m) { id -> neu = false; if (id != null) onBuero(id) }

    serie?.let { s ->
        AlertDialog(
            onDismissRequest = { serie = null },
            title = { Text("Serienbrief") },
            text = {
                Text(
                    if (s.isEmpty()) "Keine passenden Büros in der Liste. Genommen werden nur Büros mit Status „Neu“ oder " +
                        "„Brief geplant“, mit Adresse und mit erkennbarer Leistung. Tipp: oben nach Stadt suchen."
                    else "${s.size} Briefe erstellen (je Brief eine Seite)? Im nächsten Schritt kannst du drucken oder „Als PDF speichern“ wählen."
                )
            },
            confirmButton = {
                if (s.isNotEmpty()) Button(onClick = {
                    serie = null
                    drucken(c as Activity, briefeHtml(s.map { (b, l) -> m.briefFuer(b, l) }), "Briefe-${s.size}")
                    serieFertig = s
                }) { Text("Erstellen") }
            },
            dismissButton = { TextButton(onClick = { serie = null }) { Text(if (s.isEmpty()) "OK" else "Abbrechen") } },
        )
    }
    serieFertig?.let { s ->
        AlertDialog(
            onDismissRequest = { serieFertig = null },
            title = { Text("Briefe verschickt?") },
            text = { Text("Alle ${s.size} Büros auf „Brief geschickt“ setzen (Wiedervorlage in 4 Wochen)? Erst bestätigen, wenn du sie wirklich verschickst.") },
            confirmButton = { Button(onClick = { s.forEach { (b, l) -> m.briefVermerken(b.id, l) }; serieFertig = null }) { Text("Ja, verschickt") } },
            dismissButton = { TextButton(onClick = { serieFertig = null }) { Text("Noch nicht") } },
        )
    }
}

@Composable
fun BueroNeuDialog(m: AppModel, onFertig: (String?) -> Unit) {
    var name by remember { mutableStateOf("") }
    var strasse by remember { mutableStateOf("") }
    var ort by remember { mutableStateOf("") }
    var leistung by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = { onFertig(null) },
        title = { Text("Büro hinzufügen") },
        text = {
            Column {
                OutlinedTextField(name, { name = it }, label = { Text("Name *") }, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(strasse, { strasse = it }, label = { Text("Straße") }, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(ort, { ort = it }, label = { Text("PLZ Ort") }, modifier = Modifier.fillMaxWidth())
                Auswahl(leistung, listOf("") + K.LEISTUNGEN, beschriftung = "Leistung", anzeige = { it.ifEmpty { "–" } },
                    modifier = Modifier.padding(top = 6.dp)) { leistung = it }
            }
        },
        confirmButton = {
            Button(enabled = bueroId(name).isNotEmpty(), onClick = {
                m.buerosAnlegen(listOf(mapOf("name" to name.trim(), "strasse" to strasse.trim(), "ort" to ort.trim(), "leistung" to leistung)))
                onFertig(bueroId(name))
            }) { Text("Anlegen") }
        },
        dismissButton = { TextButton(onClick = { onFertig(null) }) { Text("Abbrechen") } },
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun BueroDetail(m: AppModel, id: String, onAuftrag: (String) -> Unit, onWeg: () -> Unit, onVorlagen: () -> Unit) {
    val b = m.buero(id)
    val c = LocalContext.current
    if (b == null) {
        Text("Büro nicht gefunden.", Modifier.padding(16.dp)); return
    }
    val felder = listOf(
        "name" to "Name", "ansprechpartner" to "Ansprechpartner", "strasse" to "Straße", "ort" to "PLZ Ort",
        "telefon" to "Telefon", "mail" to "E-Mail", "web" to "Website", "bezug" to "Bezug (erster Satz im Brief)",
        "notiz" to "Notizen",
    )
    fun wert(k: String) = when (k) {
        "name" -> b.name; "ansprechpartner" -> b.ansprechpartner; "strasse" -> b.strasse; "ort" -> b.ort
        "telefon" -> b.telefon; "mail" -> b.mail; "web" -> b.web; "bezug" -> b.bezug; else -> b.notiz
    }
    val werte = remember(id) { felder.associate { (k, _) -> k to mutableStateOf(wert(k)) } }
    var briefDialog by remember { mutableStateOf<String?>(null) }
    var mailWarnung by remember { mutableStateOf(false) }
    var loeschen by remember { mutableStateOf(false) }

    fun ungespeichert(): Map<String, String> {
        val aktuell = m.buero(id) ?: return emptyMap()
        return werte.mapValues { it.value.value }.filter { (k, v) ->
            v != when (k) {
                "name" -> aktuell.name; "ansprechpartner" -> aktuell.ansprechpartner; "strasse" -> aktuell.strasse
                "ort" -> aktuell.ort; "telefon" -> aktuell.telefon; "mail" -> aktuell.mail; "web" -> aktuell.web
                "bezug" -> aktuell.bezug; else -> aktuell.notiz
            }
        }
    }
    fun speichern() { ungespeichert().takeIf { it.isNotEmpty() }?.let { m.bueroAendern(id, it) } }
    DisposableEffect(id) { onDispose { speichern() } }

    fun briefErstellen(l: String) {
        speichern()
        val akt = m.buero(id) ?: return
        drucken(c as Activity, briefeHtml(listOf(m.briefFuer(akt, l))), "Brief-" + akt.name.take(30))
        briefDialog = l
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Auswahl(b.status, K.BUERO_STATUS, beschriftung = "Status") { m.bueroAendern(id, mapOf("status" to it)) }
            m.kmBuero(b)?.let { Text("$it km", color = Grau) }
        }
        Auswahl(b.leistung, listOf("") + K.LEISTUNGEN, beschriftung = "Passende Leistung", anzeige = { it.ifEmpty { "–" } },
            modifier = Modifier.padding(vertical = 4.dp)) { m.bueroAendern(id, mapOf("leistung" to it)) }
        DatumFeld("Wiedervorlage", b.wiedervorlage) { m.bueroAendern(id, mapOf("wiedervorlage" to it)) }
        if (b.angeschrieben.isNotEmpty()) Text("Angeschrieben: ${de(alsDatum(b.angeschrieben))}", fontSize = 13.sp, color = Grau)

        HorizontalDivider(Modifier.padding(vertical = 8.dp))
        Text("Akquise", fontWeight = FontWeight.Bold, color = Akzent)
        if (b.status == K.SPERRE) {
            Text("Dieses Büro möchte keine Post mehr (Sperre).", color = Rot)
        } else {
            Text("Erstkontakt per Brief. Der Druckdialog bietet auch „Als PDF speichern“.", fontSize = 12.sp, color = Grau)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                val vorschlag = m.leistungFuer(b)
                (listOfNotNull(vorschlag) + K.LEISTUNGEN.filter { it != vorschlag }).forEach { l ->
                    val hauptsache = l == vorschlag
                    if (hauptsache) Button(onClick = { briefErstellen(l) }, enabled = b.strasse.isNotBlank() && b.ort.isNotBlank()) { Text("Brief $l") }
                    else OutlinedButton(onClick = { briefErstellen(l) }, enabled = b.strasse.isNotBlank() && b.ort.isNotBlank()) { Text("Brief $l") }
                }
            }
            if (b.strasse.isBlank() || b.ort.isBlank()) Text(
                "Für einen Brief fehlen Straße oder PLZ/Ort (z. B. aus dem Impressum der Website).", fontSize = 12.sp, color = Rot
            )
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                TextButton(onClick = {
                    val l = m.leistungFuer(b) ?: "Entwässerung"
                    val br = m.briefFuer(b, l)
                    teilen(c, br.betreff, br.alsText())
                }) { Text("Brieftext teilen") }
                TextButton(onClick = onVorlagen) { Text("Vorlagen bearbeiten") }
                TextButton(onClick = { if (b.status in K.BUERO_AKTIV) antwortMail(m, b, c) else mailWarnung = true }) { Text("Antwort-Mail") }
            }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            if (b.web.isNotEmpty()) TextButton(onClick = { oeffnen(c, b.web) }) { Text("Website") }
            TextButton(onClick = {
                oeffnen(c, "https://www.google.com/search?q=" + android.net.Uri.encode("${b.name} ${b.ortName} Impressum"))
            }) { Text("Impressum suchen") }
            if (b.telefon.isNotEmpty()) TextButton(onClick = { anrufen(c, b.telefon) }) { Text("Anrufen") }
        }

        HorizontalDivider(Modifier.padding(vertical = 8.dp))
        felder.forEach { (k, name) ->
            val st = werte.getValue(k)
            OutlinedTextField(
                st.value, { st.value = it }, label = { Text(name) },
                singleLine = k != "notiz" && k != "bezug", minLines = if (k == "notiz") 3 else 1,
                keyboardOptions = when (k) {
                    "telefon" -> KeyboardOptions(keyboardType = KeyboardType.Phone)
                    "mail" -> KeyboardOptions(keyboardType = KeyboardType.Email)
                    "web" -> KeyboardOptions(keyboardType = KeyboardType.Uri)
                    else -> KeyboardOptions.Default
                },
                modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
            )
        }
        if (ungespeichert().isNotEmpty()) Button(onClick = { speichern() }, modifier = Modifier.padding(top = 4.dp)) { Text("Speichern") }

        // Herkunft: über welche Zuschläge das Büro gefunden wurde
        val herkunft = runCatching { JSONArray(b.herkunft) }.getOrDefault(JSONArray())
        if (herkunft.length() > 0 || b.quelle.isNotEmpty()) {
            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            Text("Gefunden über", fontWeight = FontWeight.Bold, color = Akzent)
            for (i in 0 until herkunft.length()) {
                val h = herkunft.optJSONObject(i) ?: continue
                val tid = h.s("id")
                TextButton(onClick = { if (m.eintrag(tid) != null) onAuftrag(tid) }) {
                    Text(h.s("titel").ifEmpty { tid }, maxLines = 2, overflow = TextOverflow.Ellipsis, fontSize = 13.sp)
                }
            }
            if (b.quelle.isNotEmpty()) Text("Quelle: ${b.quelle}", fontSize = 12.sp, color = Grau)
            if (b.quelleUrl.isNotEmpty()) TextButton(onClick = { oeffnen(c, b.quelleUrl) }) { Text("Quelle öffnen") }
        }
        if (b.verlauf.isNotEmpty()) {
            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            Text("Verlauf", fontWeight = FontWeight.Bold, color = Akzent)
            b.verlauf.asReversed().forEach { e ->
                Text("${e.getOrElse(0) { "" }}  ${e.getOrElse(1) { "" }}", fontSize = 12.sp, color = Color(0xFF555555))
            }
        }
        TextButton(onClick = { loeschen = true }, modifier = Modifier.padding(top = 8.dp)) { Text("Büro entfernen", color = Rot) }
        Spacer(Modifier.height(40.dp))
    }

    briefDialog?.let { l ->
        AlertDialog(
            onDismissRequest = { briefDialog = null },
            title = { Text("Brief verschickt?") },
            text = { Text("Status auf „Brief geschickt“ setzen und Wiedervorlage in 4 Wochen? Erst bestätigen, wenn der Brief wirklich rausgeht.") },
            confirmButton = { Button(onClick = { m.briefVermerken(id, l); briefDialog = null }) { Text("Ja") } },
            dismissButton = { TextButton(onClick = { briefDialog = null }) { Text("Noch nicht") } },
        )
    }
    if (mailWarnung) AlertDialog(
        onDismissRequest = { mailWarnung = false },
        title = { Text("Noch keine Antwort") },
        text = {
            Text("Dieses Büro hat noch nicht geantwortet. Werbe-Mails ohne Einwilligung sind unzulässig; für den " +
                "Erstkontakt bitte einen Brief nehmen. Trotzdem eine Mail öffnen (z. B. weil ihr schon in Kontakt seid)?")
        },
        confirmButton = { TextButton(onClick = { mailWarnung = false; antwortMail(m, b, c) }) { Text("Trotzdem Mail") } },
        dismissButton = { Button(onClick = { mailWarnung = false }) { Text("Abbrechen") } },
    )
    if (loeschen) AlertDialog(
        onDismissRequest = { loeschen = false },
        title = { Text("Büro entfernen?") },
        text = { Text("„${b.name}“ wird aus der Liste gelöscht. Tipp: Wer keine Post mehr will, besser auf „Kein Interesse / Sperre“ setzen, dann wird es nicht wieder importiert und angeschrieben.") },
        confirmButton = { Button(onClick = { loeschen = false; m.bueroLoeschen(id); onWeg() }) { Text("Entfernen") } },
        dismissButton = { TextButton(onClick = { loeschen = false }) { Text("Abbrechen") } },
    )
}

private fun antwortMail(m: AppModel, b: Buero, c: android.content.Context) {
    val a = m.absender()
    var text = K.ANTWORT_TEXT.replace("{name}", a.name).replace("{telefon}", a.telefon)
        .replace("{strasse}", a.strasse).replace("{ort}", a.ort)
    if (b.ansprechpartner.isNotEmpty()) text = text.replaceFirst("Guten Tag,", "Guten Tag ${b.ansprechpartner},")
    mailEntwurf(c, b.mail, K.ANTWORT_BETREFF, text)
}
