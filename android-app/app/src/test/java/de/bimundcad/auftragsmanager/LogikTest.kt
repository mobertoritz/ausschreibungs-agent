package de.bimundcad.auftragsmanager

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.LocalDate

class LogikTest {
    @Test fun euro() {
        assertEquals(12500.0, alsEuro("12.500")!!, 0.01)
        assertEquals(12500.5, alsEuro("12500,50 €")!!, 0.01)
        assertEquals(12000.0, alsEuro("12 T€")!!, 0.01)
        assertNull(alsEuro(""))
        assertNull(alsEuro("viel"))
    }

    @Test fun datum() {
        assertEquals(LocalDate.of(2026, 12, 24), alsDatum("2026-12-24"))
        assertEquals(LocalDate.of(2026, 12, 24), alsDatum("24.12.2026"))
        assertNull(alsDatum(""))
        assertNull(alsDatum("bald"))
    }

    @Test fun bueroIdWieDesktop() {
        assertEquals("ing büro redeker", bueroId("Ing.-Büro Redeker GmbH"))
        assertEquals("bockermann fritze ingenieurconsult", bueroId("Bockermann Fritze IngenieurConsult GmbH"))
    }

    @Test fun version() {
        assertTrue(versionNeuer("0.2", "0.1 (5)"))
        assertFalse(versionNeuer("0.1", "0.1 (5)"))
        assertFalse(versionNeuer("0.9", "1.0 (1)"))
    }

    @Test fun csvMitAnfuehrungszeichen() {
        val z = csvZeilen("a;b\n\"x;y\";\"sagt \"\"hallo\"\"\"\n", ';')
        assertEquals(listOf("x;y", "sagt \"hallo\""), z[1])
    }

    @Test fun bueroCsvImport() {
        val csv = "﻿name;leistung;fachgebiet;bim;strasse;plz;ort;bundesland;website;telefon;quelle;quelle_url;adresse_geprueft;notiz\n" +
            "Ing.-Büro Redeker GmbH;Entwässerung;Entwässerungskonzepte;unbekannt;Doktorweg 2-4;32756;Detmold;NRW;https://www.redeker-gmbh.de;05231 7007-0;Gemeinde X;https://x.de/a.pdf;nein;\n"
        val l = buerosAusCsv(csv.toByteArray())
        assertEquals(1, l.size)
        val b = l[0]
        assertEquals("Ing.-Büro Redeker GmbH", b["name"])
        assertEquals("32756 Detmold", b["ort"])
        assertEquals("Doktorweg 2-4", b["strasse"])
        assertEquals("https://www.redeker-gmbh.de", b["web"])
        assertEquals("Gemeinde X", b["quelle"])
        assertEquals("https://x.de/a.pdf", b["quelle_url"])
        assertEquals("Entwässerung", b["leistung"])
        assertTrue(b["notiz"]!!.startsWith("Adresse vor dem Brief"))
    }

    @Test fun trefferAusAgentDatei() {
        // echte Datei des Agenten lesen (liegt im Repository unter daten/treffer.json)
        val f = listOf("../../daten/treffer.json", "../daten/treffer.json").map { File(it) }.firstOrNull { it.exists() } ?: return
        val o = JSONObject(f.readText())
        val a = o.getJSONArray("treffer")
        assertTrue(a.length() > 0)
        for (i in 0 until a.length()) {
            val t = Treffer.aus(a.getJSONObject(i))
            assertTrue(t.id.isNotEmpty())
            assertEquals("Neu", t.status)
            // Hin und zurück ohne Verlust
            assertEquals(t, Treffer.aus(t.json()))
        }
    }

    @Test fun bearbeitungVomServer() {
        val t = Treffer.aus(JSONObject("""{"id":"x","titel":"T","status":"Angefragt","gelesen":1,"verlauf":[["01.12.2026 10:00","Status: Neu → Angefragt"]],"entwurf":null}"""))
        assertEquals("Angefragt", t.status)
        assertTrue(t.gelesen)
        assertNull(t.entwurf)
        assertEquals(1, t.verlauf.size)
    }

    @Test fun bueroMitVerlaufAlsText() {
        val b = Buero.aus(JSONObject("""{"id":"abc","name":"ABC GmbH","ort":"45127 Essen","verlauf":"[[\"a\",\"b\"]]","herkunft":[{"fachgebiet":"heizlast"}]}"""))
        assertEquals("45127", b.plz)
        assertEquals("Essen", b.ortName)
        assertEquals(1, b.verlauf.size)
        assertTrue(b.herkunftFach.contains("heizlast"))
    }

    @Test fun orteFinden() {
        val o = Orte(mapOf(
            "45127" to Geo("45127", 51.45, 7.01, "Essen", "NRW"),
            "49074" to Geo("49074", 52.27, 8.04, "Osnabrück", "NI"),
        ))
        assertEquals("45127", o.finde("45127 Essen")?.plz)
        assertEquals("49074", o.finde("Stadt Osnabrück, Fachbereich Bau")?.plz)
        assertNull(o.finde("Irgendwo"))
        val km = entfernungKm(o.plz("45127")!!, o.plz("49074")!!)
        assertTrue(km in 90.0..140.0)
    }

    @Test fun nachfassenMitServerZeitformat() {
        val vor20 = LocalDate.now().minusDays(20)
        val text = "%02d.%02d.%d, 10:00".format(vor20.dayOfMonth, vor20.monthValue, vor20.year)
        val t = Treffer(id = "x", status = "Angefragt", verlauf = listOf(listOf(text, "Status: Neu → Angefragt")))
        assertEquals(20L, t.tageSeitStatus())
    }
}
