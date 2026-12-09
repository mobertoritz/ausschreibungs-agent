package de.bimundcad.auftragsmanager

import org.json.JSONObject
import java.time.DayOfWeek
import java.time.LocalDate

/** To-do wie bei Todoist. Gleiche Felder wie /api/aufgaben der Web-App. */
data class Aufgabe(
    val id: String,
    val titel: String = "",
    val notiz: String = "",
    val projekt: String = "",
    val faellig: String = "",          // JJJJ-MM-TT oder ""
    val prioritaet: Int = 4,           // 1 hoch … 4 normal
    val wiederholung: String = "",     // "", taeglich, werktags, woechentlich, monatlich, jaehrlich
    val erledigt: Boolean = false,
    val erledigtAm: String = "",
    val bezug: String = "",            // z. B. ID eines Auftrags
    val reihenfolge: Double = 0.0,
    val angelegt: String = "",
    val geaendert: String = "",
) {
    val faelligD: LocalDate? get() = alsDatum(faellig)
    val ueberfaellig: Boolean get() = !erledigt && (faelligD?.isBefore(LocalDate.now()) ?: false)
    val heute: Boolean get() = !erledigt && (faelligD?.let { !it.isAfter(LocalDate.now()) } ?: false)

    fun felder(): JSONObject = JSONObject().apply {
        put("titel", titel); put("notiz", notiz); put("projekt", projekt); put("faellig", faellig)
        put("prioritaet", prioritaet); put("wiederholung", wiederholung); put("erledigt", if (erledigt) 1 else 0)
        put("erledigt_am", erledigtAm); put("bezug", bezug); put("reihenfolge", reihenfolge)
    }

    fun json(): JSONObject = felder().put("id", id).put("angelegt", angelegt).put("geaendert", geaendert)

    companion object {
        val WIEDERHOLUNG = linkedMapOf(
            "" to "Keine", "taeglich" to "Täglich", "werktags" to "Werktags", "woechentlich" to "Wöchentlich",
            "monatlich" to "Monatlich", "jaehrlich" to "Jährlich",
        )

        fun aus(o: JSONObject) = Aufgabe(
            id = o.s("id"), titel = o.s("titel"), notiz = o.s("notiz"), projekt = o.s("projekt"), faellig = o.s("faellig"),
            prioritaet = o.optInt("prioritaet", 4).coerceIn(1, 4), wiederholung = o.s("wiederholung"),
            erledigt = o.b("erledigt"), erledigtAm = o.s("erledigt_am"), bezug = o.s("bezug"),
            reihenfolge = o.optDouble("reihenfolge", 0.0).let { if (it.isNaN()) 0.0 else it },
            angelegt = o.s("angelegt"), geaendert = o.s("geaendert"),
        )
    }
}

fun naechsterTermin(von: LocalDate, wiederholung: String): LocalDate {
    // nie in der Vergangenheit landen: überfällige Wiederholungen springen auf den nächsten Termin ab heute
    var d = von
    val heute = LocalDate.now()
    do {
        d = when (wiederholung) {
            "taeglich" -> d.plusDays(1)
            "werktags" -> {
                var x = d.plusDays(1)
                while (x.dayOfWeek == DayOfWeek.SATURDAY || x.dayOfWeek == DayOfWeek.SUNDAY) x = x.plusDays(1)
                x
            }
            "woechentlich" -> d.plusWeeks(1)
            "monatlich" -> d.plusMonths(1)
            "jaehrlich" -> d.plusYears(1)
            else -> return d
        }
    } while (d.isBefore(heute))
    return d
}

/**
 * Schnelleingabe wie bei Todoist:
 * "Angebot Müller schicken morgen !1 #Akquise" -> Titel, fällig morgen, Priorität 1, Projekt Akquise.
 * Erkennt: heute, morgen, übermorgen, Wochentage (mo/montag …), "in 3 tagen", "nächste woche", 24.12. / 24.12.2026,
 * !1–!4, #Projekt, und jeden tag / werktags / jede woche / jeden monat / jedes jahr.
 */
fun schnellEingabe(text: String, heute: LocalDate = LocalDate.now()): Aufgabe {
    var t = " " + text.trim() + " "
    var faellig: LocalDate? = null
    var prio = 4
    var projekt = ""
    var wdh = ""

    fun weg(r: Regex, f: (MatchResult) -> Unit) {
        val m = r.find(t) ?: return
        f(m)
        t = t.removeRange(m.range).let { " " + it.trim() + " " }
    }
    val o = RegexOption.IGNORE_CASE
    weg(Regex("""\s!([1-4])(?=\s)""")) { prio = it.groupValues[1].toInt() }
    weg(Regex("""\s#(\S+)""")) { projekt = it.groupValues[1].replace('_', ' ') }
    weg(Regex("""\s(jeden tag|täglich|taeglich)(?=\s)""", o)) { wdh = "taeglich" }
    weg(Regex("""\s(werktags|jeden werktag)(?=\s)""", o)) { wdh = "werktags" }
    weg(Regex("""\s(jede woche|wöchentlich|woechentlich)(?=\s)""", o)) { wdh = "woechentlich" }
    weg(Regex("""\s(jeden monat|monatlich)(?=\s)""", o)) { wdh = "monatlich" }
    weg(Regex("""\s(jedes jahr|jährlich|jaehrlich)(?=\s)""", o)) { wdh = "jaehrlich" }
    weg(Regex("""\s(übermorgen|uebermorgen)(?=\s)""", o)) { faellig = heute.plusDays(2) }
    weg(Regex("""\smorgen(?=\s)""", o)) { faellig = heute.plusDays(1) }
    weg(Regex("""\sheute(?=\s)""", o)) { faellig = heute }
    weg(Regex("""\sin (\d+) tag(en)?(?=\s)""", o)) { faellig = heute.plusDays(it.groupValues[1].toLong()) }
    weg(Regex("""\s(nächste|naechste) woche(?=\s)""", o)) { faellig = heute.with(java.time.temporal.TemporalAdjusters.next(DayOfWeek.MONDAY)) }
    weg(Regex("""\s(\d{1,2})\.(\d{1,2})\.(\d{4})?(?=\s)""")) { m ->
        val j = m.groupValues[3].toIntOrNull()
        runCatching {
            var d = LocalDate.of(j ?: heute.year, m.groupValues[2].toInt(), m.groupValues[1].toInt())
            if (j == null && d.isBefore(heute)) d = d.plusYears(1)
            faellig = d
        }
    }
    val tage = listOf(
        listOf("montag", "mo") to DayOfWeek.MONDAY, listOf("dienstag", "di") to DayOfWeek.TUESDAY,
        listOf("mittwoch", "mi") to DayOfWeek.WEDNESDAY, listOf("donnerstag", "do") to DayOfWeek.THURSDAY,
        listOf("freitag", "fr") to DayOfWeek.FRIDAY, listOf("samstag", "sa") to DayOfWeek.SATURDAY,
        listOf("sonntag", "so") to DayOfWeek.SUNDAY,
    )
    if (faellig == null) for ((namen, tag) in tage) {
        // Kurzformen nur mit "am" davor ("am do"), damit "so" oder "do" im Satz nicht falsch erkannt werden
        val r = Regex("""\s(am |bis |nächsten |naechsten )?(${namen[0]})(?=\s)|\s(am|bis) (${namen[1]})(?=\s)""", o)
        if (r.containsMatchIn(t)) {
            weg(r) { faellig = heute.with(java.time.temporal.TemporalAdjusters.next(tag)) }
            break
        }
    }
    if (faellig == null && wdh.isNotEmpty()) faellig = heute
    return Aufgabe(id = "", titel = t.trim().replace(Regex("""\s+"""), " "), faellig = faellig?.toString() ?: "",
        prioritaet = prio, projekt = projekt, wiederholung = wdh)
}

fun datumKurz(d: LocalDate?): String {
    if (d == null) return ""
    val h = LocalDate.now()
    val wt = listOf("Mo", "Di", "Mi", "Do", "Fr", "Sa", "So")[d.dayOfWeek.value - 1]
    return when (d) {
        h -> "Heute"
        h.plusDays(1) -> "Morgen"
        h.minusDays(1) -> "Gestern"
        else -> if (d.isAfter(h) && d.isBefore(h.plusDays(7))) listOf("Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag")[d.dayOfWeek.value - 1]
        else "$wt ${de(d).dropLast(if (d.year == h.year) 4 else 0)}"
    }
}
