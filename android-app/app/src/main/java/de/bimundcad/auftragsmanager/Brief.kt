package de.bimundcad.auftragsmanager

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import java.time.LocalDate

/** Absenderdaten aus den Einstellungen */
data class Absender(
    val name: String, val firma: String, val strasse: String, val ort: String,
    val telefon: String, val mail: String, val web: String,
)

fun AppModel.absender() = Absender(
    name = e("sig_name").ifEmpty { "[Dein Name]" }, firma = e("sig_firma"), strasse = e("sig_strasse"),
    ort = e("sig_ort"), telefon = e("sig_tel").ifEmpty { "[Telefon]" }, mail = e("sig_mail").ifEmpty { "[E-Mail]" },
    web = e("sig_web"),
)

/** Ein fertiger Brief: Kopf, Betreff, Text, Gruß */
data class Brief(
    val absenderZeile: String, val empfaenger: List<String>, val datumZeile: String,
    val betreff: String, val text: String, val gruss: List<String>, val fuss: String,
) {
    fun alsText(): String = buildString {
        append(empfaenger.joinToString("\n")).append("\n\n")
        append(datumZeile).append("\n\n")
        append(betreff).append("\n\n")
        append(text).append("\n\n")
        append(gruss.joinToString("\n")).append("\n\n")
        append(fuss)
    }
}

fun AppModel.briefFuer(b: Buero, leistung: String): Brief {
    val a = absender()
    val (betreffRoh, textRoh) = vorlage(leistung)
    // Früher gespeicherte Anlass-Sätze („Sie haben den Zuschlag für …“) nicht mehr drucken
    var bezug = b.bezug.trim().let { if (it.startsWith("Sie haben den Zuschlag für")) "" else it }
    if (bezug.isNotEmpty() && !bezug.endsWith(".") && !bezug.endsWith("!")) bezug += "."
    val werte = mapOf(
        "name" to a.name, "firma" to b.name, "strasse" to a.strasse, "ort" to b.ortName,
        "telefon" to a.telefon, "mail" to a.mail, "web" to a.web,
        "bezug" to (if (bezug.isNotEmpty()) "$bezug\n\n" else ""),
    )
    fun fuell(s: String) = Regex("""\{(\w+)\}""").replace(s) { m -> werte[m.groupValues[1]] ?: m.value }
    val ortStadt = a.ort.substringAfter(" ", a.ort)
    val datenschutz = if (b.quelle.isNotEmpty())
        "Ihre Geschäftsadresse habe ich aus öffentlichen Quellen (${b.quelle}). Ich nutze sie nur, um Ihnen dieses Angebot zu schicken."
    else ""
    return Brief(
        absenderZeile = listOf(a.firma.ifEmpty { a.name }, a.strasse, a.ort).filter { it.isNotEmpty() }.joinToString(" · "),
        empfaenger = listOf(b.name, if (b.ansprechpartner.isNotEmpty()) b.ansprechpartner else "Geschäftsleitung", b.strasse, b.ort)
            .filter { it.isNotEmpty() },
        datumZeile = (if (ortStadt.isNotEmpty()) "$ortStadt, " else "") + de(LocalDate.now()),
        betreff = fuell(betreffRoh),
        text = fuell(textRoh),
        gruss = listOf(
            "Mit freundlichen Grüßen", "", "", a.name, a.firma,
            listOf(a.strasse, a.ort).filter { it.isNotEmpty() }.joinToString(" · "),
            listOf(a.telefon, a.mail, a.web).filter { it.isNotEmpty() }.joinToString(" · "),
        ).filterIndexed { i, s -> i < 3 || s.isNotEmpty() },
        fuss = listOf(K.AUSTRAGEN, datenschutz).filter { it.isNotEmpty() }.joinToString("\n"),
    )
}

private fun esc(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\n", "<br>")

/** Briefe als HTML-Seite (A4, je Brief eine Seite) für Drucken / "Als PDF speichern" */
fun briefeHtml(briefe: List<Brief>): String {
    val seiten = briefe.joinToString("\n") { br ->
        """
        <section class="seite">
          <div class="abs">${esc(br.absenderZeile)}</div>
          <div class="an">${br.empfaenger.joinToString("<br>") { esc(it) }}</div>
          <div class="datum">${esc(br.datumZeile)}</div>
          <div class="betreff">${esc(br.betreff)}</div>
          <div class="text">${esc(br.text)}</div>
          <div class="gruss">${br.gruss.joinToString("<br>") { esc(it) }}</div>
          <div class="fuss">${esc(br.fuss)}</div>
        </section>
        """.trimIndent()
    }
    return """
        <!DOCTYPE html><html lang="de"><head><meta charset="utf-8">
        <style>
          @page { size: A4; margin: 23mm 20mm 18mm 25mm; }
          body { font-family: Arial, Helvetica, sans-serif; font-size: 11pt; line-height: 1.4; color: #000; margin: 0; }
          .seite { page-break-after: always; }
          .seite:last-child { page-break-after: auto; }
          .abs { font-size: 8pt; color: #333; margin-top: 18mm; border-bottom: 0.5pt solid #999; display: inline-block; }
          .an { margin-top: 3mm; min-height: 32mm; }
          .datum { text-align: right; margin: 6mm 0 8mm; }
          .betreff { font-weight: bold; margin-bottom: 6mm; }
          .text { margin-bottom: 6mm; }
          .fuss { font-size: 8pt; font-style: italic; color: #333; margin-top: 8mm; }
        </style></head><body>
        $seiten
        </body></html>
    """.trimIndent()
}

// ---------- Aktionen, die andere Apps öffnen ----------

/** Druckdialog öffnen; dort kann man auch "Als PDF speichern" wählen. */
fun drucken(activity: Activity, html: String, name: String) {
    val web = WebView(activity)
    web.webViewClient = object : WebViewClient() {
        override fun onPageFinished(view: WebView, url: String?) {
            val pm = activity.getSystemService(Context.PRINT_SERVICE) as PrintManager
            val attr = PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build()
            pm.print(name, view.createPrintDocumentAdapter(name), attr)
        }
    }
    web.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    // Referenz halten, bis gedruckt ist
    drucker = web
}

private var drucker: WebView? = null

fun teilen(c: Context, betreff: String, text: String) {
    val i = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_SUBJECT, betreff)
        putExtra(Intent.EXTRA_TEXT, text)
    }
    c.startActivity(Intent.createChooser(i, "Teilen mit …"))
}

/** Öffnet das Mailprogramm mit einem fertigen Entwurf. Gesendet wird nie automatisch. */
fun mailEntwurf(c: Context, an: String, betreff: String, text: String) {
    val uri = Uri.parse("mailto:" + Uri.encode(an) + "?subject=" + Uri.encode(betreff) + "&body=" + Uri.encode(text))
    try {
        c.startActivity(Intent(Intent.ACTION_SENDTO, uri))
    } catch (e: ActivityNotFoundException) {
        Toast.makeText(c, "Keine Mail-App gefunden.", Toast.LENGTH_LONG).show()
    }
}

fun oeffnen(c: Context, url: String) {
    if (url.isBlank()) return
    val u = if (url.startsWith("http") || url.startsWith("tel:") || url.startsWith("mailto:")) url else "https://$url"
    try {
        c.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(u)))
    } catch (e: ActivityNotFoundException) {
        Toast.makeText(c, "Keine App zum Öffnen gefunden.", Toast.LENGTH_LONG).show()
    }
}

fun anrufen(c: Context, nummer: String) {
    try {
        c.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + nummer.replace(Regex("[^0-9+]"), ""))))
    } catch (e: ActivityNotFoundException) {
        Toast.makeText(c, "Keine Telefon-App gefunden.", Toast.LENGTH_LONG).show()
    }
}

fun kopieren(c: Context, text: String, hinweis: String = "Kopiert") {
    val cm = c.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    cm.setPrimaryClip(ClipData.newPlainText("Auftragsmanager", text))
    Toast.makeText(c, hinweis, Toast.LENGTH_SHORT).show()
}

/** CSV mit Büros lesen (gleiche Spalten wie im Desktop-Programm, z. B. planungsbueros_nrw.csv) */
fun buerosAusCsv(roh: ByteArray): List<Map<String, String>> {
    var text = try {
        val dec = Charsets.UTF_8.newDecoder()
        dec.decode(java.nio.ByteBuffer.wrap(roh)).toString()
    } catch (e: java.nio.charset.CharacterCodingException) {
        String(roh, charset("windows-1252"))
    }
    text = text.removePrefix("﻿")
    val trenner = if (text.count { it == ';' } >= text.count { it == ',' }) ';' else ','
    val zeilen = csvZeilen(text, trenner)
    if (zeilen.size < 2) return emptyList()
    val kopf = zeilen[0].map { it.trim().lowercase() }
    fun spalte(z: List<String>, vararg namen: String): String {
        // exakte Spaltennamen zuerst, dann Teilwörter
        for (n in namen) kopf.indexOf(n).takeIf { it >= 0 }?.let { return z.getOrElse(it) { "" }.trim() }
        for ((i, k) in kopf.withIndex()) if (namen.any { k.contains(it) }) return z.getOrElse(i) { "" }.trim()
        return ""
    }
    return zeilen.drop(1).mapNotNull { z ->
        val name = spalte(z, "name", "firma", "büro", "buero", "unternehmen")
        if (name.isEmpty()) return@mapNotNull null
        var notiz = spalte(z, "notiz", "bemerkung")
        if (spalte(z, "adresse_geprueft", "geprüft").equals("nein", true)) notiz = "Adresse vor dem Brief im Impressum prüfen. $notiz"
        mapOf(
            "name" to name,
            "ort" to listOf(spalte(z, "plz", "postleitzahl"), spalte(z, "ort", "stadt")).filter { it.isNotEmpty() }.joinToString(" "),
            "strasse" to spalte(z, "strasse", "straße", "adresse"),
            "mail" to spalte(z, "mail", "e-mail"),
            "telefon" to spalte(z, "telefon", "tel"),
            "web" to spalte(z, "website", "web", "internet"),
            "ansprechpartner" to spalte(z, "ansprechpartner", "ansprech", "kontakt"),
            "leistung" to spalte(z, "leistung"),
            "quelle" to spalte(z, "quelle"),
            "quelle_url" to spalte(z, "quelle_url"),
            "notiz" to notiz.trim(),
        ).filterValues { it.isNotEmpty() }
    }
}

/** einfacher CSV-Leser mit Anführungszeichen */
fun csvZeilen(text: String, trenner: Char): List<List<String>> {
    val zeilen = mutableListOf<List<String>>()
    var feld = StringBuilder()
    var zeile = mutableListOf<String>()
    var inZitat = false
    var i = 0
    while (i < text.length) {
        val c = text[i]
        if (inZitat) {
            if (c == '"') {
                if (i + 1 < text.length && text[i + 1] == '"') { feld.append('"'); i++ } else inZitat = false
            } else feld.append(c)
        } else when (c) {
            '"' -> inZitat = true
            trenner -> { zeile.add(feld.toString()); feld = StringBuilder() }
            '\r' -> {}
            '\n' -> {
                zeile.add(feld.toString()); feld = StringBuilder()
                if (zeile.any { it.isNotBlank() }) zeilen.add(zeile)
                zeile = mutableListOf()
            }
            else -> feld.append(c)
        }
        i++
    }
    zeile.add(feld.toString())
    if (zeile.any { it.isNotBlank() }) zeilen.add(zeile)
    return zeilen
}
