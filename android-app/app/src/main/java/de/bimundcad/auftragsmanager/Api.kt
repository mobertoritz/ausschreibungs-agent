package de.bimundcad.auftragsmanager

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

class ApiFehler(val code: Int, meldung: String) : IOException(meldung)

/**
 * Verbindung zum gemeinsamen Server (Cloudflare Worker der Web-App, siehe web-app/API.md).
 * Alle Aufrufe laufen im Hintergrund (Dispatchers.IO).
 */
object Api {
    private const val ZEIT_MS = 20_000

    fun pfad(id: String): String = URLEncoder.encode(id, "UTF-8").replace("+", "%20")

    suspend fun anfrage(
        url: String,
        methode: String = "GET",
        body: String? = null,
        token: String = "",
        kopf: Map<String, String> = emptyMap(),
    ): String = withContext(Dispatchers.IO) {
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            c.requestMethod = methode
            c.connectTimeout = ZEIT_MS
            c.readTimeout = ZEIT_MS
            c.setRequestProperty("Accept", "application/json")
            c.setRequestProperty("User-Agent", "Auftragsmanager-Android")
            if (token.isNotEmpty()) c.setRequestProperty("Authorization", "Bearer $token")
            kopf.forEach { (k, v) -> c.setRequestProperty(k, v) }
            if (body != null) {
                c.doOutput = true
                c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                c.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }
            val code = c.responseCode
            val strom = if (code in 200..299) c.inputStream else c.errorStream
            val text = strom?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            if (code !in 200..299) {
                val meldung = runCatching { JSONObject(text).s("fehler") }.getOrDefault("").ifEmpty {
                    when (code) {
                        401 -> "Nicht angemeldet (Passwort falsch oder Anmeldung abgelaufen)."
                        404 -> "Adresse nicht gefunden. Stimmt die Server-Adresse?"
                        429 -> "Zu viele Versuche. Bitte 15 Minuten warten."
                        else -> "Fehler $code vom Server."
                    }
                }
                throw ApiFehler(code, meldung)
            }
            text
        } finally {
            c.disconnect()
        }
    }

    fun basis(url: String): String = url.trim().trimEnd('/').let {
        if (it.startsWith("http://") || it.startsWith("https://")) it else "https://$it"
    }

    suspend fun anmelden(server: String, passwort: String): String {
        val antwort = anfrage(
            "${basis(server)}/api/login", "POST",
            JSONObject().put("benutzer", "mo").put("passwort", passwort).toString()
        )
        return JSONObject(antwort).s("token").ifEmpty { throw ApiFehler(0, "Server hat keinen Schlüssel geschickt.") }
    }

    suspend fun alles(server: String, token: String): JSONObject =
        JSONObject(anfrage("${basis(server)}/api/alles", token = token))

    suspend fun senden(server: String, token: String, op: Op): JSONObject {
        val text = anfrage("${basis(server)}${op.pfad}", op.methode, op.body.ifEmpty { null }, token)
        return runCatching { JSONObject(text) }.getOrDefault(JSONObject())
    }

    suspend fun plz(server: String): JSONObject = JSONObject(anfrage("${basis(server)}/plz.json"))

    /** Ohne Server: Treffer direkt aus dem GitHub-Repository lesen (wie das Desktop-Programm). */
    suspend fun githubTreffer(githubToken: String): JSONObject {
        val kopf = if (githubToken.isNotBlank()) mapOf("Authorization" to "token ${githubToken.trim()}") else emptyMap()
        return JSONObject(anfrage(K.TREFFER_URL, kopf = kopf))
    }

    suspend fun neuesteVersion(): String = anfrage(K.VERSION_URL).trim()
}

/** Eine noch nicht zum Server geschickte Änderung (Warteschlange, damit die App auch ohne Netz geht). */
data class Op(val methode: String, val pfad: String, val body: String = "", val lokaleId: String = "") {
    fun json(): JSONObject = JSONObject().put("methode", methode).put("pfad", pfad).put("body", body).put("lokaleId", lokaleId)

    companion object {
        fun aus(o: JSONObject) = Op(o.s("methode"), o.s("pfad"), o.s("body"), o.s("lokaleId"))
    }
}
