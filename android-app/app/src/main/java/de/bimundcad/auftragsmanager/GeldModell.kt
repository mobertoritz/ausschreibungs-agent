package de.bimundcad.auftragsmanager

import org.json.JSONObject
import java.time.LocalDate

/**
 * Buchhaltung: gleiche Daten und Regeln wie der Reiter "Geld" der Web-App (web-app/public/geld.js).
 * Übersicht für Mo, keine Steuerberatung.
 */
object Geld {
    data class Bereich(val name: String, val kurz: String, val form: String, val anlage: String, val farbe: Long)

    val BEREICHE = linkedMapOf(
        "planung" to Bereich("Planung & Zeichnen", "Planung", "freiberuflich", "Anlage S", 0xFF257DE0),
        "training" to Bereich("Boulder-Training", "Training", "Kleingewerbe", "Anlage G", 0xFFF47230),
    )
    val AUSGABE_KAT = listOf(
        "Software & Lizenzen", "Hardware & Büromaterial", "Fahrtkosten", "Fortbildung & Fachliteratur",
        "Telefon & Internet", "Versicherungen & Beiträge", "Werbung & Website", "Kleidung & Ausrüstung",
        "Homeoffice-Pauschale", "Sonstiges"
    )
    val STATUS = listOf("offen", "bezahlt", "storniert")
    val MONATE = listOf("Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez")
    const val KU_GRENZE_VORJAHR = 25000.0   // § 19 UStG seit 2025, alle Tätigkeiten zusammen, netto
    const val KU_GRENZE_LAUFEND = 100000.0
    const val ZAHLUNGSZIEL_TAGE = 30L
}

data class Buchung(
    val id: String,
    val art: String = "einnahme",          // einnahme | ausgabe
    val bereich: String = "planung",       // planung | training
    val datum: String = "",                // Rechnungs-/Belegdatum YYYY-MM-DD
    val bezahltAm: String = "",
    val nummer: String = "",
    val partner: String = "",
    val beschreibung: String = "",
    val kategorie: String = "",
    val betrag: Double = 0.0,
    val ust: Double = 0.0,
    val status: String = "offen",          // offen | bezahlt | storniert
    val notiz: String = "",
    val beleg: String = "",
    val angelegt: String = "",
    val geaendert: String = "",
) {
    val einnahme: Boolean get() = art == "einnahme"
    val zaehlt: Boolean get() = status != "storniert"
    val datumD: LocalDate? get() = alsDatum(datum)

    /** Welches Datum zählt: Rechnungsdatum oder (EÜR, Zuflussprinzip) Zahlungseingang */
    fun stichtag(nachZahlung: Boolean): String =
        if (!nachZahlung) datum else if (status == "bezahlt") bezahltAm.ifEmpty { datum } else ""

    fun imJahr(jahr: Int, nachZahlung: Boolean) = zaehlt && stichtag(nachZahlung).startsWith(jahr.toString())

    val ueberfaellig: Boolean
        get() = einnahme && status == "offen" &&
            (datumD?.plusDays(Geld.ZAHLUNGSZIEL_TAGE)?.isBefore(LocalDate.now()) ?: false)

    /** Felder für den Server (ohne id, angelegt, geaendert) */
    fun felder(): JSONObject = JSONObject().apply {
        put("art", art); put("bereich", bereich); put("datum", datum); put("bezahlt_am", bezahltAm)
        put("nummer", nummer); put("partner", partner); put("beschreibung", beschreibung); put("kategorie", kategorie)
        put("betrag", betrag); put("ust", ust); put("status", status); put("notiz", notiz); put("beleg", beleg)
    }

    fun json(): JSONObject = felder().put("id", id).put("angelegt", angelegt).put("geaendert", geaendert)

    companion object {
        fun aus(o: JSONObject) = Buchung(
            id = o.s("id"), art = o.s("art").ifEmpty { "einnahme" }, bereich = o.s("bereich").ifEmpty { "planung" },
            datum = o.s("datum"), bezahltAm = o.s("bezahlt_am"), nummer = o.s("nummer"), partner = o.s("partner"),
            beschreibung = o.s("beschreibung"), kategorie = o.s("kategorie"),
            betrag = zahl(o.opt("betrag")), ust = zahl(o.opt("ust")),
            status = o.s("status").ifEmpty { "offen" }, notiz = o.s("notiz"), beleg = o.s("beleg"),
            angelegt = o.s("angelegt"), geaendert = o.s("geaendert"),
        )

        private fun zahl(v: Any?): Double = when (v) {
            is Number -> v.toDouble()
            is String -> alsEuro(v) ?: 0.0
            else -> 0.0
        }
    }
}

fun summe(l: List<Buchung>) = l.sumOf { it.betrag }
fun netto(l: List<Buchung>) = l.sumOf { it.betrag - it.ust }

/** Betrag mit Cent, deutsch: 1.234,50 € */
fun eur(b: Double): String = String.format(java.util.Locale.GERMANY, "%,.2f €", b)

/** Nächste Rechnungsnummer im Bereich: "2026-014" -> "2026-015", "#12" -> "#13" */
fun naechsteNummer(buchungen: List<Buchung>, bereich: String): String {
    val nr = buchungen.filter { it.einnahme && it.bereich == bereich && it.nummer.isNotEmpty() && !it.nummer.startsWith("FAHRT") }
        .map { it.nummer }.sorted().lastOrNull() ?: return ""
    val m = Regex("""^(.*?)(\d+)$""").find(nr) ?: return ""
    val zahl = m.groupValues[2]
    return m.groupValues[1] + (zahl.toLong() + 1).toString().padStart(zahl.length, '0')
}

/** Text zur Kleinunternehmer-Grenze: (Stufe 0 grün / 1 gelb / 2 rot, Text) */
fun kuHinweis(umsatz: Double, jahr: Int): Pair<Int, String> = when {
    umsatz > Geld.KU_GRENZE_LAUFEND -> 2 to "Über 100.000 €: Ab dem Umsatz, der die Grenze überschreitet, gilt die Kleinunternehmerregelung nicht mehr."
    umsatz > Geld.KU_GRENZE_VORJAHR -> 2 to "Über 25.000 €: Für ${jahr + 1} wärst du kein Kleinunternehmer mehr (Umsatzsteuer ausweisen). Bitte mit Steuerberatung klären."
    umsatz > 0.8 * Geld.KU_GRENZE_VORJAHR -> 1 to "Achtung, nah an 25.000 €. Noch ${eur(Geld.KU_GRENZE_VORJAHR - umsatz)} Luft für ${jahr + 1}."
    else -> 0 to "Noch ${eur(Geld.KU_GRENZE_VORJAHR - umsatz)} bis 25.000 €."
}

private fun h(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

/** EÜR-Vorbereitung je Bereich als HTML zum Drucken (nach Zahlungseingang) */
fun euerHtml(alle: List<Buchung>, jahr: Int): String {
    val bloecke = Geld.BEREICHE.entries.joinToString("") { (k, v) ->
        val l = alle.filter { it.bereich == k && it.imJahr(jahr, nachZahlung = true) }
        val ein = l.filter { it.einnahme }
        val aus = l.filter { !it.einnahme }
        val kat = aus.groupBy { it.kategorie.ifEmpty { "Sonstiges" } }.mapValues { summe(it.value) }.toList().sortedByDescending { it.second }
        """
        <h3>${h(v.name)} <small>(${v.form}, ${v.anlage})</small></h3>
        <table>
          <tr><td>Betriebseinnahmen (${ein.size} Zahlungseingänge)</td><td class="z">${eur(summe(ein))}</td></tr>
          ${kat.joinToString("") { (n, s) -> "<tr><td>&nbsp;&nbsp;– ${h(n)}</td><td class=\"z\">${eur(s)}</td></tr>" }}
          <tr><td>Betriebsausgaben gesamt</td><td class="z">${eur(summe(aus))}</td></tr>
          <tr class="f"><td>Überschuss (Gewinn)</td><td class="z">${eur(summe(ein) - summe(aus))}</td></tr>
        </table>
        """
    }
    val offen = alle.filter { it.einnahme && it.status == "offen" && it.datum.startsWith(jahr.toString()) }
    return """
        <!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><style>
          @page { size: A4; margin: 20mm; }
          body { font-family: Arial, sans-serif; font-size: 11pt; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 8mm; }
          td { padding: 3px 0; border-bottom: 0.5pt solid #ccc; }
          .z { text-align: right; white-space: nowrap; }
          .f td { font-weight: bold; border-top: 1pt solid #000; }
          small { color: #555; font-weight: normal; }
          p { color: #333; }
        </style></head><body>
        <h2>Einnahmen-Überschuss-Rechnung $jahr (Vorbereitung)</h2>
        <p>Gezählt wird nach Zahlungseingang (Zuflussprinzip). Beide Tätigkeiten sind getrennte Betriebe und bekommen je eine eigene
        Anlage EÜR. Das ist eine Vorbereitung für dich oder deine Steuerberatung, keine geprüfte Steuererklärung.</p>
        $bloecke
        ${if (offen.isNotEmpty()) "<p>${offen.size} Rechnungen aus $jahr sind noch offen (${eur(summe(offen))}). Sie zählen erst im Jahr der Zahlung.</p>" else ""}
        </body></html>
    """.trimIndent()
}
