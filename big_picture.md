# Plan E - ein Tagesablaufsplan für Menschen mit Behinderungen und ihre Wohneinrichtungen

## Was ist Plan E?

Es handelt sich um einen digitalisierten Tagesplan, der zur Verwendung in Wohneinrichtungen von Menschen mit geistigen Behinderungen wie Autismus, Down-Syndrom oder anderen Behinderungsbildern dient.

Der Plan selbst orientiert sich an den schon aktuell im analogen Format genutzten Magnettafeln oder Klett-Systemen (bestehende Modelle wie das TEACCH-Konzept werden aktuell verwendet).

Für die Mitarbeiter, die den Plan "stecken", gibt es eine Verwaltungsoberfläche, über die sich der Tag zentralisiert planen lässt. Wenn die Mitarbeiter dies durchgeführt haben, wird der Tagesplan automatisiert und parametrisiert auf einzelne "Plan-Displays" ausgespielt.

Dort gibt es in der ersten Version (v1) eine **strikt schreibgeschützte Ansicht**; die gesamte Planung findet in der Mitarbeiter-Verwaltungsoberfläche statt (wobei Klientenbeteiligung in Form von Wählen einzelner Tagesordnungspunkte oder spielerischem "Selbst stecken" aus vordefinierten Pools in Zukunft denkbar wäre). Je nach Konfiguration des derzeitigen Displays – welche im jeweiligen Tagesablauf über spezifische **Display-Views** festgelegt wird – kann es sich bei dieser Ansicht um verschiedene Aufbauten handeln, etwa einen Plan für die komplette Gruppe mit allen Klienten, einen speziellen Plan für einen bestimmten Klienten (aber ebenfalls aus den zentralisierten Informationen generiert) oder anderweitige Ansichten.

Zentrales Augenmerk dieser Software ist die Benutzerfreundlichkeit und Barrierefreiheit, sowohl für den "Endkunden", also den Klienten, als auch für den Softwarenutzer, den Mitarbeiter. Die Nutzung des Plans soll sowohl durch möglichst intuitive Nutzungsschemata als auch durch echten Effizienzgewinn durch automatisierte Abläufe, eine niedrige Hemmschwelle zur Verwendung sowie eine große Arbeitserleichterung für die Mitarbeiter bieten.

Auf den Plan-Displays werden TEACCH-orientierte Barrierefreiheitsmerkmale im Design berücksichtigt (auch wenn im Prototyp noch nicht jedes Detail perfekt ausgebaut sein muss):
- Kontrastreiches Layout mit großen Symbolen und klaren Zeit-/Reihenfolge-Markierungen
- Visueller "Jetzt"-Indikator (Hervorhebung des aktuellen Zeitpunkts/Slots sowie Ausgrauen oder Ausblenden vergangener Punkte)
- Farbcodierung (z. B. nach Wochentag, Klient oder Gruppe)
- Optionale Sprachausgabe (Text-to-Speech) für zukünftige Touch-Interaktionen

## Wie funktioniert das "Stecken" eines Tages konkret?

Der Mitarbeiter ordnet *nicht* den kompletten Tag frei an, sondern bedient sich eines der vordefinierten "Tagesabläufe" (Templates).

Ein Tagesablauf definiert feste Bereiche (z. B. Chronologie, Plan-Infos, Besondere Termine sowie optionale Sub-Chronologien) sowie die zugehörigen Display-Views:

| Chronologie                           	| Plan-Infos     	| Besondere Termine (Chronologie)                                  	| Weitere                                                                                                        	|
|---------------------------------------	|----------------	|------------------------------------------------------------------	|----------------------------------------------------------------------------------------------------------------	|
| --- 12:00 ---<br>Mittagessen          	| Küchendienst   	| Täglich benutzerdefiniert, z.B.<br>14:00 Klient A Physiotherapie 	| ....                                                                                                           	|
| --- 14:00 ---<br>Nachmittagsaktivität 	| Mittagsgericht 	| 15:00 Klient Z von Vater abgeholt                                	| könnte weitere Chronologie sein (für anderen Klienten mit krass abweichendem Tagesablauf, oder Subchronologie) 	|
| --- 15:30 ---<br>Nachmittags<br>pause 	|                	|                                                                  	|                                                                                                                	|

Generelle Info-Slots sind für den gesamten Tag gespeichert, Slots in der Chronologie beziehen sich auf bestimmte Tageszeiten oder eine Uhrzeit.

Die Tagesabläufe werden an einem normalen Arbeitstag nur ausgewählt, nicht neu definiert. Dies ist ein expliziter Setup Step. Jeder Slot im Template ist entweder **fest vorbelegt** oder als **täglich abzufragen** markiert.

Jeder Slot in einem Tagesablauf kann mit Items verschiedenen Typus besetzt sein.

Diese können sehr verschieden sein:

- **einfache Symbolslots** (z.B. Mittagessen / Mittagspause)

    hier wird ein einzelnes vorgefertigtes Symbol aufgesteckt (entweder fest im Template hinterlegt oder täglich im Flow ausgewählt)

- **Aktivitäten-Zuordnung** (z.B. Nachmittagsaktivität)

    hier nimmt man eine Zuordnung zwischen anwesenden Klienten, anwesenden Kollegen und zusammen durchgeführten Aktivitäten vor. Es entstehen Gruppen, die zusammen etwas unternehmen

- **Aktivitäten-Zuordnung mit Alternative**

    äquivalent zu oben, mit einer zusätzlichen Alternative bei Regen, etc. Primäraktivität und Alternative werden auf dem Display **nebeneinander** dargestellt, sodass kein manuelles Umschalten im Tagesverlauf nötig ist.

- **Dienst-Zuweisung** (z.B. Küchendienst)

    zumeist generelle Planinfo: In diesem Feld wird ein Klient einem Dienst zugewiesen. Für den Mitarbeiter ergeben sich hier Erleichterungen wie eine automatische Fälligkeitsabfrage und Dokumentation, wer zuletzt für welchen Dienst eingeteilt war.

Je nachdem, wie der gewählte Tagesablauf im Setup ausstaffiert wurde, gestaltet sich dann auch der für den Mitarbeiter sichtbare Planungs-Flow: Informationen über den Tag werden in möglichst wenig redundanter Weise abgefragt.

Skizzenhaft könnte ein Planungs-Flow folgendermaßen aussehen:

1. Klick auf "Heute planen" im Hauptmenü.
2. Welche Klienten und Mitarbeiter sind heute überhaupt anwesend?
    - Mit Bilderübersicht abwesende Personen abwählen
3. Welcher Tagesablauf wird heute genutzt?
    - Wie beschrieben: Tagesabläufe werden hier nicht definiert, nur ausgewählt.
4. Haupt-Chronologie:
    1. Welches Mittagessen gibt es heute?
    2. Aktivitäts-Zuordnung Nachmittagsaktivität:
        - Es werden automatisch Gruppen für jeden anwesenden Mitarbeiter gebildet.
        - Anschließend kann man auf Drag-Drop Basis Klienten den Mitarbeitern zuordnen.
        - Ein Klient kann in mehreren Gruppen sein und wird dann auf den Displays in jeder dieser Gruppen angezeigt.
        - Zieht man einen Mitarbeiter in die Gruppe eines anderen Mitarbeiters, verschmelzen beide zu einer gemeinsam geleiteten Gruppe (die leere Gruppe des gezogenen Mitarbeiters verschwindet).
    3. Wenn die Aktivitäts-Zuordnung einen Alternativ-Slot hat: Die Alternative wird pro Gruppe gewählt und später zusammen mit der Hauptaktivität angezeigt.
5. Besondere Termine - Chronologie:
    - Einmalige Tageseinträge mit Klient(en), Uhrzeit, Symbol aus dem Symbolpool sowie optionalem kurzem Textlabel eintragen (wiederkehrende Serientermine sind im Prototyp noch nicht erforderlich).
    - Diese werden an passender Stelle angezeigt (beim Gesamtplan unter dem Bild des Klienten mit Uhrzeit, bei Einzelplan auf dem Zeitstrahl des Klienten an der richtigen Stelle).
6. Dienst-Zuordnung Küchendienst:
    - Dienste können automatisch zugeordnet werden (Zufall, längste Zeit seit letztem Einsatz, etc.) anhand der gespeicherten Historie.
    - Ansonsten Klient(en) zum Dienst mit Drag-Drop zuordnen, um automatisch zugewiesene Vorschläge manuell überschreiben.

## Anpassungen im Tagesverlauf & Override-Modus

- **Planungs-Flow erneut anpassen:** Mitarbeiter können die bereits ausgefüllten Planungs-Screens für den heutigen Tag jederzeit erneut öffnen und anpassen. Beim Speichern werden die Displays automatisch neu gerendert.
- **Override-Modus (2D-Canvas pro Display):** Für spontane Ausnahmen gibt es einen Override-Modus pro generiertem Display. Damit kann ein Mitarbeiter die Ansicht eines bestimmten Displays (nur für heute) frei als 2D-Board bearbeiten – Symbole und Personen verschieben, hinzufügen oder löschen –, ohne das Template oder andere Displays zu verändern.
- **Hinweis bei Re-Generierung:** Wird der zentrale Planungs-Flow nach einem manuellen Override erneut durchlaufen und neu gerendert, werden die freien 2D-Overrides dieses Displays zurückgesetzt.

## Symbolsystem & Bibliotheken

Spezifisch können immer da, wo es eine Aktivität / Therapie / anderes Symbol bedarf, mit Klick auf ein "Hinzufügen" Symbol (welches ebenso als Platzhalter agiert) über ein Symbolauswahl-Interface passende Symbole ausgewählt werden.

- **Quellen:** Eine mitgelieferte Standard-Piktogrammbibliothek kombiniert mit eigenen hochgeladenen Bildern/Fotos (z. B. für Personen oder lokale Orte).
- **Metadaten & Struktur:** Symbolbibliotheken sind mehr als einfache `Bild → Text`-Zuordnungen; sie unterstützen Kategorien/Pools (z. B. Mahlzeiten, Aktivitäten, Therapien, Personen), Tags, Synonyme und weitere benutzerdefinierte Eigenschaften.
- **Austauschbarkeit:** Bibliotheken müssen sich einfach austauschen, hinzufügen und erweitern lassen.

## Technische Architektur & Prototyp-Scope

- **Plattform:** Web-Applikation (Browser-basiert für Admin-Oberfläche und Plan-Displays im Kiosk-Modus).
- **Netzwerk / Betrieb:** Muss vollständig **air-gapped innerhalb eines lokalen Netzwerks (LAN)** ohne Cloud-Abhängigkeit lauffähig sein.
- **Topologie (Prototyp):** `1 Server → 1 Wohngruppe → 1 Admin → X Displays`.
- **Authentifizierung & Display-Pairing:** Auth-Konzept und ein sicheres Pairing zwischen Admin und Displays werden später final entschieden; im Prototyp genügt ein Platzhalter-Auth-Mechanismus sowie der direkte Aufruf einer dedizierten Display-URL im Browser.
- **Lokale Entwicklungsumgebung:** Die gesamte lokale Entwicklung (Abhängigkeiten, Builds, Server, Tests) findet ausschließlich innerhalb von **DDEV** statt.
