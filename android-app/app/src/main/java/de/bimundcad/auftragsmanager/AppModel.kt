package de.bimundcad.auftragsmanager

import android.app.Application
import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.time.LocalDate

/**
 * Hält alle Daten der App und spricht mit dem Server.
 *
 * Zwei Betriebsarten:
 *  - Mit Server (gemeinsame Daten mit PC und Web-App): Server-Adresse + Passwort in den Einstellungen.
 *  - Ohne Server: Treffer kommen direkt von GitHub, alles bleibt auf dem Handy. Änderungen werden
 *    trotzdem gemerkt und beim ersten Verbinden mit dem Server dorthin übertragen.
 */
class AppModel(app: Application) : AndroidViewModel(app) {
    private val prefs = app.getSharedPreferences("auftragsmanager", Context.MODE_PRIVATE)
    private val datei = File(app.filesDir, "daten.json")
    private val plzDatei = File(app.filesDir, "plz.json")
    private val sperre = Mutex()

    // --- Daten ---
    var treffer by mutableStateOf(listOf<Treffer>()); private set
    var bueros by mutableStateOf(listOf<Buero>()); private set
    var einst by mutableStateOf(mapOf<String, String>()); private set
    var warteschlange by mutableStateOf(listOf<Op>()); private set
    var stand by mutableStateOf(""); private set
    var orte by mutableStateOf(Orte(emptyMap())); private set
    var buchungen by mutableStateOf(listOf<Buchung>()); private set
    /** null = noch nicht geprüft, false = Server hat (noch) keine Buchhaltung */
    var geldAmServer by mutableStateOf<Boolean?>(null); private set
    var aufgaben by mutableStateOf(listOf<Aufgabe>()); private set
    var aufgabenAmServer by mutableStateOf<Boolean?>(null); private set

    // --- Verbindung ---
    var server by mutableStateOf(prefs.getString("server", "") ?: ""); private set
    var token by mutableStateOf(prefs.getString("token", "") ?: ""); private set
    var githubToken by mutableStateOf(prefs.getString("github_token", "") ?: ""); private set
    val mitServer: Boolean get() = server.isNotBlank()
    val angemeldet: Boolean get() = mitServer && token.isNotBlank()

    // --- Anzeige ---
    var laedt by mutableStateOf(false); private set
    var meldung by mutableStateOf<String?>(null)
    var neueVersion by mutableStateOf<String?>(null); private set

    // --- Filter (bleiben beim Reiterwechsel erhalten) ---
    var fach by mutableStateOf("Alle")
    var ansicht by mutableStateOf("Offene")
    var suche by mutableStateOf("")
    var umkreis by mutableStateOf(0)       // 0 = überall
    var sortierung by mutableStateOf("Neueste")
    var bueroFilter by mutableStateOf("Alle")
    var bueroSuche by mutableStateOf("")
    var geldJahr by mutableStateOf(LocalDate.now().year)
    var geldBereich by mutableStateOf("alle")
    var geldNachZahlung by mutableStateOf(prefs.getBoolean("geld_zahlung", false))
    var geldListe by mutableStateOf("einnahme")
    var todoAnsicht by mutableStateOf("Heute")

    private val geoCache = HashMap<String, Geo?>()

    init {
        viewModelScope.launch {
            laden()
            if (mitServer || treffer.isEmpty()) aktualisieren()
            versionPruefen()
        }
    }

    // ================= Speichern / Laden auf dem Handy =================

    private suspend fun laden() = withContext(Dispatchers.IO) {
        runCatching {
            if (datei.exists()) {
                val o = JSONObject(datei.readText())
                val t = o.optJSONArray("treffer") ?: JSONArray()
                val b = o.optJSONArray("bueros") ?: JSONArray()
                val w = o.optJSONArray("warteschlange") ?: JSONArray()
                val e = o.optJSONObject("einstellungen") ?: JSONObject()
                val g = o.optJSONArray("buchungen") ?: JSONArray()
                treffer = (0 until t.length()).map { Treffer.aus(t.getJSONObject(it)) }
                bueros = (0 until b.length()).map { Buero.aus(b.getJSONObject(it)) }
                buchungen = (0 until g.length()).map { Buchung.aus(g.getJSONObject(it)) }
                val a = o.optJSONArray("aufgaben") ?: JSONArray()
                aufgaben = (0 until a.length()).map { Aufgabe.aus(a.getJSONObject(it)) }
                warteschlange = (0 until w.length()).map { Op.aus(w.getJSONObject(it)) }
                einst = e.keys().asSequence().associateWith { e.s(it) }
                stand = o.s("stand")
            }
        }
        runCatching { if (plzDatei.exists()) orte = Orte.aus(JSONObject(plzDatei.readText())) }
    }

    private suspend fun speichern() = withContext(Dispatchers.IO) {
        val o = JSONObject()
        o.put("treffer", JSONArray().apply { treffer.forEach { put(it.json()) } })
        o.put("bueros", JSONArray().apply { bueros.forEach { put(it.json()) } })
        o.put("warteschlange", JSONArray().apply { warteschlange.forEach { put(it.json()) } })
        o.put("buchungen", JSONArray().apply { buchungen.forEach { put(it.json()) } })
        o.put("aufgaben", JSONArray().apply { aufgaben.forEach { put(it.json()) } })
        o.put("einstellungen", JSONObject(einst))
        o.put("stand", stand)
        val tmp = File(datei.path + ".tmp")
        tmp.writeText(o.toString())
        tmp.renameTo(datei)
    }

    private fun speichernUndSenden() {
        viewModelScope.launch {
            speichern()
            if (angemeldet) sperre.withLock { warteschlangeSenden() }
        }
    }

    // ================= Abgleich =================

    /** Daten neu holen. holen=true: Server soll vorher die neuesten Treffer vom Agenten laden. */
    fun aktualisieren(holen: Boolean = false) {
        if (laedt) return
        viewModelScope.launch {
            laedt = true
            try {
                sperre.withLock {
                    if (mitServer) vomServer(holen) else vonGithub()
                }
            } catch (e: ApiFehler) {
                if (e.code == 401) abmeldenIntern()
                meldung = e.message
            } catch (e: IOException) {
                meldung = "Keine Verbindung (${e.message ?: "Netzwerk"}). Du arbeitest mit dem letzten Stand weiter."
            } catch (e: Exception) {
                meldung = "Fehler beim Abgleich: ${e.message}"
            } finally {
                laedt = false
            }
        }
    }

    private suspend fun vomServer(holen: Boolean) {
        if (!angemeldet) {
            meldung = "Bitte in den Einstellungen mit dem Server-Passwort anmelden."
            return
        }
        if (!warteschlangeSenden()) return  // erst eigene Änderungen loswerden, sonst würden sie überschrieben
        if (holen) {
            val r = JSONObject(Api.anfrage("${Api.basis(server)}/api/treffer/holen", "POST", "{}", token))
            meldung = "${r.optInt("neu", 0)} neue Treffer geholt."
        }
        val o = Api.alles(server, token)
        val t = o.optJSONArray("treffer") ?: JSONArray()
        val b = o.optJSONArray("bueros") ?: JSONArray()
        val e = o.optJSONObject("einstellungen") ?: JSONObject()
        treffer = (0 until t.length()).map { Treffer.aus(t.getJSONObject(it)) }
        bueros = (0 until b.length()).map { Buero.aus(b.getJSONObject(it)) }
        einst = e.keys().asSequence().associateWith { e.s(it) }
        buchungenHolen()
        aufgabenHolen()
        stand = jetztText()
        geoCache.clear()
        speichern()
        if (orte.leer) runCatching {
            val p = Api.plz(server)
            withContext(Dispatchers.IO) { plzDatei.writeText(p.toString()) }
            orte = Orte.aus(p)
        }
    }

    private suspend fun vonGithub() {
        val o = Api.githubTreffer(githubToken)
        val neu = o.optJSONArray("treffer") ?: JSONArray()
        val alt = treffer.associateBy { it.id }
        val ergebnis = treffer.toMutableList()
        var anzahlNeu = 0
        for (i in 0 until neu.length()) {
            val n = Treffer.aus(neu.getJSONObject(i))
            val a = alt[n.id]
            if (a == null) {
                ergebnis.add(n); anzahlNeu++
            } else {
                // Agentendaten erneuern, eigene Bearbeitung behalten
                ergebnis[ergebnis.indexOfFirst { it.id == n.id }] = n.copy(
                    status = a.status, notiz = a.notiz, grund = a.grund, wiedervorlage = a.wiedervorlage,
                    gelesen = a.gelesen, auftragswert = a.auftragswert, verlauf = a.verlauf
                )
            }
        }
        treffer = ergebnis
        gewinnerAlsBueros(ergebnis)
        stand = jetztText()
        geoCache.clear()
        speichern()
        if (anzahlNeu > 0) meldung = "$anzahlNeu neue Treffer."
    }

    /** Nur ohne Server (der Server macht das selbst): Gewinner aus Zuschlägen als Büros merken. */
    private fun gewinnerAlsBueros(liste: List<Treffer>) {
        val vorhanden = bueros.associateBy { it.id }.toMutableMap()
        for (t in liste) {
            if (t.art != "Zuschlag" || t.gewinner.isBlank()) continue
            val namen = t.gewinner.split(";").map { it.trim() }.filter { it.isNotEmpty() }
            for (name in namen) {
                val id = bueroId(name)
                if (id.isEmpty() || id in vorhanden) continue
                vorhanden[id] = Buero(
                    id = id, name = name,
                    mail = if (namen.size == 1) t.mailGewinner.ifEmpty { t.entwurf?.an ?: "" } else "",
                    bezug = "Sie haben den Zuschlag für „${t.titel}“ erhalten, herzlichen Glückwunsch. " +
                        "Bei Projekten dieser Art biete ich Unterstützung an",
                    leistung = mapOf("bim" to "BIM", "heizlast" to "Heizlast", "entwaesserung" to "Entwässerung")[t.fachgebiet] ?: "",
                    quelle = "Zuschlagsbekanntmachung ${t.quelle}".trim(),
                    quelleUrl = t.link,
                    herkunft = JSONArray().put(
                        JSONObject().put("id", t.id).put("titel", t.titel).put("fachgebiet", t.fachgebiet)
                            .put("auftraggeber", t.auftraggeber)
                    ).toString(),
                    angelegt = LocalDate.now().toString(),
                )
            }
        }
        bueros = vorhanden.values.toList()
    }

    /** Wartende Änderungen zum Server schicken. true = alles gesendet. */
    private suspend fun warteschlangeSenden(): Boolean {
        if (!angemeldet) return false
        if (geldAmServer == null && warteschlange.any { istGeldOp(it) }) geldPruefen()
        if (aufgabenAmServer == null && warteschlange.any { istAufgabeOp(it) }) aufgabenPruefen()
        val zurueck = mutableListOf<Op>()   // Buchungen, die der Server noch nicht annehmen kann
        try {
            return schlangeAbarbeiten(zurueck)
        } finally {
            if (zurueck.isNotEmpty()) {
                warteschlange = zurueck + warteschlange
                speichern()
            }
        }
    }

    private fun istGeldOp(op: Op) = op.pfad.startsWith("/api/buchung")
    private fun istAufgabeOp(op: Op) = op.pfad.startsWith("/api/aufgabe")

    private suspend fun schlangeAbarbeiten(zurueck: MutableList<Op>): Boolean {
        val umbenannt = HashMap<String, String>()
        while (warteschlange.isNotEmpty()) {
            var op = warteschlange.first()
            if ((istGeldOp(op) && geldAmServer != true) || (istAufgabeOp(op) && aufgabenAmServer != true)) {
                zurueck.add(op); warteschlange = warteschlange.drop(1); continue
            }
            umbenannt.forEach { (alt, neu) -> op = op.copy(pfad = op.pfad.replace(Api.pfad(alt), Api.pfad(neu))) }
            try {
                val antwort = Api.senden(server, token, op)
                if (op.lokaleId.isNotEmpty()) {
                    val neueId = antwort.s("id")
                    if (neueId.isNotEmpty()) {
                        umbenannt[op.lokaleId] = neueId
                        treffer = treffer.map { if (it.id == op.lokaleId) it.copy(id = neueId) else it }
                        warteschlange = warteschlange.map {
                            it.copy(pfad = it.pfad.replace(Api.pfad(op.lokaleId), Api.pfad(neueId)))
                        }
                    }
                }
            } catch (e: ApiFehler) {
                if (e.code == 401) {
                    abmeldenIntern()
                    meldung = "Anmeldung abgelaufen. Bitte in den Einstellungen neu anmelden."
                    speichern()
                    return false
                }
                if (e.code == 0 || e.code >= 500) {
                    meldung = e.message
                    speichern()
                    return false
                }
                // 4xx (z. B. Eintrag gibt es nicht mehr): Änderung verwerfen, sonst hängt die Schlange fest
                meldung = "Eine Änderung konnte nicht übernommen werden: ${e.message}"
            } catch (e: IOException) {
                speichern()
                return false
            }
            warteschlange = warteschlange.drop(1)
        }
        speichern()
        return true
    }

    // ================= Buchhaltung =================

    /** Prüft, ob der Server die Buchhaltung kennt. Gibt die Buchungen zurück (oder null). */
    private suspend fun geldPruefen(): JSONArray? {
        return try {
            val o = JSONObject(Api.anfrage("${Api.basis(server)}/api/buchungen", token = token))
            geldAmServer = true
            o.optJSONArray("buchungen") ?: JSONArray()
        } catch (e: ApiFehler) {
            if (e.code == 404) geldAmServer = false else throw e
            null
        }
    }

    private suspend fun buchungenHolen() {
        val a = geldPruefen() ?: return
        // eigene, noch nicht übertragene Buchungen behalten
        val wartend = warteschlange.filter { istGeldOp(it) }.map { it.pfad }.toSet()
        val lokal = buchungen.filter { "/api/buchung/${Api.pfad(it.id)}" in wartend }.associateBy { it.id }
        val vomServer = (0 until a.length()).map { Buchung.aus(a.getJSONObject(it)) }
        val geloescht = warteschlange.filter { istGeldOp(it) && it.methode == "DELETE" }.map { it.pfad }.toSet()
        buchungen = (vomServer.map { lokal[it.id] ?: it } + lokal.values.filter { l -> vomServer.none { it.id == l.id } })
            .filter { "/api/buchung/${Api.pfad(it.id)}" !in geloescht }
    }

    // ================= To-dos =================

    private suspend fun aufgabenPruefen(): JSONArray? {
        return try {
            val o = JSONObject(Api.anfrage("${Api.basis(server)}/api/aufgaben", token = token))
            aufgabenAmServer = true
            o.optJSONArray("aufgaben") ?: JSONArray()
        } catch (e: ApiFehler) {
            if (e.code == 404) aufgabenAmServer = false else throw e
            null
        }
    }

    private suspend fun aufgabenHolen() {
        val a = aufgabenPruefen() ?: return
        val pfade = warteschlange.filter { istAufgabeOp(it) }
        val wartend = pfade.map { it.pfad }.toSet()
        val geloescht = pfade.filter { it.methode == "DELETE" }.map { it.pfad }.toSet()
        val lokal = aufgaben.filter { aufgabePfad(it.id) in wartend }.associateBy { it.id }
        val vomServer = (0 until a.length()).map { Aufgabe.aus(a.getJSONObject(it)) }
        aufgaben = (vomServer.map { lokal[it.id] ?: it } + lokal.values.filter { l -> vomServer.none { it.id == l.id } })
            .filter { aufgabePfad(it.id) !in geloescht }
    }

    private fun aufgabePfad(id: String) = "/api/aufgabe/${Api.pfad(id)}"

    fun aufgabe(id: String?): Aufgabe? = aufgaben.firstOrNull { it.id == id }

    fun aufgabeSpeichern(a: Aufgabe): Aufgabe {
        val jetzt = java.time.Instant.now().toString()
        val n = if (a.id.isEmpty()) a.copy(id = "a|a" + java.util.UUID.randomUUID().toString().take(12), angelegt = jetzt,
            reihenfolge = if (a.reihenfolge == 0.0) System.currentTimeMillis().toDouble() else a.reihenfolge) else a
        val fertig = n.copy(geaendert = jetzt)
        aufgaben = if (aufgaben.any { it.id == fertig.id }) aufgaben.map { if (it.id == fertig.id) fertig else it } else aufgaben + fertig
        einreihen(Op("PUT", aufgabePfad(fertig.id), fertig.felder().toString()))
        return fertig
    }

    /** Abhaken: wiederkehrende Aufgaben rücken auf den nächsten Termin, andere gelten als erledigt. */
    fun abhaken(id: String) {
        val a = aufgabe(id) ?: return
        if (a.wiederholung.isNotEmpty() && !a.erledigt) {
            aufgabeSpeichern(a.copy(faellig = naechsterTermin(a.faelligD ?: LocalDate.now(), a.wiederholung).toString()))
            meldung = "Nächster Termin: ${de(naechsterTermin(a.faelligD ?: LocalDate.now(), a.wiederholung))}"
        } else {
            aufgabeSpeichern(a.copy(erledigt = !a.erledigt, erledigtAm = if (a.erledigt) "" else LocalDate.now().toString()))
        }
    }

    fun aufgabeLoeschen(id: String) {
        aufgaben = aufgaben.filterNot { it.id == id }
        val pfad = aufgabePfad(id)
        warteschlange = warteschlange.filterNot { it.pfad == pfad }
        einreihen(Op("DELETE", pfad))
    }

    fun buchung(id: String?): Buchung? = buchungen.firstOrNull { it.id == id }

    /** Neu anlegen (id leer) oder ändern. Der Server nimmt die ID der App an (PUT legt auch neu an). */
    fun buchungSpeichern(b: Buchung): Buchung {
        val n = if (b.id.isEmpty()) b.copy(id = "b|a" + java.util.UUID.randomUUID().toString().take(12), angelegt = java.time.Instant.now().toString()) else b
        val fertig = n.copy(geaendert = java.time.Instant.now().toString())
        buchungen = if (buchungen.any { it.id == fertig.id }) buchungen.map { if (it.id == fertig.id) fertig else it } else buchungen + fertig
        einreihen(Op("PUT", "/api/buchung/${Api.pfad(fertig.id)}", fertig.felder().toString()))
        return fertig
    }

    fun buchungLoeschen(id: String) {
        buchungen = buchungen.filterNot { it.id == id }
        val pfad = "/api/buchung/${Api.pfad(id)}"
        warteschlange = warteschlange.filterNot { it.pfad == pfad }
        einreihen(Op("DELETE", pfad))
    }

    fun bezahlt(id: String, am: String = LocalDate.now().toString()) {
        val b = buchung(id) ?: return
        buchungSpeichern(b.copy(status = "bezahlt", bezahltAm = am))
    }

    fun geldBasisSetzen(nachZahlung: Boolean) {
        geldNachZahlung = nachZahlung
        prefs.edit().putBoolean("geld_zahlung", nachZahlung).apply()
    }

    // ================= Aufträge bearbeiten =================

    fun eintrag(id: String?): Treffer? = treffer.firstOrNull { it.id == id }

    /**
     * Felder eines Treffers ändern: status, notiz, grund, wiedervorlage, gelesen, auftragswert.
     * Verlaufseintrag wird wie im Desktop-Programm automatisch gebildet.
     */
    fun bearbeiten(id: String, felder: Map<String, Any>) {
        val alt = eintrag(id) ?: return
        val schritte = mutableListOf<String>()
        (felder["status"] as? String)?.let { if (it != alt.status) schritte.add("Status: ${alt.status} → $it") }
        (felder["wiedervorlage"] as? String)?.let {
            if (it != alt.wiedervorlage) schritte.add("Wiedervorlage: " + (de(alsDatum(it)).ifEmpty { "entfernt" }))
        }
        (felder["auftragswert"] as? String)?.let {
            if (it != alt.auftragswert) schritte.add("Auftragswert: " + (euro(alsEuro(it)).ifEmpty { "entfernt" }))
        }
        (felder["grund"] as? String)?.let { if (it.isNotEmpty() && it != alt.grund) schritte.add("Grund: $it") }

        var neu = alt
        felder.forEach { (k, v) ->
            neu = when (k) {
                "status" -> neu.copy(status = v as String)
                "notiz" -> neu.copy(notiz = v as String)
                "grund" -> neu.copy(grund = v as String)
                "wiedervorlage" -> neu.copy(wiedervorlage = v as String)
                "auftragswert" -> neu.copy(auftragswert = v as String)
                "gelesen" -> neu.copy(gelesen = v as Boolean)
                else -> neu
            }
        }
        if (neu == alt) return
        val text = schritte.joinToString("; ")
        if (text.isNotEmpty()) neu = neu.copy(verlauf = neu.verlauf + listOf(listOf(jetztText(), text)))
        treffer = treffer.map { if (it.id == id) neu else it }

        val body = JSONObject()
        felder.forEach { (k, v) -> body.put(k, if (v is Boolean) (if (v) 1 else 0) else v) }
        if (text.isNotEmpty()) body.put("verlauf_eintrag", text)
        einreihen(Op("PUT", "/api/bearbeitung/${Api.pfad(id)}", body.toString()))
    }

    fun statusSetzen(id: String, status: String, grund: String? = null) {
        val f = mutableMapOf<String, Any>("status" to status, "gelesen" to true)
        if (grund != null) f["grund"] = grund
        bearbeiten(id, f)
    }

    fun gelesen(id: String) {
        val t = eintrag(id) ?: return
        if (!t.gelesen) bearbeiten(id, mapOf("gelesen" to true))
    }

    fun eigenerAuftrag(titel: String, auftraggeber: String, ort: String, frist: String, link: String, beschreibung: String): String {
        val id = "lokal-${System.currentTimeMillis()}"
        val t = Treffer(
            id = id, fachgebiet = "eigen", fachgebietName = "Eigene", gefunden = LocalDate.now().toString(),
            titel = titel, auftraggeber = auftraggeber, ort = ort, art = "Eigener Auftrag", frist = frist, link = link,
            beschreibung = beschreibung, eigen = true, status = "Interessant", gelesen = true,
            verlauf = listOf(listOf(jetztText(), "Selbst eingetragen")),
        )
        treffer = listOf(t) + treffer
        val body = JSONObject().put("titel", titel).put("auftraggeber", auftraggeber).put("ort", ort).put("frist", frist)
            .put("link", link).put("beschreibung", beschreibung).put("fachgebiet", "eigen")
        einreihen(Op("POST", "/api/eigen", body.toString(), lokaleId = id))
        // Status "Interessant" auch am Server setzen
        einreihen(Op("PUT", "/api/bearbeitung/${Api.pfad(id)}", JSONObject().put("status", "Interessant").put("gelesen", 1).toString()))
        return id
    }

    fun eigenenLoeschen(id: String) {
        treffer = treffer.filterNot { it.id == id }
        if (id.startsWith("lokal-") && warteschlange.any { it.lokaleId == id }) {
            // noch nie beim Server angekommen: einfach aus der Schlange nehmen
            warteschlange = warteschlange.filterNot { it.lokaleId == id || it.pfad.contains(Api.pfad(id)) }
            speichernUndSenden()
        } else {
            einreihen(Op("DELETE", "/api/eigen/${Api.pfad(id)}"))
        }
    }

    // ================= Büros =================

    fun buero(id: String?): Buero? = bueros.firstOrNull { it.id == id }

    fun bueroAendern(id: String, felder: Map<String, String>, verlaufText: String? = null) {
        val alt = buero(id) ?: return
        var neu = alt
        felder.forEach { (k, v) ->
            neu = when (k) {
                "name" -> neu.copy(name = v)
                "ansprechpartner" -> neu.copy(ansprechpartner = v)
                "mail" -> neu.copy(mail = v)
                "telefon" -> neu.copy(telefon = v)
                "web" -> neu.copy(web = v)
                "strasse" -> neu.copy(strasse = v)
                "ort" -> neu.copy(ort = v)
                "leistung" -> neu.copy(leistung = v)
                "bezug" -> neu.copy(bezug = v)
                "status" -> neu.copy(status = v)
                "angeschrieben" -> neu.copy(angeschrieben = v)
                "wiedervorlage" -> neu.copy(wiedervorlage = v)
                "notiz" -> neu.copy(notiz = v)
                else -> neu
            }
        }
        var text = verlaufText ?: ""
        if (text.isEmpty() && neu.status != alt.status) text = "Status: ${alt.status} → ${neu.status}"
        if (neu == alt && text.isEmpty()) return
        if (text.isNotEmpty()) neu = neu.copy(verlauf = neu.verlauf + listOf(listOf(jetztText(), text)))
        bueros = bueros.map { if (it.id == id) neu else it }
        val body = JSONObject(felder)
        if (text.isNotEmpty()) body.put("verlauf_eintrag", text)
        einreihen(Op("PUT", "/api/buero/${Api.pfad(id)}", body.toString()))
    }

    /** Büros anlegen oder ergänzen (leere Felder überschreiben nichts). Gibt die Zahl neuer Büros zurück. */
    fun buerosAnlegen(liste: List<Map<String, String>>): Int {
        val alle = bueros.associateBy { it.id }.toMutableMap()
        var neu = 0
        val gesendet = JSONArray()
        for (z in liste) {
            val name = z["name"]?.trim().orEmpty()
            val id = bueroId(name)
            if (id.isEmpty()) continue
            val b = alle[id] ?: Buero(id = id, name = name, angelegt = LocalDate.now().toString()).also { neu++ }
            fun w(k: String, alt: String) = z[k]?.takeIf { it.isNotBlank() } ?: alt
            alle[id] = b.copy(
                ansprechpartner = w("ansprechpartner", b.ansprechpartner), mail = w("mail", b.mail),
                telefon = w("telefon", b.telefon), web = w("web", b.web), strasse = w("strasse", b.strasse),
                ort = w("ort", b.ort), leistung = w("leistung", b.leistung), quelle = w("quelle", b.quelle),
                quelleUrl = w("quelle_url", b.quelleUrl), notiz = if (b.notiz.isEmpty()) w("notiz", "") else b.notiz,
            )
            gesendet.put(JSONObject(z))
        }
        bueros = alle.values.toList()
        if (gesendet.length() > 0) einreihen(Op("POST", "/api/bueros", JSONObject().put("bueros", gesendet).toString()))
        return neu
    }

    fun bueroLoeschen(id: String) {
        bueros = bueros.filterNot { it.id == id }
        einreihen(Op("DELETE", "/api/buero/${Api.pfad(id)}"))
    }

    /** Nach dem Verschicken eines Briefs: Status, Datum und Wiedervorlage in 4 Wochen */
    fun briefVermerken(id: String, leistung: String) {
        val b = buero(id) ?: return
        val status = if (b.status == "Brief geschickt" || b.status == "2. Brief geschickt") "2. Brief geschickt" else "Brief geschickt"
        bueroAendern(
            id,
            mapOf("status" to status, "angeschrieben" to LocalDate.now().toString(),
                "wiedervorlage" to LocalDate.now().plusDays(28).toString()),
            "$status ($leistung)"
        )
    }

    // ================= Einstellungen =================

    fun e(k: String): String = einst[k] ?: ""

    fun einstellungenSetzen(werte: Map<String, String>) {
        val geaendert = werte.filter { (k, v) -> einst[k] != v }
        if (geaendert.isEmpty()) return
        einst = einst + geaendert
        if ("standort_plz" in geaendert) geoCache.clear()
        einreihen(Op("PUT", "/api/einstellungen", JSONObject(geaendert).toString()))
    }

    fun vorlage(leistung: String): Pair<String, String> {
        val std = K.BRIEF_VORLAGEN[leistung] ?: Pair("", "")
        val eigene = runCatching { JSONObject(e("brief_vorlagen").ifEmpty { "{}" }).optJSONObject(leistung) }.getOrNull()
            ?: return std
        return Pair(eigene.s("betreff").ifEmpty { std.first }, eigene.s("text").ifEmpty { std.second })
    }

    fun vorlageSetzen(leistung: String, betreff: String, text: String) {
        val o = runCatching { JSONObject(e("brief_vorlagen").ifEmpty { "{}" }) }.getOrDefault(JSONObject())
        o.put(leistung, JSONObject().put("betreff", betreff).put("text", text))
        einstellungenSetzen(mapOf("brief_vorlagen" to o.toString()))
    }

    fun vorlageZuruecksetzen(leistung: String) {
        val o = runCatching { JSONObject(e("brief_vorlagen").ifEmpty { "{}" }) }.getOrDefault(JSONObject())
        o.remove(leistung)
        einstellungenSetzen(mapOf("brief_vorlagen" to o.toString()))
    }

    suspend fun anmelden(adresse: String, passwort: String): Boolean {
        return try {
            val t = Api.anmelden(adresse, passwort)
            server = Api.basis(adresse)
            token = t
            prefs.edit().putString("server", server).putString("token", token).apply()
            meldung = "Angemeldet. Daten werden abgeglichen."
            aktualisieren()
            true
        } catch (e: Exception) {
            meldung = "Anmeldung fehlgeschlagen: ${e.message}"
            false
        }
    }

    private fun abmeldenIntern() {
        token = ""
        prefs.edit().putString("token", "").apply()
    }

    fun abmelden() {
        abmeldenIntern()
    }

    /** Server-Verbindung ganz trennen: App arbeitet dann wieder nur auf dem Handy (mit GitHub-Treffern). */
    fun serverEntfernen() {
        server = ""
        token = ""
        prefs.edit().putString("server", "").putString("token", "").apply()
    }

    fun githubTokenSetzen(t: String) {
        githubToken = t.trim()
        prefs.edit().putString("github_token", githubToken).apply()
    }

    private fun einreihen(op: Op) {
        warteschlange = warteschlange + op
        speichernUndSenden()
    }

    private suspend fun versionPruefen() {
        runCatching {
            val neu = Api.neuesteVersion()
            val meine = BuildConfigHelfer.versionText(getApplication())
            if (versionNeuer(neu, meine)) neueVersion = neu
        }
    }

    // ================= Ableitungen für die Anzeige =================

    val heimat: Geo? get() = orte.plz(e("standort_plz").trim())

    fun geo(t: Treffer): Geo? = geoCache.getOrPut(t.id + "|" + t.ort) { orte.finde(t.ort) ?: orte.finde(t.auftraggeber) }

    fun km(t: Treffer): Int? {
        val h = heimat ?: return null
        val g = geo(t) ?: return null
        return entfernungKm(h, g).toInt()
    }

    fun kmBuero(b: Buero): Int? {
        val h = heimat ?: return null
        val g = orte.finde(b.ort) ?: return null
        return entfernungKm(h, g).toInt()
    }

    fun passtFilter(t: Treffer, mitAnsicht: Boolean = true): Boolean {
        if (fach != "Alle" && t.fachName != fach) return false
        if (umkreis > 0) {
            val km = km(t) ?: return false
            if (km > umkreis) return false
        }
        val q = suche.trim().lowercase()
        if (q.isNotEmpty()) {
            val heu = listOf(t.titel, t.auftraggeber, t.ort, t.gewinner, t.notiz, t.beschreibung, t.kategorie,
                geo(t)?.plz ?: "").joinToString(" ").lowercase()
            if (!q.split(Regex("""\s+""")).all { heu.contains(it) }) return false
        }
        if (!mitAnsicht) return true
        return when (ansicht) {
            "Alle" -> true
            "Offene" -> !t.erledigt
            "Laufende Projekte" -> t.status in K.PROJEKT
            "Frist in 7 Tagen" -> t.fristBald
            "Wiedervorlage fällig" -> t.wvFaellig
            "Ungelesen" -> !t.gelesen
            else -> t.status == ansicht
        }
    }

    fun gefiltert(): List<Treffer> {
        val l = treffer.filter { passtFilter(it) }
        return when (sortierung) {
            "Punkte" -> l.sortedByDescending { it.punkte }
            "Frist" -> l.sortedBy { it.fristDatum ?: LocalDate.MAX }
            "PLZ" -> l.sortedBy { geo(it)?.plz ?: "99999" }
            "Entfernung" -> l.sortedBy { km(it) ?: Int.MAX_VALUE }
            "Wiedervorlage" -> l.sortedBy { it.wvDatum ?: LocalDate.MAX }
            else -> l.sortedWith(compareByDescending<Treffer> { it.gefunden }.thenByDescending { it.punkte })
        }
    }

    fun buerosGefiltert(): List<Buero> {
        val q = bueroSuche.trim().lowercase()
        return bueros.filter { b ->
            (bueroFilter == "Alle" || b.status == bueroFilter) &&
                (q.isEmpty() || listOf(b.name, b.ort, b.strasse, b.leistung, b.notiz, b.ansprechpartner)
                    .joinToString(" ").lowercase().let { heu -> q.split(Regex("""\s+""")).all { heu.contains(it) } }) &&
                (umkreis == 0 || (kmBuero(b)?.let { it <= umkreis } ?: false))
        }.sortedWith(compareBy<Buero> { it.plz.ifEmpty { "99999" } }.thenBy { it.name.lowercase() })
    }

    /** Passende Briefvorlage für ein Büro: Feld Leistung, sonst Fachgebiet aus Zuschlägen */
    fun leistungFuer(b: Buero): String? {
        val text = "${b.leistung} ${b.herkunftFach}".lowercase()
        for ((l, w) in listOf("Entwässerung" to "entw", "Heizlast" to "heiz", "BIM" to "bim")) {
            if (text.contains(w)) return l
        }
        return null
    }

    /** Text für Claude: welche Treffer passen nicht / gut (zum Nachschärfen der Regeln) */
    fun feedbackText(): String? {
        val schlecht = treffer.filter { it.status == "Passt nicht" }
        val gut = treffer.filter { it.status in setOf("Interessant", "Angefragt", "Angebot abgegeben", "Gewonnen") && !it.eigen }
        if (schlecht.isEmpty() && gut.isEmpty()) return null
        fun zeile(t: Treffer) = "- [${t.fachName}] ${t.titel} (${t.auftraggeber}, ${t.punkte} Pkt, ${t.art})"
        val s = StringBuilder("Feedback zu den Treffern des Ausschreibungs-Agenten, bitte Regeln anpassen:\n\n")
        if (schlecht.isNotEmpty()) {
            s.append("PASST NICHT:\n")
            schlecht.forEach { s.append(zeile(it)).append(if (it.grund.isNotEmpty()) "\n  Grund: ${it.grund}" else "").append("\n") }
            s.append("\n")
        }
        if (gut.isNotEmpty()) {
            s.append("PASST GUT (mehr davon):\n")
            gut.forEach { s.append(zeile(it)).append("\n") }
        }
        return s.toString()
    }
}

fun versionNeuer(neu: String, alt: String): Boolean {
    fun teile(v: String) = v.trim().split(" ")[0].split(".").map { it.toIntOrNull() ?: 0 }
    val a = teile(neu)
    val b = teile(alt)
    for (i in 0 until maxOf(a.size, b.size)) {
        val x = a.getOrElse(i) { 0 }
        val y = b.getOrElse(i) { 0 }
        if (x != y) return x > y
    }
    return false
}

object BuildConfigHelfer {
    fun versionText(c: Context): String =
        runCatching { c.packageManager.getPackageInfo(c.packageName, 0).versionName ?: "" }.getOrDefault("")
}
