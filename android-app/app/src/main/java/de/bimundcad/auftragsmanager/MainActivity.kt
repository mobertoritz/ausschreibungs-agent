package de.bimundcad.auftragsmanager

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.AccountBox
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.text.font.FontWeight

val Akzent = Color(0xFF2B6CB0)
val Rot = Color(0xFFC53030)
val Gruen = Color(0xFF2F855A)
val Grau = Color(0xFF8A8A8A)
val Hell = Color(0xFFF4F6F9)

class MainActivity : ComponentActivity() {
    private val model: AppModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(
                colorScheme = lightColorScheme(
                    primary = Akzent, secondary = Gruen, error = Rot,
                    surfaceVariant = Hell, primaryContainer = Color(0xFFDCE8F5),
                )
            ) {
                AppOberflaeche(model)
            }
        }
    }
}

/** Was gerade angezeigt wird: ein Reiter oder eine Detailseite darüber */
sealed class Seite {
    data class Auftrag(val id: String) : Seite()
    data class BueroSeite(val id: String) : Seite()
    data object Einstellungen : Seite()
    data object Vorlagen : Seite()
    data class BuchungS(val id: String?, val art: String) : Seite()
    data class AufgabeS(val id: String) : Seite()
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppOberflaeche(m: AppModel) {
    var reiter by rememberSaveable { mutableStateOf(0) }
    var stapel by remember { mutableStateOf(listOf<Seite>()) }
    val snackbar = remember { SnackbarHostState() }

    fun zeige(s: Seite) { stapel = stapel + s }
    fun zurueck() { stapel = stapel.dropLast(1) }

    LaunchedEffect(m.meldung) {
        m.meldung?.let {
            snackbar.showSnackbar(it)
            m.meldung = null
        }
    }
    BackHandler(enabled = stapel.isNotEmpty()) { zurueck() }

    val oben = stapel.lastOrNull()
    val titel = when (oben) {
        is Seite.Auftrag -> m.eintrag(oben.id)?.titel ?: "Auftrag"
        is Seite.BueroSeite -> m.buero(oben.id)?.name ?: "Büro"
        Seite.Einstellungen -> "Einstellungen"
        Seite.Vorlagen -> "Briefvorlagen"
        is Seite.BuchungS -> if (oben.art == "einnahme") "Rechnung" else "Ausgabe"
        is Seite.AufgabeS -> "Aufgabe"
        null -> listOf("Heute", "Aufträge", "Pipeline", "Büros & Akquise", "Geld", "To-dos")[reiter]
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(titel, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = Akzent, titleContentColor = Color.White,
                    navigationIconContentColor = Color.White, actionIconContentColor = Color.White,
                ),
                navigationIcon = {
                    if (oben != null) IconButton(onClick = { zurueck() }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Zurück")
                    }
                },
                actions = {
                    if (oben == null) {
                        if (m.laedt) {
                            CircularProgressIndicator(
                                color = Color.White, strokeWidth = 2.dp,
                                modifier = Modifier.padding(12.dp).then(Modifier)
                            )
                        } else {
                            IconButton(onClick = { m.aktualisieren(holen = m.angemeldet) }) {
                                Icon(Icons.Filled.Refresh, contentDescription = "Aktualisieren")
                            }
                        }
                        IconButton(onClick = { zeige(Seite.Einstellungen) }) {
                            Icon(Icons.Filled.Settings, contentDescription = "Einstellungen")
                        }
                    }
                },
            )
        },
        bottomBar = {
            // eigene Leiste statt NavigationBar: 6 Reiter passen so mit voller Beschriftung
            if (oben == null) androidx.compose.material3.Surface(tonalElevation = 3.dp, shadowElevation = 6.dp) {
                androidx.compose.foundation.layout.Row(
                    Modifier.fillMaxWidth().navigationBarsPadding().height(60.dp),
                    verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
                ) {
                    @Composable
                    fun punkt(nr: Int, name: String, icon: @Composable () -> Unit) {
                        val an = reiter == nr
                        androidx.compose.foundation.layout.Column(
                            Modifier.weight(1f).fillMaxHeight().clickable { reiter = nr }.padding(top = 6.dp),
                            horizontalAlignment = androidx.compose.ui.Alignment.CenterHorizontally,
                        ) {
                            Box(
                                Modifier.background(if (an) Color(0xFFDCE8F5) else Color.Transparent, RoundedCornerShape(14.dp))
                                    .padding(horizontal = 12.dp, vertical = 3.dp),
                                contentAlignment = androidx.compose.ui.Alignment.Center,
                            ) {
                                androidx.compose.runtime.CompositionLocalProvider(
                                    androidx.compose.material3.LocalContentColor provides if (an) Akzent else Color(0xFF555555)
                                ) { icon() }
                            }
                            Text(name, fontSize = 10.sp, maxLines = 1, softWrap = false,
                                color = if (an) Akzent else Color(0xFF555555), fontWeight = if (an) FontWeight.Bold else FontWeight.Normal)
                        }
                    }
                    punkt(0, "Heute") { Icon(Icons.Filled.Home, null) }
                    punkt(5, "To-dos") { Icon(Icons.Filled.CheckCircle, null) }
                    punkt(1, "Aufträge") { Icon(Icons.AutoMirrored.Filled.List, null) }
                    punkt(2, "Pipeline") { Icon(Icons.Filled.DateRange, null) }
                    punkt(3, "Büros") { Icon(Icons.Filled.AccountBox, null) }
                    punkt(4, "Geld") { Text("€", fontSize = 19.sp, fontWeight = FontWeight.Bold) }
                }
            }
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { innen ->
        Box(Modifier.padding(innen).fillMaxSize()) {
            when (oben) {
                is Seite.Auftrag -> AuftragDetail(m, oben.id, onBuero = { zeige(Seite.BueroSeite(it)) }, onWeg = { zurueck() },
                    onAufgabe = { zeige(Seite.AufgabeS(it)) })
                is Seite.BueroSeite -> BueroDetail(m, oben.id, onAuftrag = { zeige(Seite.Auftrag(it)) }, onWeg = { zurueck() },
                    onVorlagen = { zeige(Seite.Vorlagen) })
                Seite.Einstellungen -> EinstellungenSeite(m, onVorlagen = { zeige(Seite.Vorlagen) })
                Seite.Vorlagen -> VorlagenSeite(m)
                is Seite.BuchungS -> BuchungSeite(m, oben.id, oben.art, onWeg = { zurueck() })
                is Seite.AufgabeS -> AufgabeSeite(m, oben.id, onAuftrag = { zeige(Seite.Auftrag(it)) }, onWeg = { zurueck() })
                null -> when (reiter) {
                    0 -> HeuteSeite(m, onAuftrag = { zeige(Seite.Auftrag(it)) }, onBuero = { zeige(Seite.BueroSeite(it)) },
                        onAufgabe = { zeige(Seite.AufgabeS(it)) }, onTodos = { reiter = 5 },
                        onEinstellungen = { zeige(Seite.Einstellungen) })
                    1 -> AuftraegeSeite(m, onAuftrag = { zeige(Seite.Auftrag(it)) })
                    2 -> PipelineSeite(m, onAuftrag = { zeige(Seite.Auftrag(it)) })
                    4 -> GeldSeite(m, onBuchung = { id, art -> zeige(Seite.BuchungS(id, art)) })
                    5 -> AufgabenSeite(m, onAufgabe = { zeige(Seite.AufgabeS(it)) })
                    else -> BuerosSeite(m, onBuero = { zeige(Seite.BueroSeite(it)) }, onVorlagen = { zeige(Seite.Vorlagen) })
                }
            }
        }
    }
}
