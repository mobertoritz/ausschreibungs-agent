package de.bimundcad.auftragsmanager

import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/** Feste Listen, gleich wie im Desktop-Programm und in der Web-App. */
object K {
    const val REPO = "mobertoritz/ausschreibungs-agent"
    const val TREFFER_URL = "https://raw.githubusercontent.com/$REPO/main/daten/treffer.json"
    const val VERSION_URL = "https://raw.githubusercontent.com/$REPO/main/android-app/VERSION"
    const val DOWNLOAD_URL = "https://github.com/$REPO/releases/download/android/Auftragsmanager.apk"

    val STATUS = listOf(
        "Neu", "Interessant", "Angefragt", "Angebot abgegeben", "Gewonnen", "In Arbeit",
        "Abgeschlossen", "Verloren", "Passt nicht"
    )
    val ERLEDIGT = setOf("Abgeschlossen", "Verloren", "Passt nicht")
    val PROJEKT = setOf("Gewonnen", "In Arbeit")
    val PIPELINE = listOf("Interessant", "Angefragt", "Angebot abgegeben", "Gewonnen", "In Arbeit", "Abgeschlossen")
    val FACHGEBIETE = linkedMapOf(
        "bim" to "BIM/CAD", "heizlast" to "Heizlast/TGA", "entwaesserung" to "Entwässerung", "eigen" to "Eigene"
    )
    val GRUENDE = listOf(
        "Bauleistung / Lieferung, keine Planung", "Falsches Fachgebiet", "Zu groß / Generalplanung",
        "Zu weit weg", "Nur Wartung / Betrieb", "Frist zu knapp", "Schon bekannt / doppelt"
    )
    val ANSICHTEN = listOf("Offene", "Alle", "Laufende Projekte", "Frist in 7 Tagen", "Wiedervorlage fällig", "Ungelesen") + STATUS

    // Akquise läuft per Brief: E-Mail-Werbung an Firmen ohne vorherige Einwilligung ist unzulässig (UWG § 7).
    val BUERO_STATUS = listOf(
        "Neu", "Brief geplant", "Brief geschickt", "2. Brief geschickt", "Antwort erhalten", "Kunde",
        "Kein Interesse / Sperre"
    )
    val BUERO_AKTIV = setOf("Antwort erhalten", "Kunde")
    const val SPERRE = "Kein Interesse / Sperre"
    val LEISTUNGEN = listOf("Entwässerung", "Heizlast", "BIM")
    const val AUSTRAGEN =
        "Sie möchten keine weiteren Schreiben von mir? Eine kurze Nachricht genügt, dann nehme ich Sie aus meiner Liste."

    val BRIEF_VORLAGEN: Map<String, Pair<String, String>> = mapOf(
        "Entwässerung" to Pair(
            "Entwässerungsanträge als Zuarbeit – schnell, prüffähig, zum Festpreis",
            "Sehr geehrte Damen und Herren,\n\n{bezug}" +
                "ich bin technischer Zeichner und Systemplaner und erstelle für Planungsbüros Entwässerungsgesuche " +
                "nach DIN 1986-100 und DIN EN 12056: Lagepläne und Grundrisse der Grundstücksentwässerung, Schnitte, " +
                "Bemessung der Leitungen, Überflutungs- und Rückhaltenachweis sowie die Formulare der jeweiligen Stadt.\n\n" +
                "Sie geben mir Ihre Pläne (DWG, PDF oder IFC), ich liefere die fertigen Unterlagen zur Unterschrift durch " +
                "Ihren Bauvorlageberechtigten. Typisch innerhalb von [X] Arbeitstagen, zum Festpreis ab [Y] € netto für " +
                "ein Einfamilienhaus.\n\n" +
                "Das lohnt sich für Sie, wenn Entwässerungsanträge bei Ihnen Zeit binden, die im Entwurf fehlt, oder wenn " +
                "Spitzen abgefangen werden müssen.\n\n" +
                "Ein Beispielplan liegt bei. Haben Sie grundsätzlich Interesse an einer solchen Zuarbeit? Dann melden Sie sich gern per Mail an {mail} oder unter {telefon}."
        ),
        "Heizlast" to Pair(
            "Raumweise Heizlast nach DIN EN 12831 als externe Zuarbeit",
            "Sehr geehrte Damen und Herren,\n\n{bezug}" +
                "ich bin technischer Zeichner und Systemplaner und rechne für TGA-Büros die raumweise Heizlast nach " +
                "DIN EN 12831-1 aus Grundrissen, Schnitten und Bauteilaufbauten. Auf Wunsch kommen Heizflächenauslegung, " +
                "hydraulischer Abgleich und das Zeichnen von TGA-Plänen in CAD oder im BIM-Modell dazu.\n\n" +
                "Sie bekommen eine nachvollziehbare Berechnung mit allen Randbedingungen als PDF, damit Ihr Projektleiter " +
                "sie prüfen und übernehmen kann.\n\n" +
                "Gerade in den Leistungsphasen 3 und 5 entlastet das Ihr Team, ohne dass Sie jemanden einstellen müssen. " +
                "Abrechnung pro Projekt oder nach Stunden.\n\n" +
                "Ein anonymisiertes Beispiel liegt bei. Haben Sie grundsätzlich Interesse an einer solchen Zuarbeit? Dann erreichen Sie mich unter {mail} oder {telefon}."
        ),
        "BIM" to Pair(
            "Attribute, Positionsnummern und Ortskennzeichnung im BIM-Modell – als Zuarbeit",
            "Sehr geehrte Damen und Herren,\n\n{bezug}" +
                "bei öffentlichen Auftraggebern wie dem BLB NRW stecken in BIM-Projekten viele Stunden Datenpflege: " +
                "Attribute nach AIA befüllen und prüfen, Positionsnummern vergeben, Ortskennzeichnung (OKS) einpflegen, " +
                "Listen ein- und auslesen.\n\n" +
                "Genau diese Arbeit übernehme ich als technischer Zeichner und Systemplaner. Zuletzt habe ich für ein " +
                "BLB-NRW-Projekt Leuchten mit Positionsnummern und Ortskennzeichnung im Modell versehen. Ich liefere " +
                "geprüfte Modelle mit Prüfprotokoll zurück.\n\n" +
                "Sie sparen damit teure Architekten- und Ingenieurstunden für Routinearbeit und halten die AIA-Termine.\n\n" +
                "Haben Sie grundsätzlich Interesse an einer solchen Zuarbeit? Dann melden Sie sich unter {mail} oder {telefon}. Ich zeige Ihnen gern in 15 Minuten am " +
                "Bildschirm, wie das bei Ihnen aussehen könnte."
        ),
    )
    const val ANTWORT_BETREFF = "Re: Ihre Nachricht – Zusammenarbeit"
    const val ANTWORT_TEXT =
        "Guten Tag,\n\ndanke für Ihre Rückmeldung. Damit ich Ihnen ein Angebot machen kann, schicken Sie mir bitte:\n" +
            "- die Pläne (DWG, PDF oder IFC),\n- Stadt/Netzbetreiber (Entwässerung) bzw. Gebäudeart und Standort (Heizlast),\n" +
            "- Ihren Wunschtermin.\n\nSie bekommen das Angebot innerhalb von 24 Stunden.\n\nViele Grüße\n{name}\n{strasse}, {ort}\nTel. {telefon}"
}

// ---------- kleine JSON-Helfer (org.json liefert bei null sonst den Text "null") ----------
fun JSONObject.s(k: String): String = if (!has(k) || isNull(k)) "" else optString(k, "")
fun JSONObject.b(k: String): Boolean = when (val v = opt(k)) {
    is Boolean -> v
    is Number -> v.toInt() != 0
    is String -> v == "1" || v.equals("true", true)
    else -> false
}
fun JSONObject.liste(k: String): List<String> {
    val a = optJSONArray(k) ?: return emptyList()
    return (0 until a.length()).map { a.optString(it, "") }
}

// ---------- Datum, Geld ----------
private val DE = DateTimeFormatter.ofPattern("dd.MM.yyyy")
private val DE_ZEIT = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm")

fun alsDatum(s: String?): LocalDate? {
    val t = (s ?: "").trim()
    if (t.isEmpty()) return null
    Regex("""^(\d{4})-(\d{2})-(\d{2})""").find(t)?.let { m ->
        return runCatching { LocalDate.of(m.groupValues[1].toInt(), m.groupValues[2].toInt(), m.groupValues[3].toInt()) }.getOrNull()
    }
    Regex("""^(\d{1,2})\.(\d{1,2})\.(\d{4})""").find(t)?.let { m ->
        return runCatching { LocalDate.of(m.groupValues[3].toInt(), m.groupValues[2].toInt(), m.groupValues[1].toInt()) }.getOrNull()
    }
    return null
}

fun de(d: LocalDate?): String = d?.format(DE) ?: ""
fun jetztText(): String = LocalDateTime.now().format(DE_ZEIT)

/** '12.500', '12500,50 €', '12 T€' -> 12500.0 oder null (wie im Desktop-Programm) */
fun alsEuro(s: String?): Double? {
    var t = (s ?: "").lowercase().replace("€", "").replace("eur", "").replace(" ", "").trim()
    if (t.isEmpty()) return null
    var faktor = 1.0
    if (t.endsWith("tsd")) { faktor = 1000.0; t = t.removeSuffix("tsd") }
    else if (t.endsWith("t")) { faktor = 1000.0; t = t.removeSuffix("t") }
    if (t.contains(",")) t = t.replace(".", "").replace(",", ".")
    else if (t.count { it == '.' } >= 1 && t.substringAfterLast('.').length == 3) t = t.replace(".", "")
    return t.toDoubleOrNull()?.times(faktor)
}

fun euro(betrag: Double?): String {
    if (betrag == null || betrag == 0.0) return ""
    return String.format(java.util.Locale.GERMANY, "%,.0f €", betrag)
}

fun tageText(d: LocalDate?): String {
    if (d == null) return ""
    val n = java.time.temporal.ChronoUnit.DAYS.between(LocalDate.now(), d)
    return when {
        n == 0L -> "heute"
        n == 1L -> "morgen"
        n == -1L -> "gestern"
        n > 0 -> "in $n Tagen"
        else -> "vor ${-n} Tagen"
    }
}

/** Gleiche Normalisierung wie Desktop und Server, damit Büros nicht doppelt angelegt werden. */
fun bueroId(name: String): String {
    var t = name.lowercase().replace(Regex("[^a-z0-9äöüß]+"), " ")
    t = t.replace(Regex("""\b(gmbh|mbh|co|kg|ag|ug|haftungsbeschränkt|partg|mbb|gbr|ohg|e k|ek|ingenieurgesellschaft)\b"""), " ")
    return t.replace(Regex("""\s+"""), " ").trim()
}

// ---------- Daten ----------
data class Entwurf(val an: String, val betreff: String, val text: String)

data class Treffer(
    val id: String,
    val fachgebiet: String = "eigen",
    val fachgebietName: String = "",
    val gefunden: String = "",
    val titel: String = "",
    val auftraggeber: String = "",
    val ort: String = "",
    val art: String = "",
    val kategorie: String = "",
    val punkte: Int = 0,
    val top: Boolean = false,
    val frist: String = "",
    val gewinner: String = "",
    val mailGewinner: String = "",
    val mailAuftraggeber: String = "",
    val quelle: String = "",
    val link: String = "",
    val gruende: List<String> = emptyList(),
    val cpv: List<String> = emptyList(),
    val beschreibung: String = "",
    val entwurf: Entwurf? = null,
    val eigen: Boolean = false,
    // Bearbeitung
    val status: String = "Neu",
    val notiz: String = "",
    val grund: String = "",
    val wiedervorlage: String = "",
    val gelesen: Boolean = false,
    val auftragswert: String = "",
    val verlauf: List<List<String>> = emptyList(),
) {
    val fristDatum: LocalDate? get() = alsDatum(frist)
    val wvDatum: LocalDate? get() = alsDatum(wiedervorlage)
    val erledigt: Boolean get() = status in K.ERLEDIGT
    val fristBald: Boolean
        get() {
            val f = fristDatum ?: return false
            val h = LocalDate.now()
            return !erledigt && !f.isBefore(h) && !f.isAfter(h.plusDays(7))
        }
    val wvFaellig: Boolean get() = !erledigt && (wvDatum?.let { !it.isAfter(LocalDate.now()) } ?: false)
    val fachName: String get() = K.FACHGEBIETE[fachgebiet] ?: fachgebietName

    /** Tage seit der letzten Statusänderung (für "Nachfassen?") */
    fun tageSeitStatus(): Long {
        for (e in verlauf.asReversed()) {
            if (e.size >= 2 && e[1].startsWith("Status")) {
                // "09.12.2026 14:05" (App/Desktop) oder "09.12.2026, 14:05" (Server)
                val d = alsDatum(e[0]) ?: return 0L
                return java.time.temporal.ChronoUnit.DAYS.between(d, LocalDate.now())
            }
        }
        return 0L
    }

    fun json(): JSONObject = JSONObject().apply {
        put("id", id); put("fachgebiet", fachgebiet); put("fachgebietName", fachgebietName)
        put("gefunden", gefunden); put("titel", titel); put("auftraggeber", auftraggeber); put("ort", ort)
        put("art", art); put("kategorie", kategorie); put("punkte", punkte); put("top", top); put("frist", frist)
        put("gewinner", gewinner); put("mailGewinner", mailGewinner); put("mailAuftraggeber", mailAuftraggeber)
        put("quelle", quelle); put("link", link); put("gruende", JSONArray(gruende)); put("cpv", JSONArray(cpv))
        put("beschreibung", beschreibung)
        put("entwurf", entwurf?.let { JSONObject().put("an", it.an).put("betreff", it.betreff).put("text", it.text) } ?: JSONObject.NULL)
        put("eigen", eigen); put("status", status); put("notiz", notiz); put("grund", grund)
        put("wiedervorlage", wiedervorlage); put("gelesen", gelesen); put("auftragswert", auftragswert)
        put("verlauf", JSONArray().apply { verlauf.forEach { put(JSONArray(it)) } })
    }

    companion object {
        fun aus(o: JSONObject): Treffer {
            val e = o.optJSONObject("entwurf")
            val v = o.optJSONArray("verlauf")
            val verlauf = if (v == null) emptyList() else (0 until v.length()).mapNotNull { i ->
                v.optJSONArray(i)?.let { a -> (0 until a.length()).map { a.optString(it, "") } }
            }
            return Treffer(
                id = o.s("id"),
                fachgebiet = o.s("fachgebiet").ifEmpty { "eigen" },
                fachgebietName = o.s("fachgebietName"),
                gefunden = o.s("gefunden"),
                titel = o.s("titel"),
                auftraggeber = o.s("auftraggeber"),
                ort = o.s("ort"),
                art = o.s("art"),
                kategorie = o.s("kategorie"),
                punkte = o.optInt("punkte", 0),
                top = o.b("top"),
                frist = o.s("frist"),
                gewinner = o.s("gewinner"),
                mailGewinner = o.s("mailGewinner"),
                mailAuftraggeber = o.s("mailAuftraggeber"),
                quelle = o.s("quelle"),
                link = o.s("link"),
                gruende = o.liste("gruende"),
                cpv = o.liste("cpv"),
                beschreibung = o.s("beschreibung"),
                entwurf = e?.let { Entwurf(it.s("an"), it.s("betreff"), it.s("text")) },
                eigen = o.b("eigen") || o.s("fachgebiet") == "eigen",
                status = o.s("status").ifEmpty { "Neu" },
                notiz = o.s("notiz"),
                grund = o.s("grund"),
                wiedervorlage = o.s("wiedervorlage"),
                gelesen = o.b("gelesen"),
                auftragswert = o.s("auftragswert"),
                verlauf = verlauf,
            )
        }
    }
}

data class Buero(
    val id: String,
    val name: String,
    val ansprechpartner: String = "",
    val mail: String = "",
    val telefon: String = "",
    val web: String = "",
    val strasse: String = "",
    val ort: String = "",
    val leistung: String = "",
    val bezug: String = "",
    val quelle: String = "",
    val quelleUrl: String = "",
    val status: String = "Neu",
    val angeschrieben: String = "",
    val wiedervorlage: String = "",
    val notiz: String = "",
    val herkunft: String = "[]",
    val verlauf: List<List<String>> = emptyList(),
    val angelegt: String = "",
) {
    val wvDatum: LocalDate? get() = alsDatum(wiedervorlage)
    val ortName: String get() = ort.replace(Regex("""^\d{5}\s*"""), "").trim()
    val plz: String get() = Regex("""\b(\d{5})\b""").find(ort)?.groupValues?.get(1) ?: ""

    /** Fachgebiete aus den Zuschlägen, über die das Büro gefunden wurde */
    val herkunftFach: String
        get() = runCatching {
            val a = JSONArray(herkunft)
            (0 until a.length()).joinToString(" ") { a.optJSONObject(it)?.s("fachgebiet") ?: "" }
        }.getOrDefault("")

    fun json(): JSONObject = JSONObject().apply {
        put("id", id); put("name", name); put("ansprechpartner", ansprechpartner); put("mail", mail)
        put("telefon", telefon); put("web", web); put("strasse", strasse); put("ort", ort); put("leistung", leistung)
        put("bezug", bezug); put("quelle", quelle); put("quelle_url", quelleUrl); put("status", status)
        put("angeschrieben", angeschrieben); put("wiedervorlage", wiedervorlage); put("notiz", notiz)
        put("herkunft", runCatching { JSONArray(herkunft) }.getOrDefault(JSONArray()))
        put("verlauf", JSONArray().apply { verlauf.forEach { put(JSONArray(it)) } })
        put("angelegt", angelegt)
    }

    companion object {
        fun aus(o: JSONObject): Buero {
            val v = o.opt("verlauf")
            val va = when (v) {
                is JSONArray -> v
                is String -> runCatching { JSONArray(v) }.getOrNull()
                else -> null
            }
            val verlauf = if (va == null) emptyList() else (0 until va.length()).mapNotNull { i ->
                va.optJSONArray(i)?.let { a -> (0 until a.length()).map { a.optString(it, "") } }
            }
            val h = o.opt("herkunft")
            return Buero(
                id = o.s("id").ifEmpty { bueroId(o.s("name")) },
                name = o.s("name"),
                ansprechpartner = o.s("ansprechpartner"),
                mail = o.s("mail"),
                telefon = o.s("telefon"),
                web = o.s("web"),
                strasse = o.s("strasse"),
                ort = o.s("ort"),
                leistung = o.s("leistung"),
                bezug = o.s("bezug"),
                quelle = o.s("quelle"),
                quelleUrl = o.s("quelle_url"),
                status = o.s("status").ifEmpty { "Neu" },
                angeschrieben = o.s("angeschrieben"),
                wiedervorlage = o.s("wiedervorlage"),
                notiz = o.s("notiz"),
                herkunft = when (h) {
                    is JSONArray -> h.toString()
                    is String -> h.ifEmpty { "[]" }
                    else -> "[]"
                },
                verlauf = verlauf,
                angelegt = o.s("angelegt"),
            )
        }
    }
}

/** Ort mit Koordinaten aus plz.json des Servers (GeoNames, CC BY 4.0) */
data class Geo(val plz: String, val lat: Double, val lon: Double, val ort: String, val land: String)

class Orte(private val nachPlz: Map<String, Geo>) {
    private val nachName: Map<String, Geo> = nachPlz.values.groupBy { it.ort.lowercase() }
        .mapValues { (_, l) -> l.minBy { it.plz } }

    val leer: Boolean get() = nachPlz.isEmpty()

    fun plz(p: String): Geo? = nachPlz[p]

    /** "45127 Essen" -> Geo; sonst nach Ortsnamen suchen ("Stadt Osnabrück" -> Osnabrück) */
    fun finde(text: String?): Geo? {
        val t = (text ?: "").trim()
        if (t.isEmpty() || leer) return null
        Regex("""\b(\d{5})\b""").find(t)?.let { m -> nachPlz[m.groupValues[1]]?.let { return it } }
        val klein = t.lowercase()
        nachName[klein]?.let { return it }
        // längsten bekannten Ortsnamen im Text suchen (Wortgrenzen)
        val woerter = klein.split(Regex("""[^a-zäöüß\-()]+""")).filter { it.length >= 3 }
        var bester: Geo? = null
        for (i in woerter.indices) {
            for (n in 3 downTo 1) {
                if (i + n > woerter.size) continue
                val kandidat = woerter.subList(i, i + n).joinToString(" ")
                val g = nachName[kandidat]
                if (g != null && (bester == null || kandidat.length > bester.ort.length)) bester = g
            }
        }
        return bester
    }

    companion object {
        fun aus(o: JSONObject): Orte {
            val m = HashMap<String, Geo>()
            val quelle = o.optJSONObject("plz") ?: o
            val it = quelle.keys()
            while (it.hasNext()) {
                val k = it.next()
                val a = quelle.optJSONArray(k) ?: continue
                m[k] = Geo(k, a.optDouble(0), a.optDouble(1), a.optString(2, ""), a.optString(3, ""))
            }
            return Orte(m)
        }
    }
}

fun entfernungKm(a: Geo, b: Geo): Double {
    val r = 6371.0
    val p1 = Math.toRadians(a.lat)
    val p2 = Math.toRadians(b.lat)
    val dp = p2 - p1
    val dl = Math.toRadians(b.lon - a.lon)
    val h = sin(dp / 2).pow(2) + cos(p1) * cos(p2) * sin(dl / 2).pow(2)
    return 2 * r * asin(sqrt(h))
}
