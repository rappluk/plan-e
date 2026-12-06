# Plan E - ein Tagesablaufsplan für Menschen mit Behinderungen und ihre Wohneinrichtungen

## Was ist Plan E?

Es handelt sich um einen digitalisierten Tagesplan, der zur Verwendung in Wohneinrichtungen von Menschen mit geistigen Behinderungen wie Autismus, Down-Syndrom oder anderen Behinderungsbildern dient.

Der Plan selbst orientiert sich an den schon aktuell im analogen Format genutzten Magnettafeln oder Klett-Systemen (bestehende Modelle wie das TEACCH-Konzept werden aktuell verwendet).

Für die Mitarbeiter, die den Plan "stecken", gibt es eine Verwaltungsoberfläche, über die sich der Tag zentralisiert planen lässt. Wenn die Mitarbeiter dies durchgeführt haben, wird der Tagesplan automatisiert und parametrisiert auf einzelne "Plan-Displays" ausgespielt.

Dort gibt es in der ersten Version (v1) eine **strikt schreibgeschützte Ansicht**; die gesamte Planung findet in der Mitarbeiter-Verwaltungsoberfläche statt (wobei Klientenbeteiligung in Form von Wählen einzelner Tagesordnungspunkte oder spielerischem "Selbst stecken" aus vordefinierten Pools in Zukunft denkbar wäre). Jedes registrierte **Plan-Display** besitzt dabei direkt seine eigene konfigurierte **Display-Ansicht** inkl. Layout, Detailgrad/Einzelschritte, optionalem Ziel-Klienten und individueller **Anzeigesprache** (`de`, `en`, `tr`, `uk`, `ru`, `pl`, `fr` plus freier Sprachcode-Fallback für importierte Bibliotheken) – und passt sich automatisch an den jeweils beim täglichen Planen ausgewählten *Tagesablauf* (z. B. *Basis-Tagesplan* oder *Wochenende*) an. Optional kann ein Tagesablauf zusätzlich vorlagenspezifische Spezial-Ansichten (z. B. festgepinnter Slot oder gezielte Slot-Auswahl für ein Küchen-Tablet) definieren:
- **Speisesaal-Gruppenansicht (TV / Querformat 16:9):** Kompakt und ohne Scrollen auf einen Wandfernseher zugeschnitten – zeigt ganztags gültige Symbole (`Tagesinfo`) und Dienste in der Seitenleiste sowie ein intelligentes 2-Slot-Fenster (**„Jetzt“ & „Als Nächstes“**) der Haupt-Chronologie (während des letzten Slots nur noch „Jetzt“, in Pausen/Lücken die nächsten beiden Punkte, nach Tagesende ein ruhiger *„Tag abgeschlossen / Feierabend“*-Zustand; relevante dazwischenliegende Besondere Termine erscheinen als kompakter Hinweisstreifen, ohne Haupt-Slots zu verdrängen).
- **Klienten-Zimmeransicht (Tablet / Hochformat):** Auf einen bestimmten Klienten parametrisierte Hochformat-Ansicht für ein Wand-Tablet (Porträt und Name des Klienten in der Kopfzeile, kompakte Info-Leiste mit allgemeinen Tagesinfos und ausschließlich den eigenen Diensten als *„Dein Dienst“*, persönlicher Ganztages-Zeitstrahl mit ausschließlich den eigenen Aktivitätsgruppen inkl. Begleitung und Mitbewohnern ohne Selbst-Dopplung, zeitlich eingemischten Klienten-Sub-Chronologien, neutralem *„Freie Zeit“*-Platzhalter bei unbelegten Aktivitäts-Slots, dezent gedimmten/kompakten vergangenen Slots, ruhigem *„Heute abwesend“*-Screen bei Abwesenheit sowie optionalen detaillierten Einzelschritten).
- **Fokus-Detailansicht (`current_item_focus`) & Bereichs-Ansichten (`custom_sections`):** Eine extragroße Detailansicht für den aktuellen bzw. nächsten (oder fest angepinnten) Programmpunkt inkl. großer Einzelschritte und optionalem Klienten-Filter – ideal für einen Aktivitätsraum – sowie frei kombinierbare Bereichs-/Slot-Ansichten (z. B. nur *Mittagessen* + *Küchendienst*). Außerdem lässt sich die **Anzeigesprache pro Display** individuell einstellen, völlig unabhängig von der deutschen Verwaltungsoberfläche.
- **Strikt ohne Scrollbalken und Überlauf:** Alle schreibgeschützten Plan-Displays (Speisesaal-TV, Klienten-Tablet, Fokus-Detailansicht und Bereichs-Ansichten) sind fest auf den jeweiligen Bildschirm-Viewport gesperrt und skalieren ihren Inhalt bei Bedarf automatisch herunter, sodass auf Fernsehern und Wand-Tablets niemals Scrollbalken entstehen oder Inhalte abgeschnitten werden.

Zentrales Augenmerk dieser Software ist die Benutzerfreundlichkeit und Barrierefreiheit, sowohl für den "Endkunden", also den Klienten, als auch für den Softwarenutzer, den Mitarbeiter. Die Nutzung des Plans soll durch einen **nicht-technischen UI/UX-Flow** mit großen, selbsterklärenden Funktionskacheln auf der Startseite (hinter denen alle Arbeitsbereiche liegen), intuitive Nutzungsschemata, echten Effizienzgewinn durch automatisierte Abläufe, eine niedrige Hemmschwelle zur Verwendung sowie eine große Arbeitserleichterung für die Mitarbeiter bieten.

Auf den Plan-Displays wie auch in der Verwaltungsoberfläche stehen **Bilder, Piktogramme und Personenporträts visuell klar im Vordergrund** (große Proportionen im Verhältnis zum Text). Auf den Displays werden zudem TEACCH-orientierte Barrierefreiheitsmerkmale im Design berücksichtigt (auch wenn im Prototyp noch nicht jedes Detail perfekt ausgebaut sein muss):
- Kontrastreiches Layout mit großen Symbolen und klaren Zeit-/Reihenfolge-Markierungen
- Visueller "Jetzt"-Indikator (Hervorhebung des aktuellen Zeitpunkts/Slots sowie Ausgrauen oder Ausblenden vergangener Punkte)
- Farbcodierung nach Wochentag (Display-Kopfzeile) sowie **strikt reservierte Rahmenfarben und -formen für den Personentyp** (Mitarbeiter vs. Klient, statt zufälliger Personenfarben)
- Optionale Sprachausgabe (Text-to-Speech) für zukünftige Touch-Interaktionen

### Strikte Trennung von Mitarbeitern und Klienten

Mitarbeiter und Klienten werden in der gesamten Oberfläche konsequent getrennt dargestellt und verwaltet:
- **Getrennte Erstellungsmasken:** Mitarbeiter und Klienten werden über eigene Masken angelegt und gepflegt.
- **Visuelle Unterscheidbarkeit:** Rahmenfarbe und -form sind fest für den Personentyp reserviert (Mitarbeiter in grünem, abgerundetem Quadrat-Rahmen; Klienten in blauem, rundem Rahmen) – niemals zufällig pro Person vergeben. Personen-Kacheln zeigen ausschließlich das Porträt/Initialen und den Namen, ohne zusätzliche Rollen-, Funktions- oder Zimmer-Untertitel oder Badges. Auf den schreibgeschützten Plan-Displays werden Aktivitätsgruppen eines Slots **nebeneinander in einer horizontalen Reihe** dargestellt; jede Gruppenkarte folgt einem klaren, zentrierten **3-Zeilen-Aufbau** ohne überflüssige Text-Überschriften (wie *„Begleitung“* oder *„Teilnehmer“*) und ohne innere Farbcontainer: **1. Zeile oben: Mitarbeiter**, **2. Zeile Mitte: kompakte Aktivitätssymbol-Kachel(n)**, **3. Zeile unten: Klienten** (samt etwaiger überlappender Einzeltermine direkt unter dem jeweiligen Klienten).
- **Getrennte Pools & Ablagefelder:** Bei der Anwesenheitsabfrage erscheinen Mitarbeiter und Klienten stets in eigenen Pools; beim Plan-Stecken gibt es oben einen eigenen Klienten-Pool zum Ziehen, während anwesende Mitarbeiter direkt in die `n` vorbefüllten nebeneinanderstehenden Gruppen gesteckt werden (und per Drag & Drop oder über eine visuelle Plus-Karte zusätzlich mehreren Gruppen zugeordnet werden können). Auf jeder Personen-Zuordnungskarte gibt es oben ein eigenes Feld für Mitarbeiter (Begleitung) und darunter ein eigenes Feld für Klienten (Teilnehmer), jeweils mit einer direkten Plus-Karte zum Hinzufügen weiterer Personen. Beim Ziehen per Drag & Drop kann eine Person überall auf der gesamten Gruppenkarte abgelegt werden (sie landet automatisch im passenden grünen bzw. blauen Bereich) oder auf die rechte `+`-Fläche gezogen werden, um automatisch eine neue Gruppe mit dieser Person zu erstellen.
- **Geplante Medienerweiterung (Foto-Upload):** Für Personenfotos (z. B. direkt mit dem Tablet aufgenommen) ist als zukünftige Erweiterung ein interaktiver quadratischer Gesichtszuschnitt (Pan/Zoom) inkl. automatischer Verkleinerung auf `512×512` vorgesehen.

## Wie funktioniert das "Stecken" eines Tages konkret?

Der Mitarbeiter ordnet *nicht* den kompletten Tag frei an, sondern bedient sich eines der vordefinierten "Tagesabläufe" (Templates).

Ein Tagesablauf definiert feste Bereiche (z. B. Chronologie, Plan-Infos, Besondere Termine sowie optionale Sub-Chronologien) sowie die zugehörigen Display-Views:

| Chronologie                           	| Plan-Infos     	| Besondere Termine (Chronologie)                                  	| Weitere                                                                                                        	|
|---------------------------------------	|----------------	|------------------------------------------------------------------	|----------------------------------------------------------------------------------------------------------------	|
| --- 12:00 ---<br>Mittagessen          	| Küchendienst   	| Täglich benutzerdefiniert, z.B.<br>14:00 Klient A Physiotherapie 	| ....                                                                                                           	|
| --- 14:00 ---<br>Nachmittagsaktivität 	| Mittagsgericht 	| 15:00 Klient Z von Vater abgeholt                                	| könnte weitere Chronologie sein (für anderen Klienten mit krass abweichendem Tagesablauf, oder Subchronologie) 	|
| --- 15:30 ---<br>Nachmittags<br>pause 	|                	|                                                                  	|                                                                                                                	|

Generelle Info-Slots sind für den gesamten Tag gespeichert, Slots in der Chronologie beziehen sich auf bestimmte Tageszeiten oder eine Uhrzeit.

Die Tagesabläufe werden an einem normalen Arbeitstag nur ausgewählt, nicht neu definiert. Dies ist ein expliziter Setup Step. Jeder Slot im Template ist entweder **fest vorbelegt** (`fixed`, im täglichen Planungs-Flow übersprungen, z. B. festes Frühstück und feste Tee-Zeit) oder als **täglich abzufragen** (`prompt_daily`) markiert.

Darüber hinaus kann jeder Chronologie-Slot optionale, fest im Template verschachtelte **detaillierte Einzelschritte (`subSteps`)** enthalten (z. B. beim *Mittagessen* die Abfolge *Hände waschen → Tisch decken → Beten → 10 Minuten essen*). Diese Einzelschritte existieren ausschließlich innerhalb ihres Eltern-Slots (nie als eigenständige Zeitstrahl-Slots). Welche Displays diese Detailtiefe sehen, steuert eine dreistufige Vererbung (**View-Standard** → **Display-Überschreibung** → optionales **Klienten-Targeting** pro Einzelschritt). Sind Einzelschritte auf einem Display aktiv, **ersetzen sie die primäre Symbolkarte des Eltern-Slots vollständig**; bei Mahlzeiten werden die tagesaktuellen Speise-Icons direkt an den Essens-Einzelschritt (bzw. unmittelbar neben die Schritt-Leiste) angehängt.

Jeder Slot in einem Tagesablauf kann mit Items verschiedenen Typus besetzt sein.

Diese können sehr verschieden sein:

- **einfache Symbolslots** (z.B. Pause / allgemeine Info)

    hier wird ein einzelnes vorgefertigtes Symbol aufgesteckt (entweder fest im Template hinterlegt oder täglich im Flow ausgewählt)

- **Mahlzeiten-Karten (`meal`)** (z.B. Frühstück, Mittagessen, Tee-Zeit)

    verknüpft **keine** Personen mit einem Symbol, sondern besteht aus einem **immer fest gesetzten Mahlzeiten-Symbol** (*Frühstück*, *Mittagessen*, *Tee-Zeit*, etc.) sowie **`0..N` optionalen Speise-/Getränke-Icons bzw. Einträgen** für das tatsächlich servierte Essen

- **Aktivitäten-Zuordnung** (z.B. Nachmittagsaktivität)

    hier nimmt man eine Zuordnung zwischen anwesenden Klienten, anwesenden Kollegen und zusammen durchgeführten Aktivitäten vor. Es entstehen Gruppen, die zusammen etwas unternehmen

- **Aktivitäten-Zuordnung mit Alternative**

    äquivalent zu oben, mit einer zusätzlichen Alternative bei Regen, etc. Primäraktivität und Alternative werden auf dem Display als zwei kompakte Symbolkacheln mit einem kleinen Regenwolken-Icon dazwischen **nebeneinander** in der mittleren Aktivitätszeile dargestellt, sodass kein manuelles Umschalten im Tagesverlauf nötig ist.

- **Dienst-Zuweisung** (z.B. Küchendienst)

    zumeist generelle Planinfo: In diesem Feld wird ein Klient einem Dienst zugewiesen. Für den Mitarbeiter ergeben sich hier Erleichterungen wie eine automatische Fälligkeitsabfrage und Dokumentation, wer zuletzt für welchen Dienst eingeteilt war.

Je nachdem, wie der gewählte Tagesablauf im Setup ausstaffiert wurde, gestaltet sich dann auch der für den Mitarbeiter sichtbare Planungs-Flow: Informationen über den Tag werden in möglichst wenig redundanter Weise **Schritt für Schritt** abgefragt. Jeder als `prompt_daily` markierte Chronologie-, Sub-Chronologie- und Plan-Info-Slot bekommt dafür eine eigene fokussierte Seite (bei Mahlzeiten oder reinen Symbol-Slots werden keine Personen-Pools eingeblendet), abgeschlossen durch eine Übersichts- und Freigabeseite (**Prüfen & Ausspielen**). Oben links führt ein Home-Symbol zurück zur Startseite (wurden bereits Planungsschritte vorgenommen oder geändert, fragt ein hervorgehobenes Popup, ob der Fortschritt als Entwurf bzw. Änderung gespeichert oder verworfen werden soll), daneben zeigt die Kopfzeile kompakt den aktuellen Abschnitt samt Schritt-Auswahlmenü (Dropdown) für schnelle Rücksprünge und direkte Anpassungen.

Skizzenhaft gestaltet sich der Planungs-Flow folgendermaßen:

1. Klick auf „Heute planen“ im Hauptmenü.
2. **Anwesenheit:** Welche Klienten und Mitarbeiter sind heute überhaupt anwesend? (Getrennte Bilderübersicht; abwesende Personen abwählen)
3. **Tagesablauf** *(falls mehrere Templates angelegt sind)*: Welcher Tagesablauf wird heute genutzt? (Tagesabläufe werden hier nicht definiert, nur ausgewählt.)
4. **Besondere Termine** *(falls im Template aktiviert)*: Die Hauptansicht zeigt übersichtlich die Liste der bereits eingetragenen Termine (jede Terminkarte ist vollständig zum Bearbeiten anklickbar, flankiert von einem großen externen Löschen-Button) sowie einen großen **„Neuen besonderen Termin hinzufügen“**-Button; das Hinzufügen und Bearbeiten der Termindetails geschieht fokussiert in einem bis zu 90 % bildschirmfüllenden Overlay-Popup. Ohne Vorauswahl eines Symbols startet die Auswahl auf einem klaren Platzhalter (geöffnet wird der Symbolpicker direkt in der Kategorie *Termine* mit passenden Piktogrammen wie *Abgeholt*, *Nachmittagsschule*, *Arzttermin*, *Besuch*, *Logopädie*, *Friseur* sowie *Physiotherapie*); direkt neben dem Symbol wird zwischen **„Bestimmter Zeitraum“** (*Beginn* & optionales *Ende*) und **„Beendet den Tag für Klienten“** (*Zeitpunkt*, ab dem der Klient in den folgenden Aktivitäts-Pools ausgegraut und nicht zuordenbar mit einem roten Hinweis-Badge erscheint – ein Klick auf ein solches Porträt öffnet zunächst ein Hinweis-Popup mit dem Grund der Sperre und einem Button zum Ändern oder Löschen des blockierenden Termins – und auf den Displays ab dieser Uhrzeit ausgeblendet wird) gewählt, unterstützt durch 5-Minuten-Schritte bei mobilen Zeitwählern und ohne separates Notizfeld (wiederkehrende Serientermine sind im Prototyp noch nicht erforderlich).
   - Diese werden **direkt in die Haupt-Chronologie integriert** dargestellt:
     - **Teilweise überlappend mit einem Chronologie-Slot:**
       - *Gruppenansicht:* Termin-Icon und Uhrzeit darunter direkt unter dem Porträt des jeweiligen Klienten in seiner Aktivitätsgruppe (z. B. `14:45–14:55 Zähneputzen` während `14:00–16:00 Nachmittags-Angebot`).
       - *Klienten-Einzelansicht (3 zeitliche Formen):*
         - **Innere Überschneidung** (Termin liegt komplett innerhalb eines Slots, z. B. `14:45–14:55` in `14:00–16:00`): Wird neben dem zeitlich passenden Symbol/Bereich dieses Slots dargestellt.
         - **Rand-Überschneidung (davor oder danach)** (Termin ragt von vor dem Start oder bis nach dem Ende in den Slot hinein, z. B. `13:30–14:15 Therapie` bei `14:00–16:00 Nachmittags-Angebot`): Der Termin erscheint direkt **vor** bzw. **nach** dem betroffenen Slot, und die auf dem Einzel-Display angezeigte Start- bzw. Endzeit des Slots wird entsprechend verschoben (`14:15–16:00`).
     - **Den gesamten Zeitraum eines Slots abdeckend oder länger** (z. B. `10:00–12:00 Physiotherapie`): Als eigene Karte ohne Mitarbeiter direkt innerhalb des entsprechenden Chronologie-Slots.
     - **Zwischen zwei Slots liegend:** Direkt in der chronologischen Lücke zwischen den angrenzenden Chronologie-Punkten (auf der kompakten Speisesaal-TV-Ansicht als unaufdringlicher Hinweisstreifen beim passenden Zeitfenster, ohne Hauptslots aus dem „Jetzt & Als Nächstes“-Fenster zu verdrängen).
5. **Chronologie & Plan-Infos — Schritt für Schritt (ein eigener Screen pro `prompt_daily`-Slot):**
   - **Tagesweise anpassbare Einzelschritte (`subSteps`):** Besitzt ein Slot im Template verschachtelte Einzelschritte, erscheint auf seiner Wizard-Seite ein standardmäßig eingeklappter Bereich **„Einzelschritte anpassen“** (an normalen Arbeitstagen sind also `0` Extra-Klicks nötig). Bei Bedarf können Mitarbeiter dort für heute einzelne Schritte ein-/ausschalten, Bezeichnungen/Dauerhinweise anpassen, Symbole tauschen oder einen temporären Zwischenschritt ergänzen.
   - **Mahlzeiten-Slot** (z. B. Frühstück, Mittagessen, Tee-Zeit): Festes Mahlzeiten-Symbol + optionale Speise-/Getränke-Icons (ohne Personen-Pools).
   - **Einfacher Symbolslot** (z. B. Pause / Tagesinfo): Einzelnes Symbol + optionale kurze Notiz (ohne Personen-Pools).
   - **Aktivitäts- / Symbol-Personen-Zuordnung** (z. B. Vormittags- oder Nachmittagsangebot): Bei Aktivitäts-Slots (`symbol_person_assoc`, `activity_group`, `activity_group_alt`) werden automatisch `n` Gruppen nebeneinander vorbefüllt – für jeden der `n` anwesenden Mitarbeiter eine (synchronisiert mit der Anwesenheit in Schritt 1), sodass keine separate Mitarbeiter-Leiste nötig ist; sowohl Klienten als auch Mitarbeiter können in mehreren Gruppen sein (zieht man einen zugewiesenen Mitarbeiter oder Klienten per Drag & Drop irgendwo auf die Container-Fläche einer anderen Gruppe, wird er automatisch in das passende grüne Mitarbeiter- bzw. blaue Klienten-Feld der Zielgruppe verschoben und aus der Ausgangsgruppe entfernt; zieht man eine Person auf die rechte `+`-Fläche neben den Gruppen, wird automatisch eine neue Gruppe mit dieser Person angelegt; zieht man eine zugewiesene Person auf einen währenddessen am unteren Bildschirmrand eingeblendeten Papierkorb-Bereich, wird sie direkt aus der Gruppe entfernt – zusätzlich zu den bestehenden Entfernen-Buttons; wird die Ausgangsgruppe dadurch völlig leer – ohne Symbol, Klienten, Notiz oder Mitarbeiter –, wird sie direkt entfernt, sofern mindestens eine Gruppe erhalten bleibt, andernfalls bleibt sie ohne diese Person erhalten; über die `+`-Karte innerhalb einer Gruppe lässt sich ein Mitarbeiter zusätzlich mehreren Gruppen zuordnen, ohne ihn aus bestehenden Gruppen zu entfernen; ungenutzte leere Gruppen können auch manuell entfernt werden oder werden beim Veröffentlichen automatisch verworfen). Klienten mit ganztägig überlappendem Besonderen Termin erhalten im Aktivitäts-Pool ein direkt über dem Porträt liegendes **„Verplant“**-Overlay mit Uhrzeit und Aktivitätsnamen (ohne „Nicht zugeordnet“-Warnung); teilweise überlappende Termine erscheinen als kompaktes Hinweis-Badge. Bei einem Alternativ-Slot (`activity_group_alt`) wird zusätzlich die Regen-/Alternative gewählt und später neben der Hauptaktivität angezeigt.
   - **Dienst-Zuordnung** (z. B. Küchendienst im Plan-Info-Bereich, gepflegt über die eigene Kachel **Dienste** `/admin/duties` mit Kapazität `>= 1`, ausgenommenen Klienten und Historie): Beim Öffnen eines noch leeren Dienst-Schritts wird automatisch der Vorschlag „Am längsten her“ vorausgefüllt (mit Ein-Klick-Alternativen „Am längsten her“ / „Zufällig“ sowie manuellem Drag & Drop inkl. deutlich markierter Ausnahme-Überschreibung); sowohl im Pool als auch unter zugewiesenen Klienten zeigt eine kompakte Pill ein Uhren-Symbol samt ausgeschriebenem Kurzdatum der letzten Einteilung (z. B. `11. Nov.` statt `11.11.` bzw. `Noch nie`), und auf jeder Klientenkarte, die „am längsten her“ ist, erscheint zudem eine kleine Icon-Bubble in der oberen Ecke.
6. **Prüfen & Ausspielen:** Kompakte Zusammenfassung der Anwesenheit und aller Slots mit Direkt-Sprüngen („Ändern“) in jeden Schritt vor der endgültigen Live-Freigabe auf die Displays – inklusive einer über einen Button einblendbaren **Display-Vorschau** (standardmäßig geschlossen), die den Entwurf vorab für jedes Display samt Uhrzeit-Simulation zeigt.

## Anpassungen im Tagesverlauf & Override-Modus

- **Planungs-Flow erneut anpassen:** Mitarbeiter können die bereits ausgefüllten Planungs-Screens für den heutigen Tag jederzeit erneut öffnen und anpassen. Wenn für heute bereits ein Plan existiert, öffnet ein Klick auf die Startseiten-Kachel direkt die Übersichts- und Freigabeseite (**Prüfen & Ausspielen**) am Ende des Flows, von der aus einzelne Schritte gezielt durch Klick/Tipp auf die jeweilige Bereichskarte (sowie deren „Ändern“-Button) oder über das Schritt-Menü bearbeitet werden können; bei einem Sprung aus der Übersicht blendet die Detailseite Vor-/Zurück-Buttons aus und zeigt stattdessen einen einzelnen „Speichern & zurück zur Übersicht“-Button. Beim Speichern werden die Displays automatisch neu gerendert.
- **Heutigen Plan zurücksetzen:** Über die Startseite (`/admin`) kann ein bereits veröffentlichter Tagesplan für heute per Button mit Bestätigung (`DELETE /api/plans/:date`) vollständig zurückgesetzt werden. Alle offenen Displays fallen sofort wieder live in den „Noch nicht geplant"-Zustand zurück.
- **Override-Modus (2D-Canvas pro Display):** Für spontane Ausnahmen gibt es einen Override-Modus pro generiertem Display. Damit kann ein Mitarbeiter die Ansicht eines bestimmten Displays (nur für heute) frei als 2D-Board bearbeiten – Symbole und Personen verschieben, hinzufügen oder löschen –, ohne das Template oder andere Displays zu verändern.
- **Hinweis bei Re-Generierung:** Wird der zentrale Planungs-Flow nach einem manuellen Override erneut durchlaufen und neu gerendert, werden die freien 2D-Overrides dieses Displays zurückgesetzt.

## Symbolsystem & Bibliotheken

Spezifisch können immer da, wo es eine Aktivität / Therapie / anderes Symbol bedarf, mit Klick auf ein "Hinzufügen" Symbol (welches ebenso als Platzhalter agiert) über ein Symbolauswahl-Interface passende Symbole ausgewählt werden.

- **Quellen:** Eine mitgelieferte Standard-Piktogrammbibliothek kombiniert mit eigenen hochgeladenen Bildern/Fotos (z. B. für Personen oder lokale Orte). Beim direkten Hochladen im Planungs-Flow lässt sich wählen zwischen dauerhafter Speicherung in einer Bibliothek oder einem **einmaligen Tagesbild** (*„Nur für diesen Tag“*), das zukünftige Suchen nicht überlädt.
- **Metadaten & Struktur:** Symbolbibliotheken sind mehr als einfache `Bild → Text`-Zuordnungen; sie unterstützen dynamisch erweiterbare Kategorien/Pools, Tags, Synonyme, dynamische mehrsprachige Bezeichnungen (`lang → label` für fremdsprachige Displays) sowie optionale **`conceptKey`s** (z. B. `meal:lunch`) und weitere benutzerdefinierte Eigenschaften (`customProps` im `.zip`-Manifest).
- **Austauschbarkeit & Priorisierung:** Bibliotheken lassen sich als `.zip`-Pakete (`manifest.json` + Bilder) einfach importieren, exportieren und in der **Prioritätsreihenfolge** anordnen. Über `conceptKey` ersetzt eine höher priorisierte aktive Bibliothek (z. B. ein importiertes METACOM-Set) automatisch alle passenden Vorlagen- und Auswahl-Icons ohne manuelle Nacharbeit.
- **Intelligente Symbolauswahl (Exploration & Ausbau):**
  - **Kontextabhängige Vorschläge:** Automatische Vorauswahl bzw. Priorisierung passender Symbole je nach aktivem Slot (z. B. Mahlzeiten am Mittag, Aktivitäten am Nachmittag) und Tageszeit.
  - **Nutzungshäufigkeit:** Häufig oder zuletzt in diesem Kontext gewählte Symbole erscheinen ganz oben.
  - **KI-gestützte Synonym- & Semantiksuche:** Fehlertolerante Suche und semantische Treffer (z. B. „Rausgehen“ findet „Spaziergang“), kompatibel mit dem Air-Gapped-Betrieb (z. B. lokal laufende Embeddings oder automatische Synonym-Anreicherung beim Import/Setup).

## Technische Architektur & Prototyp-Scope

- **Plattform:** Web-Applikation (Browser-basiert für Admin-Oberfläche und Plan-Displays im Kiosk-Modus).
- **Netzwerk / Betrieb:** Muss vollständig **air-gapped innerhalb eines lokalen Netzwerks (LAN)** ohne Cloud-Abhängigkeit lauffähig sein.
- **Topologie (Prototyp):** `1 Server → 1 Wohngruppe → 1 Admin → X Displays`.
- **Authentifizierung & Display-Pairing:** Auth-Konzept und ein sicheres Pairing zwischen Admin und Displays werden später final entschieden; im Prototyp genügt ein Platzhalter-Auth-Mechanismus sowie der direkte Aufruf einer dedizierten Display-URL im Browser.
- **Lokale Entwicklungsumgebung:** Die gesamte lokale Entwicklung (Abhängigkeiten, Builds, Server, Tests) findet ausschließlich innerhalb von **DDEV** statt.
