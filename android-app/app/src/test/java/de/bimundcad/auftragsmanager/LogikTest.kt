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

    @Test fun buchungVomServer() {
        val b = Buchung.aus(JSONObject("""{"id":"b|1","art":"einnahme","bereich":"training","datum":"2026-03-05","bezahlt_am":"2026-04-02","nummer":"#12","partner":"Halle","betrag":450,"ust":0,"status":"bezahlt"}"""))
        assertEquals(450.0, b.betrag, 0.001)
        assertTrue(b.imJahr(2026, false))
        assertEquals("2026-04-02", b.stichtag(true))
        assertEquals(b, Buchung.aus(b.json()))
        val offen = b.copy(status = "offen", bezahltAm = "")
        assertFalse(offen.imJahr(2026, true))
        assertFalse(b.copy(status = "storniert").imJahr(2026, false))
    }

    @Test fun rechnungsnummer() {
        val l = listOf(Buchung("a", nummer = "2026-009"), Buchung("b", nummer = "2026-010"), Buchung("c", bereich = "training", nummer = "#12"))
        assertEquals("2026-011", naechsteNummer(l, "planung"))
        assertEquals("#13", naechsteNummer(l, "training"))
    }

    @Test fun kleinunternehmer() {
        assertEquals(0, kuHinweis(10000.0, 2026).first)
        assertEquals(1, kuHinweis(21000.0, 2026).first)
        assertEquals(2, kuHinweis(26000.0, 2026).first)
    }

    @Test fun euerTrenntBereiche() {
        val l = listOf(
            Buchung("1", bereich = "planung", datum = "2026-02-01", bezahltAm = "2026-02-10", status = "bezahlt", betrag = 1000.0),
            Buchung("2", bereich = "training", datum = "2026-02-01", bezahltAm = "2026-02-10", status = "bezahlt", betrag = 300.0),
            Buchung("3", art = "ausgabe", bereich = "planung", datum = "2026-03-01", status = "bezahlt", betrag = 100.0, kategorie = "Software & Lizenzen"),
        )
        val html = euerHtml(l, 2026)
        assertTrue(html.contains("Software &amp; Lizenzen"))
        assertTrue(html.contains(eur(900.0)))
        assertTrue(html.contains(eur(300.0)))
    }

    @Test fun schnellEingabeWieTodoist() {
        val h = LocalDate.of(2026, 12, 9) // Mittwoch
        val a = schnellEingabe("Angebot Müller schicken morgen !1 #Akquise", h)
        assertEquals("Angebot Müller schicken", a.titel)
        assertEquals("2026-12-10", a.faellig)
        assertEquals(1, a.prioritaet)
        assertEquals("Akquise", a.projekt)
        assertEquals("2026-12-11", schnellEingabe("Rechnung schreiben freitag", h).faellig)
        assertEquals("2026-12-24", schnellEingabe("Geschenke 24.12.", h).faellig)
        assertEquals("2027-01-05", schnellEingabe("Steuer 5.1.", h).faellig)
        val w = schnellEingabe("Belege sortieren jeden monat", h)
        assertEquals("monatlich", w.wiederholung); assertEquals("2026-12-09", w.faellig)
        // "so" und "do" mitten im Satz sind keine Wochentage
        val s = schnellEingabe("Pläne so ablegen", h)
        assertEquals("Pläne so ablegen", s.titel); assertEquals("", s.faellig)
        assertEquals("2026-12-10", schnellEingabe("Anruf am do", h).faellig)
    }

    @Test fun wiederholung() {
        val heute = LocalDate.now()
        assertEquals(heute.plusWeeks(1), naechsterTermin(heute, "woechentlich"))
        assertTrue(!naechsterTermin(heute.minusDays(10), "taeglich").isBefore(heute))
        val n = naechsterTermin(heute, "werktags")
        assertTrue(n.dayOfWeek.value <= 5)
    }

    @Test fun aufgabeVomServer() {
        val a = Aufgabe.aus(JSONObject("""{"id":"a|1","titel":"X","prioritaet":1,"erledigt":0,"faellig":"2020-01-01","reihenfolge":17}"""))
        assertEquals(1, a.prioritaet)
        assertTrue(a.ueberfaellig)
        assertEquals(a, Aufgabe.aus(a.json()))
    }
}
