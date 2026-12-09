package de.bimundcad.auftragsmanager

import android.app.DatePickerDialog
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.LocalDate

/** Knopf mit Klappliste (statt der experimentellen Material-Variante) */
@Composable
fun Auswahl(
    wert: String,
    optionen: List<String>,
    modifier: Modifier = Modifier,
    beschriftung: String = "",
    anzeige: (String) -> String = { it },
    onWahl: (String) -> Unit,
) {
    var offen by remember { mutableStateOf(false) }
    Box(modifier) {
        OutlinedButton(onClick = { offen = true }, contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 10.dp, vertical = 4.dp)) {
            Text(
                (if (beschriftung.isNotEmpty()) "$beschriftung: " else "") + anzeige(wert),
                maxLines = 1, overflow = TextOverflow.Ellipsis, fontSize = 13.sp,
            )
            Icon(Icons.Filled.ArrowDropDown, contentDescription = null)
        }
        DropdownMenu(expanded = offen, onDismissRequest = { offen = false }) {
            optionen.forEach { o ->
                DropdownMenuItem(
                    text = { Text(anzeige(o), fontWeight = if (o == wert) FontWeight.Bold else FontWeight.Normal) },
                    onClick = { offen = false; onWahl(o) },
                )
            }
        }
    }
}

@Composable
fun Etikett(text: String, farbe: Color = Akzent) {
    Text(
        text, color = farbe, fontSize = 11.sp, maxLines = 1,
        modifier = Modifier
            .background(farbe.copy(alpha = 0.10f), RoundedCornerShape(4.dp))
            .padding(horizontal = 6.dp, vertical = 1.dp)
    )
}

@Composable
fun Abschnitt(titel: String, anzahl: Int? = null) {
    Text(
        if (anzahl != null) "$titel ($anzahl)" else titel,
        style = MaterialTheme.typography.titleSmall, color = Akzent, fontWeight = FontWeight.Bold,
        modifier = Modifier.padding(top = 14.dp, bottom = 4.dp, start = 12.dp, end = 12.dp)
    )
}

fun statusFarbe(s: String): Color = when (s) {
    "Gewonnen", "In Arbeit" -> Gruen
    "Abgeschlossen", "Verloren", "Passt nicht" -> Grau
    "Neu" -> Akzent
    else -> Color(0xFFB7791F)
}

fun bueroFarbe(s: String): Color = when (s) {
    "Kunde", "Antwort erhalten" -> Gruen
    K.SPERRE -> Grau
    "Neu" -> Akzent
    else -> Color(0xFFB7791F)
}

/** Eine Zeile in Listen: Titel, Auftraggeber, Etiketten */
@Composable
fun TrefferKarte(m: AppModel, t: Treffer, zusatz: String = "", onClick: () -> Unit) {
    val km = m.km(t)
    Card(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 4.dp),
        colors = CardDefaults.cardColors(containerColor = if (t.erledigt) Color(0xFFF7F7F7) else Color.White),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) {
        Column(Modifier.padding(10.dp)) {
            Text(
                t.titel, maxLines = 2, overflow = TextOverflow.Ellipsis,
                fontWeight = if (!t.gelesen) FontWeight.Bold else FontWeight.Normal,
                color = if (t.erledigt) Grau else Color.Unspecified,
            )
            val unter = listOf(t.auftraggeber, t.ort).filter { it.isNotBlank() }.distinct().joinToString(" · ")
            if (unter.isNotEmpty()) Text(unter, fontSize = 13.sp, color = Color(0xFF555555), maxLines = 1, overflow = TextOverflow.Ellipsis)
            Row(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                Etikett(t.status, statusFarbe(t.status))
                Etikett(t.fachName, Color(0xFF4A5568))
                if (t.art.isNotEmpty() && t.art != "Ausschreibung") Etikett(t.art, Color(0xFF6B46C1))
                if (t.top) Etikett("Top", Rot)
                if (km != null) Text("$km km", fontSize = 11.sp, color = Grau)
            }
            val hinweise = mutableListOf<Pair<String, Color>>()
            t.fristDatum?.let { hinweise.add("Frist ${de(it)} (${tageText(it)})" to if (t.fristBald) Rot else Color(0xFF555555)) }
            t.wvDatum?.let { if (!t.erledigt) hinweise.add("WV ${de(it)}" to if (t.wvFaellig) Rot else Color(0xFF555555)) }
            if (t.auftragswert.isNotEmpty()) hinweise.add((euro(alsEuro(t.auftragswert)).ifEmpty { t.auftragswert }) to Gruen)
            if (zusatz.isNotEmpty()) hinweise.add(zusatz to Color(0xFF555555))
            if (hinweise.isNotEmpty()) Row(Modifier.padding(top = 2.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                hinweise.forEach { (h, f) -> Text(h, fontSize = 12.sp, color = f) }
            }
        }
    }
}

/** Datumsfeld: zeigt TT.MM.JJJJ, öffnet Kalender, speichert JJJJ-MM-TT */
@Composable
fun DatumFeld(beschriftung: String, wert: String, modifier: Modifier = Modifier, onWert: (String) -> Unit) {
    val c = LocalContext.current
    val d = alsDatum(wert)
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        OutlinedButton(onClick = {
            val start = d ?: LocalDate.now()
            DatePickerDialog(c, { _, j, mo, t -> onWert(LocalDate.of(j, mo + 1, t).toString()) },
                start.year, start.monthValue - 1, start.dayOfMonth).show()
        }) {
            Icon(Icons.Filled.DateRange, contentDescription = null)
            Spacer(Modifier.width(6.dp))
            Text("$beschriftung: " + (if (d != null) "${de(d)} (${tageText(d)})" else "keine"), fontSize = 13.sp)
        }
        if (d != null) IconButton(onClick = { onWert("") }) { Icon(Icons.Filled.Clear, contentDescription = "Entfernen") }
    }
}

@Composable
fun Kachel(zahl: String, text: String, farbe: Color = Akzent, modifier: Modifier = Modifier, onClick: (() -> Unit)? = null) {
    Column(
        modifier
            .background(Hell, RoundedCornerShape(8.dp))
            .then(if (onClick != null) Modifier.clickable { onClick() } else Modifier)
            .padding(horizontal = 12.dp, vertical = 8.dp)
    ) {
        Text(zahl, color = farbe, fontWeight = FontWeight.Bold, fontSize = 20.sp)
        Text(text, fontSize = 12.sp, color = Color(0xFF555555), maxLines = 2)
    }
}

fun wartenText(n: Int) = if (n == 1) "1 Änderung wartet auf Übertragung" else "$n Änderungen warten auf Übertragung"
