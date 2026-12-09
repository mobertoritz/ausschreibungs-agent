package de.bimundcad.auftragsmanager

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

@Composable
fun EinstellungenSeite(m: AppModel, onVorlagen: () -> Unit) {
    val c = LocalContext.current
    val scope = rememberCoroutineScope()
    var adresse by remember { mutableStateOf(m.server) }
    var passwort by remember { mutableStateOf("") }
    var pruefe by remember { mutableStateOf(false) }
    var gh by remember { mutableStateOf(m.githubToken) }
    val schluessel = listOf(
        "standort_plz" to "Dein Standort (PLZ) für Umkreis und km",
        "sig_name" to "Dein Name", "sig_firma" to "Firma (optional)", "sig_strasse" to "Straße",
        "sig_ort" to "PLZ Ort", "sig_tel" to "Telefon", "sig_mail" to "E-Mail", "sig_web" to "Website",
    )
    val werte = remember { schluessel.associate { (k, _) -> k to mutableStateOf(m.e(k)) } }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp)) {
        Text("Gemeinsame Daten mit PC und Web-App", fontWeight = FontWeight.Bold, color = Akzent)
        Text(
            if (m.angemeldet) "Verbunden mit ${m.server}. Änderungen landen auf dem Server und sind überall gleich."
            else if (m.mitServer) "Server eingetragen, aber nicht angemeldet. Bitte Passwort eingeben."
            else "Zurzeit bleibt alles nur auf diesem Handy, die Treffer kommen direkt von GitHub. " +
                "Sobald die Web-App bei Cloudflare läuft, hier deren Adresse und Passwort eintragen. " +
                "Was du bis dahin bearbeitet hast, wird dann automatisch übertragen.",
            fontSize = 13.sp,
        )
        OutlinedTextField(
            adresse, { adresse = it }, label = { Text("Server-Adresse (z. B. auftragsmanager.xyz.workers.dev)") },
            singleLine = true, modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
        )
        OutlinedTextField(
            passwort, { passwort = it }, label = { Text("Passwort") }, singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
            modifier = Modifier.fillMaxWidth(),
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
            Button(enabled = !pruefe && adresse.isNotBlank() && passwort.isNotEmpty(), onClick = {
                pruefe = true
                scope.launch {
                    if (m.anmelden(adresse, passwort)) passwort = ""
                    pruefe = false
                }
            }) { Text(if (pruefe) "Prüfe …" else "Anmelden") }
            if (m.mitServer) OutlinedButton(onClick = { m.serverEntfernen(); adresse = "" }) { Text("Server trennen") }
        }
        if (m.warteschlange.isNotEmpty()) Text(
            "${m.warteschlange.size} Änderungen warten auf Übertragung.", fontSize = 12.sp, color = Grau,
            modifier = Modifier.padding(top = 4.dp)
        )

        HorizontalDivider(Modifier.padding(vertical = 12.dp))
        Text("Deine Angaben (für Briefe, Entwürfe und Umkreis)", fontWeight = FontWeight.Bold, color = Akzent)
        if (m.mitServer) Text("Werden auf dem Server gespeichert und gelten auch am PC.", fontSize = 12.sp, color = Grau)
        schluessel.forEach { (k, name) ->
            val st = werte.getValue(k)
            OutlinedTextField(
                st.value, { st.value = it }, label = { Text(name) }, singleLine = true,
                modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
                keyboardOptions = if (k == "standort_plz") KeyboardOptions(keyboardType = KeyboardType.Number) else KeyboardOptions.Default,
            )
        }
        if (m.orte.leer) Text(
            "Umkreis und km gehen, sobald der Server verbunden ist (die Ortsdaten kommen von dort).",
            fontSize = 12.sp, color = Grau
        ) else if (werte.getValue("standort_plz").value.isNotBlank() && m.orte.plz(werte.getValue("standort_plz").value.trim()) == null) Text(
            "Diese PLZ kenne ich nicht.", fontSize = 12.sp, color = Rot
        )
        Button(onClick = {
            m.einstellungenSetzen(werte.mapValues { it.value.value.trim() })
            m.meldung = "Gespeichert."
        }, modifier = Modifier.padding(top = 6.dp)) { Text("Angaben speichern") }
        TextButton(onClick = onVorlagen) { Text("Briefvorlagen bearbeiten …") }

        HorizontalDivider(Modifier.padding(vertical = 12.dp))
        Text("Feedback für bessere Treffer", fontWeight = FontWeight.Bold, color = Akzent)
        Text("Kopiert alle „Passt nicht“ (mit Grund) und „passt gut“. Einfach in den Chat mit Claude einfügen.", fontSize = 13.sp)
        OutlinedButton(onClick = {
            val f = m.feedbackText()
            if (f == null) m.meldung = "Noch nichts zum Melden. Setze bei Treffern „Passt nicht“ oder „Interessant“."
            else kopieren(c, f, "Feedback kopiert")
        }) { Text("Feedback für Claude kopieren") }

        if (!m.mitServer) {
            HorizontalDivider(Modifier.padding(vertical = 12.dp))
            Text("GitHub-Zugriffsschlüssel", fontWeight = FontWeight.Bold, color = Akzent)
            Text("Nur nötig, wenn das Repository privat ist und kein Server eingerichtet ist (Contents: Read-only).", fontSize = 13.sp)
            OutlinedTextField(gh, { gh = it }, label = { Text("Schlüssel") }, singleLine = true,
                visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
            OutlinedButton(onClick = { m.githubTokenSetzen(gh); m.meldung = "Gespeichert." }) { Text("Schlüssel speichern") }
        }

        HorizontalDivider(Modifier.padding(vertical = 12.dp))
        Text("App-Version ${BuildConfigHelfer.versionText(c)}", fontSize = 12.sp, color = Grau)
        TextButton(onClick = { oeffnen(c, K.DOWNLOAD_URL) }) { Text("Neueste Version herunterladen") }
        Spacer(Modifier.height(40.dp))
    }
}

@Composable
fun VorlagenSeite(m: AppModel) {
    var leistung by remember { mutableStateOf(K.LEISTUNGEN[0]) }
    var betreff by remember(leistung, m.einst) { mutableStateOf(m.vorlage(leistung).first) }
    var text by remember(leistung, m.einst) { mutableStateOf(m.vorlage(leistung).second) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp)) {
        Auswahl(leistung, K.LEISTUNGEN, beschriftung = "Vorlage") { leistung = it }
        Text(
            "Platzhalter: {bezug} (erster Satz je Büro), {mail}, {telefon}, {name}, {firma}, {ort}. " +
                "[X] und [Y] bitte durch deine Werte ersetzen.",
            fontSize = 12.sp, color = Grau, modifier = Modifier.padding(vertical = 6.dp)
        )
        OutlinedTextField(betreff, { betreff = it }, label = { Text("Betreff") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(text, { text = it }, label = { Text("Text") }, minLines = 12, modifier = Modifier.fillMaxWidth().padding(top = 6.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
            Button(onClick = { m.vorlageSetzen(leistung, betreff, text); m.meldung = "Vorlage gespeichert." }) { Text("Speichern") }
            OutlinedButton(onClick = { m.vorlageZuruecksetzen(leistung) }) { Text("Standardtext") }
        }
        Spacer(Modifier.height(40.dp))
    }
}
