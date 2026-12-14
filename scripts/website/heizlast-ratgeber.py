"""Erzeugt die Ratgeber-Seiten von heizlast-profi.de als eigenständige HTML-Seiten in website-heizlast/.
Aufruf: python3 scripts/website/heizlast-ratgeber.py

Texte stehen unten in ARTIKEL. Jede Seite bekommt canonical, Beschreibung, Article + BreadcrumbList (+ FAQPage)
als strukturierte Daten, Quellenliste und Links auf Startseite, Städteübersicht und die anderen Ratgeber.
Gestaltung = Stil des vorhandenen Blogartikels (ratgeber/stil.css).
Keine Bewertungen, keine Zahlen ohne Quelle.
"""
import html, json, os

HIER = os.path.dirname(os.path.abspath(__file__))
ZIEL = os.path.join(HIER, '..', '..', 'website-heizlast')
BASIS = 'https://www.heizlast-profi.de/'
STIL = open(os.path.join(HIER, 'ratgeber', 'stil.css'), encoding='utf-8').read()
STIL += """
    .quellen{font-size:.8rem!important}
    .quellen li{margin-bottom:.3rem}
    .quellen a{color:var(--blue);text-decoration:underline}
    article a.inl{color:var(--blue);text-decoration:underline}
    .faq-q{color:var(--navy);font-weight:500;margin:1.2rem 0 .3rem;font-size:.95rem}
    .stadt-links{display:flex;flex-wrap:wrap;gap:.4rem;margin:.5rem 0 1rem}
    .stadt-links a{background:white;border:1px solid var(--border);border-radius:6px;padding:.25rem .7rem;font-size:.78rem;color:var(--navy)}
"""
AUTOR = 'Moritz Eisbach'
GROSSSTAEDTE = [('muenchen', 'München'), ('koeln', 'Köln'), ('frankfurt-am-main', 'Frankfurt'), ('stuttgart', 'Stuttgart'),
                ('duesseldorf', 'Düsseldorf'), ('dortmund', 'Dortmund'), ('essen', 'Essen'), ('leipzig', 'Leipzig'),
                ('dresden', 'Dresden'), ('hannover', 'Hannover'), ('nuernberg', 'Nürnberg'), ('bremen', 'Bremen'),
                ('wermelskirchen', 'Wermelskirchen')]

Q_ADAC = ('ADAC: Heizungsgesetz – das regelt das Gebäudemodernisierungsgesetz 2026',
          'https://www.adac.de/rund-ums-haus/energie/versorgung/heizungsgesetz/')
Q_BAK = ('Bundesarchitektenkammer: Gebäudemodernisierungsgesetz (GModG) – ehemals GEG',
         'https://bak.de/politik-und-praxis/klima-energie-und-ressourcen/energie-2/gesetze-und-richtlinien/gebaeudeenergiegesetz-geg/')
Q_KFW = ('KfW: Heizungsförderung für Privatpersonen – Wohngebäude (458)',
         'https://www.kfw.de/inlandsfoerderung/Privatpersonen/Bestehende-Immobilie/F%C3%B6rderprodukte/Heizungsf%C3%B6rderung-f%C3%BCr-Privatpersonen-Wohngeb%C3%A4ude-(458)/')
Q_KFW_MB = ('KfW: Merkblatt BEG Heizungsförderung für Privatpersonen (458)',
            'https://www.kfw.de/PDF/Download-Center/F%C3%B6rderprogramme-(Inlandsf%C3%B6rderung)/PDF-Dokumente/6000005131_M_458.pdf')
Q_BAFA_LISTE = ('BAFA: Merkblatt zu den technischen Mindestanforderungen',
                'https://www.bafa.de/SharedDocs/Downloads/DE/Energie/ee_merkblatt_technische_anforderungen.pdf?__blob=publicationFile&v=3')
Q_DIN = ('DIN EN 12831-1 mit nationalem Anhang DIN/TS 12831-1 (Bezug über DIN Media)', None)

ARTIKEL = []


def artikel(**a):
    ARTIKEL.append(a)


# ---------------------------------------------------------------------------------------------------------------
artikel(
    datei='ratgeber-heizlastberechnung-din-en-12831.html',
    titel='Heizlastberechnung nach DIN EN 12831: Ablauf, Unterlagen, Ergebnis',
    seo='Heizlastberechnung DIN EN 12831: Ablauf und Unterlagen',
    h1='Heizlastberechnung nach DIN EN 12831:<br/><em>so läuft sie ab</em>',
    kurz='Heizlastberechnung DIN EN 12831',
    beschreibung='Was eine Heizlastberechnung nach DIN EN 12831-1 ist, welche Unterlagen nötig sind, wie raumweise gerechnet wird und was im Ergebnis steht. Erklärt vom Planer.',
    kategorie='Grundlagen',
    lesezeit=6,
    lead='Die Heizlast sagt, wie viel Wärme ein Gebäude am kältesten Auslegungstag braucht, Raum für Raum. Wer eine Wärmepumpe, neue Heizkörper oder eine Fußbodenheizung plant, sollte diese Zahl kennen, bevor ein Gerät bestellt wird.',
    inhalt=[
        ('h2', 'Was die Heizlast ist und was nicht'),
        ('p', 'Die <strong>Heizlast</strong> ist eine Leistung in Watt oder Kilowatt. Sie beschreibt den Wärmestrom, den die Heizung bei der <strong>Normaußentemperatur</strong> liefern muss, damit jeder Raum seine Solltemperatur hält. Der <strong>Heizwärmebedarf</strong> aus dem Energieausweis ist dagegen eine Energiemenge pro Jahr in Kilowattstunden. Beide Werte hängen zusammen, lassen sich aber nicht einfach ineinander umrechnen.'),
        ('p', 'Für die Auslegung zählt die Leistung: Eine Wärmepumpe, die zu groß gewählt ist, taktet häufig und arbeitet unwirtschaftlich. Ist sie zu klein, springt an kalten Tagen der Heizstab an.'),
        ('h2', 'Welche Norm gilt'),
        ('p', 'Gerechnet wird nach <strong>DIN EN 12831-1</strong> mit dem nationalen Anhang <strong>DIN/TS 12831-1</strong>. Die Norm legt fest, wie Transmissionsverluste über Wände, Fenster, Dach und Boden, Lüftungsverluste und gegebenenfalls eine Aufheizleistung berechnet werden. Die Normaußentemperatur richtet sich nach dem Standort, in Deutschland nach der Postleitzahl.'),
        ('h2', 'Gebäudeheizlast und Raumheizlast'),
        ('p', 'Die <strong>Raumheizlast</strong> ist der Wert für einen einzelnen Raum. Sie wird für die Auslegung der Heizkörper oder der Fußbodenheizkreise gebraucht und ist Grundlage für den hydraulischen Abgleich. Die <strong>Gebäudeheizlast</strong> ist der Wert für den Wärmeerzeuger. Sie ist kleiner als die Summe aller Räume, weil Wärme zwischen beheizten Räumen nicht verloren geht.'),
        ('h2', 'Welche Unterlagen gebraucht werden'),
        ('ul', ['Grundrisse aller beheizten Geschosse, möglichst mit Maßen',
                'ein Schnitt oder Angaben zu Geschosshöhen und Dachform',
                'Baujahr und, falls bekannt, Sanierungen: neue Fenster, gedämmtes Dach, Fassadendämmung',
                'Angaben zu Wand-, Dach- und Bodenaufbau oder U-Werte aus einer Baubeschreibung',
                'falls vorhanden: Energieausweis, Fotos von Fenstern und Heizkörpern']),
        ('p', 'Fehlen Angaben zum Aufbau, werden für das Baujahr typische Bauteilwerte angesetzt und im Bericht als Annahme gekennzeichnet. So bleibt nachvollziehbar, wo das Ergebnis auf Schätzungen beruht.'),
        ('h2', 'Was im Ergebnis steht'),
        ('ul', ['Normheizlast je Raum und für das Gebäude',
                'Normaußentemperatur und Innentemperaturen, mit denen gerechnet wurde',
                'Bauteilliste mit Flächen und U-Werten',
                'Lüftungsansatz und Luftwechsel',
                'eine Zusammenfassung, die der Installateur für Wärmepumpe und Heizflächen verwenden kann']),
        ('h2', 'Warum Faustwerte pro Quadratmeter nicht reichen'),
        ('p', 'Zwei Häuser mit gleicher Wohnfläche können sehr unterschiedliche Heizlasten haben: Lage, Fensteranteil, Dämmstand, Anzahl der Außenwände und Raumhöhen unterscheiden sich. Ein Pauschalwert in Watt pro Quadratmeter sagt außerdem nichts über einzelne Räume. Gerade beim Wechsel auf eine Wärmepumpe mit niedriger Vorlauftemperatur entscheidet aber der ungünstigste Raum, ob die vorhandenen Heizkörper reichen.'),
        ('info', '<strong>Tipp:</strong> Wenn Sie Ihre Grundrisse schon haben, reicht für eine erste Einschätzung ein Foto oder Scan. Mit dem <a class="inl" href="heizlast-rechner.html">Heizlast-Rechner</a> können Sie vorab selbst eine grobe Größenordnung ermitteln.'),
    ],
    faq=[
        ('Wie lange dauert eine Heizlastberechnung?', 'Nach Auftragsbestätigung liegt das Dokument in der Regel innerhalb von 48 Stunden vor.'),
        ('Muss jemand zu mir nach Hause kommen?', 'Nein. Die Berechnung läuft vollständig digital auf Grundlage Ihrer Unterlagen.'),
        ('Reicht der Energieausweis als Grundlage?', 'Er hilft, ersetzt aber keine Grundrisse. Für die raumweise Berechnung werden Raumgrößen und Außenbauteile je Raum gebraucht.'),
    ],
    quellen=[Q_DIN],
    verwandt=['ratgeber-waermepumpe-altbau-heizlast.html', 'ratgeber-foerderung-waermepumpe-2026.html', 'ratgeber-gebaeudemodernisierungsgesetz-2026.html'],
)

# ---------------------------------------------------------------------------------------------------------------
artikel(
    datei='ratgeber-waermepumpe-altbau-heizlast.html',
    titel='Wärmepumpe im Altbau: Erst die Heizlast, dann das Gerät',
    seo='Wärmepumpe im Altbau: erst die Heizlast, dann das Gerät',
    h1='Wärmepumpe im Altbau:<br/><em>erst die Heizlast</em>',
    kurz='Wärmepumpe im Altbau',
    beschreibung='Ob eine Wärmepumpe im Bestand gut läuft, hängt an Heizlast, Heizflächen und Vorlauftemperatur. Welche Fragen vor dem Kauf zu klären sind und welche Unterlagen helfen.',
    kategorie='Wärmepumpe',
    lesezeit=5,
    lead='Im Altbau ist nicht die Frage, ob eine Wärmepumpe grundsätzlich geht, sondern mit welcher Vorlauftemperatur sie die Räume warm bekommt. Die Antwort steckt in der raumweisen Heizlast und in den vorhandenen Heizflächen.',
    inhalt=[
        ('h2', 'Drei Zahlen, die vorher feststehen sollten'),
        ('ol', ['<strong>Gebäudeheizlast</strong>: bestimmt die Leistung der Wärmepumpe.',
                '<strong>Raumheizlast je Raum</strong>: zeigt, welcher Raum am meisten Wärme braucht.',
                '<strong>Nötige Vorlauftemperatur</strong>: ergibt sich aus Raumheizlast und Leistung der vorhandenen Heizkörper bei niedriger Systemtemperatur.']),
        ('p', 'Je niedriger die Vorlauftemperatur, desto effizienter arbeitet eine Wärmepumpe. Deshalb lohnt der Blick auf die Räume, die die Vorlauftemperatur nach oben treiben, oft ein Eckzimmer mit zwei Außenwänden oder ein Bad.'),
        ('h2', 'Der alte Kessel ist kein Maßstab'),
        ('p', 'Die Leistung des bisherigen Gas- oder Ölkessels sagt wenig über die tatsächliche Heizlast. Kessel wurden häufig großzügig gewählt, und viele Häuser sind seitdem teilweise saniert worden: neue Fenster, gedämmte oberste Geschossdecke. Eine Wärmepumpe nach Kesselleistung auszuwählen, führt deshalb leicht zu einem zu großen Gerät.'),
        ('h2', 'Heizkörper prüfen, bevor getauscht wird'),
        ('p', 'Mit der Raumheizlast lässt sich für jeden vorhandenen Heizkörper prüfen, ob er bei der geplanten Vorlauftemperatur genug leistet. Oft müssen nur einzelne Heizkörper getauscht werden. Das können Sie mit der <a class="inl" href="heizflaechen-auslegung.html">Heizflächen-Auslegung</a> überschlägig nachvollziehen.'),
        ('h2', 'Was Sie selbst vorbereiten können'),
        ('ul', ['Grundrisse heraussuchen (Bauakte, Bauamt, Kaufunterlagen)',
                'notieren, was seit dem Bau saniert wurde und wann',
                'Heizkörper je Raum fotografieren, mit Zollstock für Höhe und Länge',
                'Verbrauch der letzten Jahre aus den Abrechnungen bereitlegen']),
        ('h2', 'Und die Förderung?'),
        ('p', 'Für den Heizungstausch gibt es die Heizungsförderung der KfW. Eine Voraussetzung ist die Optimierung des Heizsystems einschließlich hydraulischem Abgleich. Für den Abgleich nach Verfahren B wird die Heizlast raumweise ermittelt. Details stehen im <a class="inl" href="ratgeber-foerderung-waermepumpe-2026.html">Ratgeber Förderung 2026</a>.'),
    ],
    faq=[
        ('Brauche ich für eine Wärmepumpe im Altbau Fußbodenheizung?', 'Nicht zwingend. Ob die vorhandenen Heizkörper reichen, zeigt der Abgleich von Raumheizlast und Heizkörperleistung bei der geplanten Vorlauftemperatur.'),
        ('Kann ich die Heizlast aus dem Gasverbrauch ableiten?', 'Der Verbrauch gibt einen Anhaltspunkt für das Gebäude, aber keine Werte je Raum. Für Heizkörperprüfung und hydraulischen Abgleich braucht es die raumweise Berechnung.'),
    ],
    quellen=[Q_KFW, Q_DIN],
    verwandt=['ratgeber-heizlastberechnung-din-en-12831.html', 'ratgeber-foerderung-waermepumpe-2026.html', 'ratgeber-heizlast-neubau.html'],
)

# ---------------------------------------------------------------------------------------------------------------
artikel(
    datei='ratgeber-foerderung-waermepumpe-2026.html',
    titel='Förderung Wärmepumpe 2026: KfW-Heizungsförderung (458) im Überblick',
    seo='Förderung Wärmepumpe 2026: KfW 458 im Überblick',
    h1='Förderung für die Wärmepumpe 2026:<br/><em>KfW 458 im Überblick</em>',
    kurz='Förderung Wärmepumpe 2026',
    beschreibung='Fördersätze, Höchstbeträge und Voraussetzungen der KfW-Heizungsförderung 458 nach Stand der KfW-Seite 2026, mit Links zu den Originalquellen.',
    kategorie='Förderung',
    lesezeit=5,
    lead='Seit dem 21. Juli 2026 gelten angepasste Bedingungen der Heizungsförderung. Hier die wichtigsten Punkte nach den Angaben der KfW, ohne Gewähr. Maßgeblich sind immer die aktuellen Merkblätter.',
    inhalt=[
        ('warn', '<strong>Stand:</strong> Dezember 2026, nach den Angaben auf der KfW-Produktseite. Förderbedingungen ändern sich, bitte vor dem Antrag die Originalquelle prüfen.'),
        ('h2', 'Fördersätze'),
        ('ul', ['<strong>Grundförderung:</strong> 30 %',
                '<strong>Klimageschwindigkeitsbonus:</strong> 16 % für selbst genutztes Wohneigentum, wenn eine funktionstüchtige Öl-, Kohle-, Gas-Etagen- oder Nachtspeicherheizung oder eine mindestens 20 Jahre alte Gas- oder Biomasseheizung ersetzt wird. Laut KfW sinkt er ab 1. Februar 2027 halbjährlich um 4 Prozentpunkte.',
                '<strong>Einkommensbonus</strong> (nur selbst genutzt): 40 % bis 30.000 €, 30 % bis 40.000 € und 10 % bis 50.000 € zu versteuerndem Haushaltseinkommen; mit kindergeldberechtigtem minderjährigem Kind jeweils 10.000 € höhere Grenze.',
                '<strong>Obergrenze:</strong> insgesamt höchstens 70 %, bei niedrigem Einkommen bis zu 80 %.']),
        ('h2', 'Höchstbeträge der förderfähigen Kosten'),
        ('ul', ['Einfamilienhaus: 28.000 €',
                'Mehrfamilienhaus: 28.000 € für die erste Wohneinheit, je 15.000 € für die 2. bis 6. und je 8.000 € ab der 7. Wohneinheit',
                'laut KfW sinkt der Betrag für die erste Wohneinheit ab 1. Februar 2027 halbjährlich um 750 €']),
        ('h2', 'Voraussetzungen, die die Planung betreffen'),
        ('ul', ['bestehendes Wohngebäude, Bauantrag mindestens fünf Jahre alt',
                'Optimierung des Heizverteilsystems einschließlich <strong>hydraulischem Abgleich</strong>',
                'der Wärmeerzeuger steht auf der BAFA-Liste förderfähiger Anlagen',
                'vor dem Antrag ein Liefer- oder Leistungsvertrag mit aufschiebender oder auflösender Bedingung; mit den Arbeiten vor Ort darf noch nicht begonnen sein',
                'Abschluss innerhalb von 36 Monaten nach Zusage']),
        ('h2', 'Wo die Heizlastberechnung ins Spiel kommt'),
        ('p', 'Die KfW verlangt den hydraulischen Abgleich. Beim Verfahren B, das in der Praxis üblich ist, wird dafür die Heizlast jedes Raums berechnet. Außerdem braucht der Installateur die Gebäudeheizlast, um die Wärmepumpe richtig zu dimensionieren. Eine <a class="inl" href="ratgeber-heizlastberechnung-din-en-12831.html">Heizlastberechnung nach DIN EN 12831</a> liefert beides in einem Dokument.'),
        ('info', '<strong>Praktisch:</strong> Die Heizlastberechnung kann schon vor dem Förderantrag erstellt werden. Sie ist eine Planungsleistung und kein Beginn der Arbeiten vor Ort.'),
    ],
    faq=[
        ('Wie hoch ist die Förderung für eine Wärmepumpe 2026?', 'Nach Angaben der KfW 30 % Grundförderung plus mögliche Boni, zusammen höchstens 70 % (bei niedrigem Einkommen bis 80 %) von maximal 28.000 € förderfähigen Kosten für ein Einfamilienhaus.'),
        ('Ist der hydraulische Abgleich Pflicht für die Förderung?', 'Ja, die KfW nennt die Optimierung des Heizverteilsystems einschließlich hydraulischem Abgleich als Voraussetzung.'),
    ],
    quellen=[Q_KFW, Q_KFW_MB, Q_BAFA_LISTE],
    verwandt=['ratgeber-waermepumpe-altbau-heizlast.html', 'ratgeber-gebaeudemodernisierungsgesetz-2026.html', 'hydraulischer-abgleich.html'],
)

# ---------------------------------------------------------------------------------------------------------------
artikel(
    datei='ratgeber-gebaeudemodernisierungsgesetz-2026.html',
    titel='Gebäudemodernisierungsgesetz 2026 (GModG): Was jetzt für Heizungen gilt',
    seo='GModG 2026: Was jetzt für Heizungen gilt',
    h1='Gebäudemodernisierungsgesetz 2026:<br/><em>was jetzt für Heizungen gilt</em>',
    kurz='Gebäudemodernisierungsgesetz 2026',
    beschreibung='Seit 29. Juli 2026 ersetzt das Gebäudemodernisierungsgesetz (GModG) das GEG. Die 65-%-Regel ist entfallen, dafür kommt die Biotreppe. Überblick mit Quellen.',
    kategorie='Recht',
    lesezeit=5,
    lead='Das Gebäudeenergiegesetz heißt seit dem Sommer 2026 Gebäudemodernisierungsgesetz. Die 65-%-Vorgabe für neue Heizungen ist weggefallen. Was sich geändert hat und was für die Planung bleibt.',
    inhalt=[
        ('h2', 'Was sich geändert hat'),
        ('ul', ['Das <strong>GModG</strong> hat das GEG zum <strong>29. Juli 2026</strong> abgelöst. Die Änderungen treten gestaffelt in Kraft.',
                'Die Pflicht, dass neue Heizungen zu 65 % mit erneuerbaren Energien betrieben werden, ist für Neubau und Bestand entfallen.',
                'Funktionierende Heizungen dürfen weiter betrieben und repariert werden. Der Heizungstausch ist nicht mehr an die kommunale Wärmeplanung gekoppelt.',
                'Das pauschale Betriebsverbot für Öl- und Gasheizungen ab 2045 wurde gestrichen.']),
        ('h2', 'Die Biotreppe für neue fossile Heizungen'),
        ('p', 'Wer eine neue Gas- oder Ölheizung einbaut, muss schrittweise klimafreundliche Brennstoffe beimischen lassen: mindestens <strong>10 % ab 2029</strong>, <strong>15 % ab 2030</strong>, <strong>30 % ab 2035</strong> und <strong>60 % ab 2040</strong>. Ab 2045 sollen die Brennstoffe vollständig klimaneutral sein. Für Vermieter, die neu fossil einbauen, sind zusätzliche Kostenteilungen vorgesehen.'),
        ('h2', 'Neubau'),
        ('p', 'Für Neubauten kommen nach Angaben der Bundesarchitektenkammer Anforderungen an die Treibhausgasemissionen im Lebenszyklus (ab 2028 für Gebäude über 1.000 m², ab 2030 für alle) und der Standard Nullemissionsgebäude (ab 2028 für öffentliche, ab 2030 für alle Neubauten).'),
        ('h2', 'Was das für die Heizlast bedeutet'),
        ('p', 'An der Technik ändert das Gesetz nichts: Jeder Wärmeerzeuger, ob Wärmepumpe, Gasbrennwert oder Fernwärmeübergabe, muss zur Heizlast des Gebäudes passen. Wer sich jetzt zwischen Wärmepumpe und neuer Gasheizung entscheidet, sollte die laufenden Kosten mit Biotreppe einrechnen. Die Grundlage dafür ist eine belastbare <a class="inl" href="ratgeber-heizlastberechnung-din-en-12831.html">Heizlastberechnung</a>. Und die KfW-Förderung gibt es weiterhin nur für Heizungen mit erneuerbaren Energien, siehe <a class="inl" href="ratgeber-foerderung-waermepumpe-2026.html">Förderung 2026</a>.'),
        ('info', 'Unser Beitrag vom Mai 2026 zur geplanten Reform ist weiter unter <a class="inl" href="blog-geg-reform-2026.html">GEG Reform 2026</a> zu lesen. Dieser Artikel gibt den Stand nach Inkrafttreten wieder.'),
    ],
    faq=[
        ('Gilt die 65-%-Regel noch?', 'Nein. Mit dem Gebäudemodernisierungsgesetz ist die 65-%-Vorgabe für neue Heizungen zum 29. Juli 2026 entfallen.'),
        ('Muss ich meine alte Heizung austauschen?', 'Nein. Funktionierende Heizungen dürfen weiter betrieben und repariert werden.'),
        ('Was ist die Biotreppe?', 'Die Pflicht, in neuen Gas- und Ölheizungen steigende Anteile klimafreundlicher Brennstoffe einzusetzen: 10 % ab 2029, 15 % ab 2030, 30 % ab 2035, 60 % ab 2040.'),
    ],
    quellen=[Q_ADAC, Q_BAK],
    verwandt=['ratgeber-foerderung-waermepumpe-2026.html', 'ratgeber-heizlast-neubau.html', 'blog-geg-reform-2026.html'],
)

# ---------------------------------------------------------------------------------------------------------------
artikel(
    datei='ratgeber-heizlast-neubau.html',
    titel='Heizlast im Neubau: Warum sie auch bei guter Dämmung zählt',
    seo='Heizlast im Neubau: warum sie trotz Dämmung zählt',
    h1='Heizlast im Neubau:<br/><em>klein, aber entscheidend</em>',
    kurz='Heizlast im Neubau',
    beschreibung='Im gut gedämmten Neubau ist die Heizlast klein, Lüftung und einzelne Räume werden wichtiger. Worauf es bei Planung und Wärmepumpenauswahl ankommt.',
    kategorie='Neubau',
    lesezeit=4,
    lead='Je besser die Hülle, desto kleiner die Heizlast, und desto stärker fallen Lüftung, große Glasflächen und einzelne Räume ins Gewicht. Gerade im Neubau lohnt deshalb eine saubere raumweise Berechnung.',
    inhalt=[
        ('h2', 'Kleine Leistung, kleine Fehlertoleranz'),
        ('p', 'Bei einer niedrigen Gebäudeheizlast macht eine Abweichung von einem Kilowatt prozentual viel aus. Viele Wärmepumpen haben eine Mindestleistung, unter die sie nicht modulieren können. Ist das Gerät zu groß, taktet es in der Übergangszeit. Die Heizlast hilft, ein Gerät zu wählen, das zum Haus passt.'),
        ('h2', 'Lüftung wird zum großen Posten'),
        ('p', 'Wenn Wände, Dach und Fenster wenig Wärme verlieren, wird der Anteil der Lüftungswärmeverluste größer. Ob eine Lüftungsanlage mit Wärmerückgewinnung eingeplant ist, verändert die Heizlast deutlich. Das muss in der Berechnung richtig angesetzt werden.'),
        ('h2', 'Räume mit großen Glasflächen'),
        ('p', 'Bodentiefe Fenster und Eckverglasungen sind im Neubau häufig. Sie bestimmen die Raumheizlast dieser Räume und damit Verlegeabstände und Heizkreise der Fußbodenheizung. Eine Berechnung nur für das ganze Gebäude zeigt das nicht.'),
        ('h2', 'Welche Unterlagen wir brauchen'),
        ('ul', ['Grundrisse, Schnitte und Ansichten aus der Genehmigungs- oder Werkplanung',
                'Bauteilaufbauten oder U-Werte aus dem Wärmeschutznachweis',
                'Angaben zur Lüftung: Fensterlüftung, Abluft oder Lüftungsanlage mit Wärmerückgewinnung']),
        ('p', 'Auch größere Projekte wie Mehrfamilienhäuser berechnen wir auf Anfrage. Das Angebot richtet sich nach Umfang und Unterlagen.'),
    ],
    faq=[
        ('Braucht ein KfW-Effizienzhaus eine Heizlastberechnung?', 'Für die Auslegung von Wärmeerzeuger und Heizflächen ist sie die fachliche Grundlage, unabhängig vom Effizienzhaus-Standard.'),
        ('Kann ich die Werte aus dem Wärmeschutznachweis verwenden?', 'Ja, U-Werte und Flächen daraus sind eine gute Grundlage. Der Wärmeschutznachweis ersetzt aber nicht die Heizlastberechnung, die nach eigener Norm gerechnet wird.'),
    ],
    quellen=[Q_DIN, Q_BAK],
    verwandt=['ratgeber-heizlastberechnung-din-en-12831.html', 'ratgeber-gebaeudemodernisierungsgesetz-2026.html', 'ratgeber-waermepumpe-altbau-heizlast.html'],
)

# ---------------------------------------------------------------------------------------------------------------
artikel(
    datei='ratgeber-hydraulischer-abgleich-mehrfamilienhaus.html',
    datum='2026-12-14',
    titel='Hydraulischer Abgleich im Mehrfamilienhaus: was § 60c GModG verlangt',
    seo='Hydraulischer Abgleich im MFH: § 60c GModG',
    h1='Hydraulischer Abgleich<br/><em>im Mehrfamilienhaus</em>',
    kurz='Abgleich im Mehrfamilienhaus',
    beschreibung='Ab sechs Wohnungen schreibt § 60c GModG nach dem Heizungseinbau den hydraulischen Abgleich vor, mit raumweiser Heizlast nach DIN EN 12831-1. Was dazugehört.',
    kategorie='Mehrfamilienhaus',
    lesezeit=5,
    lead='Wird in einem Gebäude mit mindestens sechs Wohnungen eine Heizung eingebaut, muss die Anlage danach hydraulisch abgeglichen werden. Das Gesetz sagt auch, was dazugehört, und am Anfang steht die raumweise Heizlast.',
    inhalt=[
        ('h2', 'Wen die Pflicht trifft'),
        ('p', '<strong>§ 60c des Gebäudemodernisierungsgesetzes (GModG)</strong> gilt für wassergeführte Heizungen in Gebäuden mit <strong>mindestens sechs Wohnungen</strong> oder sonstigen selbständigen Nutzungseinheiten. Der Abgleich ist durchzuführen, nachdem ein Wärmeerzeuger eingebaut oder aufgestellt und in Betrieb genommen wurde. Die Regel stammt aus dem GEG und wurde in das GModG übernommen.'),
        ('h2', 'Was zum Abgleich gehört'),
        ('ul', ['eine <strong>raumweise Heizlastberechnung</strong> nach DIN EN 12831-1 mit DIN/TS 12831-1',
                'eine Prüfung und, wo nötig, Optimierung der Heizflächen, damit die Vorlauftemperatur möglichst niedrig sein kann',
                'die Anpassung der Vorlauftemperaturregelung']),
        ('p', 'Gerechnet wird nach <strong>Verfahren B</strong> der ZVSHK-Fachregel „Optimierung von Heizungsanlagen im Bestand“ oder einem gleichwertigen Verfahren. Ein Abgleich nach Schätzwerten (Verfahren A) reicht hier nicht.'),
        ('h2', 'Was dokumentiert werden muss'),
        ('p', 'Die Bestätigung des Abgleichs ist schriftlich festzuhalten und dem Verantwortlichen für das Gebäude zu übergeben. Hinein gehören unter anderem die Einstellwerte, die Gebäudeheizlast, die Leistung des Wärmeerzeugers, die raumweise Heizlastberechnung, die Auslegungstemperatur, die Einstellungen der Regelung und der Vordruck des Ausdehnungsgefäßes. Mieter können die Bestätigung verlangen.'),
        ('h2', 'Warum die raumweise Heizlast im Mehrfamilienhaus aufwendig ist'),
        ('p', 'In einem Haus mit sechs Wohnungen kommen schnell 30 bis 50 Räume zusammen, jeder mit eigenen Außenflächen, Fenstern und Nachbarräumen. Eckwohnungen und Wohnungen unter dem Dach haben deutlich höhere Raumheizlasten als innenliegende. Genau diese Unterschiede sollen die Ventileinstellungen ausgleichen. Deshalb lohnt es, die Berechnung sauber aufzubauen, bevor der Heizungsbauer die Ventile einstellt.'),
        ('h2', 'Was wir dafür brauchen'),
        ('ul', ['Grundrisse aller Geschosse, bei gleichen Etagen reicht ein Regelgeschoss mit Hinweis',
                'Baujahr und Sanierungsstand von Fenstern, Fassade, Dach und Kellerdecke',
                'eine Liste oder Fotos der Heizkörper je Raum (Typ, Höhe, Breite, Bautiefe)',
                'Angaben zum Wärmeerzeuger und zur geplanten Vorlauftemperatur']),
        ('p', 'Sie bekommen die raumweise Heizlast, den Heizkörper-Check bei der neuen Vorlauftemperatur und die Volumenströme und Voreinstellwerte für den Abgleich nach Verfahren B. Die Bestätigung gibt der Fachbetrieb ab, der die Anlage einstellt.'),
    ],
    faq=[
        ('Ab wie vielen Wohnungen gilt § 60c GModG?', 'Ab sechs Wohnungen oder sonstigen selbständigen Nutzungseinheiten in einem Gebäude mit wassergeführter Heizung.'),
        ('Reicht ein Abgleich nach Verfahren A?', 'Nein. § 60c verlangt eine raumweise Heizlastberechnung und verweist auf Verfahren B der ZVSHK-Fachregel oder ein gleichwertiges Verfahren.'),
        ('Wer bestätigt den Abgleich?', 'Der Fachbetrieb, der die Anlage einstellt. Die Berechnung liefert die Grundlage, die Bestätigung wird schriftlich an den Verantwortlichen für das Gebäude übergeben.'),
    ],
    quellen=[('§ 60c GModG: Hydraulischer Abgleich und weitere Maßnahmen zur Heizungsoptimierung (buzer.de)', 'https://www.buzer.de/60c_GModG.htm'), Q_BAK, Q_DIN],
    verwandt=['ratgeber-heizlastberechnung-din-en-12831.html', 'ratgeber-gebaeudemodernisierungsgesetz-2026.html', 'hydraulischer-abgleich.html'],
)

TITEL = {a['datei']: a['kurz'] for a in ARTIKEL}
TITEL.update({'hydraulischer-abgleich.html': 'Hydraulischer Abgleich (Rechner)', 'blog-geg-reform-2026.html': 'GEG Reform 2026 (Mai)',
              'heizflaechen-auslegung.html': 'Heizflächen-Auslegung', 'heizlast-rechner.html': 'Heizlast-Rechner'})
DATUM = '2026-12-10'


def block(typ, wert):
    if typ in ('h2', 'h3'):
        return f'<{typ}>{wert}</{typ}>'
    if typ == 'p':
        return f'<p>{wert}</p>'
    if typ in ('ul', 'ol'):
        return f'<{typ}>' + ''.join(f'<li>{x}</li>' for x in wert) + f'</{typ}>'
    if typ == 'info':
        return f'<div class="info-box">{wert}</div>'
    if typ == 'warn':
        return f'<div class="warn-box">{wert}</div>'
    raise ValueError(typ)


MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']


def datum_de(d):
    j, m, t = d.split('-')
    return f'{int(t)}. {MONATE[int(m) - 1]} {j}'


def seite(a):
    url = BASIS + a['datei']
    t = html.escape(a['titel'])
    _s = a.get('seo') or a['titel']  # kurzer Seitentitel für Google (max. 60 Zeichen), H1 bleibt lang
    seo_t = html.escape(_s + ' | Heizlast-Profi.de' if len(_s) <= 41 else _s)
    ld = [
        {'@context': 'https://schema.org', '@type': 'Article', 'headline': a['titel'], 'description': a['beschreibung'],
         'datePublished': a.get('datum', DATUM), 'dateModified': a.get('datum', DATUM), 'inLanguage': 'de-DE', 'mainEntityOfPage': url,
         'author': {'@type': 'Person', 'name': AUTOR},
         'publisher': {'@type': 'Organization', 'name': 'Heizlast-Profi.de', 'url': BASIS, 'logo': BASIS + 'logo.png'}},
        {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': 'Startseite', 'item': BASIS},
            {'@type': 'ListItem', 'position': 2, 'name': 'Ratgeber', 'item': BASIS + 'blog.html'},
            {'@type': 'ListItem', 'position': 3, 'name': a['kurz'], 'item': url}]},
    ]
    if a.get('faq'):
        ld.append({'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
            {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': x}} for q, x in a['faq']]})
    toc = [w for typ, w in a['inhalt'] if typ == 'h2']
    inhalt = []
    n = 0
    for typ, w in a['inhalt']:
        if typ == 'h2':
            n += 1
            inhalt.append(f'<h2 id="a{n}">{w}</h2>')
        else:
            inhalt.append(block(typ, w))
    if a.get('faq'):
        inhalt.append('<h2>Häufige Fragen</h2>')
        for q, x in a['faq']:
            inhalt.append(f'<p class="faq-q">{html.escape(q)}</p><p>{html.escape(x)}</p>')
    inhalt.append('<div class="cta-box"><h3>Heizlast berechnen lassen</h3><p>Unterlagen hochladen, Festpreis-Angebot erhalten, '
                  'Dokument nach DIN EN 12831-1 in der Regel innerhalb von 48 Stunden.</p>'
                  '<a href="index.html#kontakt" class="btn-orange">Unterlagen hochladen →</a></div>')
    inhalt.append('<h3>Heizlastberechnung in Ihrer Stadt</h3><div class="stadt-links">' +
                  ''.join(f'<a href="heizlastberechnung-{s}.html">{n_}</a>' for s, n_ in GROSSSTAEDTE) +
                  '<a href="staedte.html">alle Städte →</a></div>')
    inhalt.append('<h3>Quellen</h3><ul class="quellen">' + ''.join(
        (f'<li><a href="{html.escape(u)}" rel="noopener" target="_blank">{html.escape(q)}</a></li>' if u else f'<li>{html.escape(q)}</li>') for q, u in a['quellen']) + '</ul>')
    side_toc = ''.join(f'<a class="toc-item" href="#a{i}"><span class="toc-num">{i:02d}</span>{w}</a>' for i, w in enumerate(toc, 1))
    side_rel = ''.join(f'<a class="related-link" href="{d}">{html.escape(TITEL.get(d, d))}</a>' for d in a['verwandt'])
    alle = ''.join(f'<a class="related-link" href="{x["datei"]}">{html.escape(x["kurz"])}</a>' for x in ARTIKEL if x['datei'] != a['datei'])
    return f'''<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>{seo_t}</title>
  <meta name="description" content="{html.escape(a['beschreibung'])}"/>
  <link rel="canonical" href="{url}"/>
  <meta property="og:type" content="article"/>
  <meta property="og:title" content="{t}"/>
  <meta property="og:description" content="{html.escape(a['beschreibung'])}"/>
  <meta property="og:url" content="{url}"/>
  <meta property="og:image" content="{BASIS}logo.png"/>
  <link rel="icon" type="image/png" href="logo.png"/>
  <link href="fonts.css" rel="stylesheet"/>
  <script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
  <style>{STIL}</style>
</head>
<body>

<nav>
  <a href="index.html" class="nav-logo">
    <img src="logo-klein.png" alt="Heizlast-Profi Logo" width="42" height="42"/>
    <div class="nav-logo-text"><span class="nblue">heizlast-</span><span class="ngreen">profi</span><span class="nblue">.de</span></div>
  </a>
  <div class="nav-links">
    <a href="blog.html">Ratgeber</a>
    <a href="staedte.html">Städte</a>
    <a href="index.html#kontakt" class="nav-cta">Anfrage stellen →</a>
  </div>
</nav>

<div class="post-hero">
  <div class="post-hero-inner">
    <div class="breadcrumb"><a href="index.html">Startseite</a> › <a href="blog.html">Ratgeber</a> › {html.escape(a['kurz'])}</div>
    <div class="post-cat">{html.escape(a['kategorie'])}</div>
    <h1>{a['h1']}</h1>
    <div class="post-meta">
      <span class="post-date">{datum_de(a.get("datum", DATUM))}</span>
      <span class="post-author">{AUTOR} · Heizlast-Profi.de</span>
      <span class="post-read">{a['lesezeit']} Min. Lesezeit</span>
    </div>
    <div class="post-lead">{a['lead']}</div>
  </div>
</div>

<div style="max-width:1000px;margin:0 auto;padding:0 5%">
  <div class="post-wrap" style="padding-left:0;padding-right:0">
  <article>
    {chr(10).join('    ' + x for x in inhalt)}
  </article>
  <aside class="sidebar">
    <div class="sidebar-card"><h4>Inhalt</h4>{side_toc}</div>
    <div class="sidebar-card"><h4>Passend dazu</h4>{side_rel}</div>
    <div class="sidebar-card"><h4>Alle Ratgeber</h4>{alle}</div>
  </aside>
  </div>
</div>

<footer>
  <p>© 2026 Heizlast-Profi.de · Moritz Eisbach · <a href="index.html#impressum">Impressum</a> · <a href="datenschutz.html">Datenschutz</a></p>
  <p><a href="blog.html">Ratgeber</a> · <a href="staedte.html">Städte</a> · <a href="index.html#kontakt">info@heizlast-profi.de</a></p>
</footer>

</body>
</html>
'''


if __name__ == '__main__':
    for a in ARTIKEL:
        open(os.path.join(ZIEL, a['datei']), 'w', encoding='utf-8').write(seite(a))
        print('geschrieben', a['datei'])
