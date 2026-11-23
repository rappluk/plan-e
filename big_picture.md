# Plan E - ein Tagesablaufsplan für Menschen mit Behinderungen und ihre Wohneinrichtungen

## Was ist Plan E?

Es handelt sich um einen digitalisierten Tagesplan, der zur Verwendung in Wohneinrichtungen von Menschen mit geistigen Behinderungen wie Autismus, Down-Syndrom oder anderen Behinderungsbildern dient.

Der Plan selbst orientiert sich an den schon aktuell im analogen Format genutzten Magnettafeln oder Klett-Systemen (bestehende Modelle wie das Teacch-Konzept werden aktuell verwendet).

Für die Mitarbeiter, die den Plan "stecken", gibt es eine Verwaltungsoberfläche, über die sich der Tag zentralisiert planen lässt. Wenn die Mitarbeiter dies durchgeführt haben, wird der Tagesplan automatisiert und parametrisiert auf einzelne "Plan-Displays" ausgespielt. 

Dort gibt es dann nur eine schreibgeschützte Ansicht (wobei Klientenbeteiligung in Form von Wählen einzelner Tagesordnungspunkte oder spielerischem "Selbst stecken" aus vordefinierten Pools in Zukunft denkbar wäre). Je nach Konfiguration des derzeitigen Displays kann es sich bei dieser Ansicht um verschiedene Aufbauten handeln, etwa einen Plan für die komplette Gruppe mit allen Klienten, einen speziellen Plan für einen bestimmten Klienten (aber ebenfalls aus den zentralisierten Informationen genereriert) oder anderweitige Ansichten.

Zentrales Augenmerk dieser Software ist die Benutzerfreundlichkeit und Barrierefreiheit, sowohl für den "Endkunden", also den Klienten, als auch für den Softwarenutzer, den Mitarbeiter. Die Nutzung des Plans soll sowohl durch möglichst intuitive Nutzungsschemata als auch durch echten Effizienzgewinn durch automatisierte Abläufe, eine niedrige Hemmschwelle zur Verwendung sowie eine große Arbeitserkleichterung für die Mitarbeiter bieten.

## Wie funktionert das "Stecken" eines Tages konkret?

Der Mitarbeiter ordnet *nicht* den kompletten Tag frei an, sondern bedient sich eines der vordefinierten "Tagesabläufe".

Ein Tagesablauf kann z.B. eine Chronologie und generelle Infos enthalten:
| Chronologie                           	| Plan-Infos     	| Besondere Termine (Chronologie)                                  	| Weitere                                                                                                        	|
|---------------------------------------	|----------------	|------------------------------------------------------------------	|----------------------------------------------------------------------------------------------------------------	|
| --- 12:00 ---<br>Mittagessen          	| Küchendienst   	| Täglich benutzerdefiniert, z.B.<br>14:00 Klient A Physiotherapie 	| ....                                                                                                           	|
| --- 14:00 ---<br>Nachmittagsaktivität 	| Mittagsgericht 	| 15:00 Klient Z von Vater abgeholt                                	| könnte weitere Chronologie sein (für anderen Klienten mit krass abweichendem Tagesablauf, oder Subchronologie) 	|
| --- 15:30 ---<br>Nachmittags<br>pause 	|                	|                                                                  	|                                                                                                                	|         	


Generelle Info-Slots sind für den gesamten Tag gespeichert, Slots in der Chronologie beziehen sich auf bestimmte Tageszeiten oder eine Uhrzeit.

Die Tagesabläufe werden an einem normalen Arbeitstag nur ausgewählt, nicht neu definiert. Dies ist ein expliziter Setup Step.

Jeder Slot in einem Tagesablauf kann mit Items verschiedenen Typus besetzt sein.

Diese können sehr verschieden sein:

- einfache Symbolslots (z.B. Mittagessen)

    hier wird ein einzelnes vorgefertigtes Symbol aufgesteckt

- Aktivitäten-Zuordnung (z.B. Nachmittagsaktivität)

    hier nimmt man eine Zuordnung zwischen anwesenden Klienten, anwesenden Kollegen und zusammen durchgeführten Aktivitäten vor. Es entstehen Gruppen, die zusammen etwas unternehmen

- Aktivitäten-Zuordnung mit Alternative

    equivalent zu oben, mit einer zusätzlichen Alternative bei Regen, etc.

- Dienst-Zuweisung (z.B. Küchendienst)

    zumeist genereller Planinfo: In diesem Feld wird ein Klient einem Dienst zugewiesen. Für den Mitarbeiter geben sich hier Erleichterungen wie eine automatische Fälligkeitsabfrage und Dokumentation, wer zuletzt für welchen Dienst eingeteilt war.


Je nachdem, wie der gewählte Tagesablauf im Setup ausstaffiert wurde, gestaltet sich dann auch der für den Mitarbeiter sichtbare Planungs-Flow: Informationen über den Tag werden in möglichst wenig redundanter Weise abgefragt. 

Skizzenhaft könnte ein Planungs-Flow folgendermaßen aussehen:

1. Klick auf "Heute planen" im Hauptmenü.
1. Welche Klienten und Mitarbeiter sind heute überhaupt anwesend?
    - Mit Bilderübersicht abwesende Personen abwählen
1. Welcher Tagesablauf wird heute genutzt?
    - Wie beschrieben: Tagesabläufe werden hier nicht definiert, nur ausgewählt.
1. Haupt-Chronologie:
    1. Welches Mittagessen gibt es heute?
    1. Aktivitäts-Zuordnung Nachmittagsaktivität:
        - Es werden automatisch Gruppen für jeden anwesenden Mitarbeiter gebildet.
        - Anschließend kann man auf Drag-Drop Basis Klienten den Mitarbeitern zuordnen.
        - Ein Klient kann in mehreren Gruppen sein, ebenso kann ein Mitarbeiter mit zu einem anderen Mitarbeiter in die Gruppe kommen, usw.
    1. Wenn die Aktivitäts-Zuordnung einen Alternativ-Slot hat: Die Alternative wird pro Gruppe gewählt
1. Besondere Termine - Chronologie
    1. Termine für Klienten mit Uhrzeit frei eintragen. Diese werden an passender Stelle angezeigt (beim Gesamtplan unter dem Bild des Klienten mit Uhrzeit, bei Einzelplan mit Zeitstrahl des Klienten, an der richtigen Stelle)
1. Dienst-Zuordnung Küchendient
    1. Dienste können automatisch zugeordnet werden (Zufall, längste Zeit, etc)
    1. Ansonsten Klient(en) zum Dienst mit Drag-Drop zuordnen

Spezifisch können immer da, wo es eine Aktivität / Therapie / anderes Symbol bedarf, mit Klick auf ein "Hinzufügen" Symbol (welches ebenso als Platzhalter agiert) über ein noch näher zu definierendes Interface ein Symbol ausgewählt werden.