# Kurztrip

Eine kleine Web-App für das iPhone, die einen geplanten Kurztrip Tag für Tag zeigt.
Programmpunkte können bis zu einem festgelegten Zeitpunkt verborgen oder nur
geheimnisvoll angedeutet werden.

**Dieses Repository enthält nur den Code.** Alle Reisedaten (Orte, Zeiten, Bilder)
liegen ausschließlich lokal auf dem iPhone und werden per Export/Import-Datei
zwischen Geräten übertragen.

## Auf dem iPhone installieren

1. Die App-Adresse in **Safari** öffnen.
2. Auf **Teilen** tippen und **„Zum Home-Bildschirm“** wählen.
3. Die App immer über das Symbol auf dem Home-Bildschirm öffnen. Nur dort bleiben die Daten dauerhaft gespeichert.

## Anhänge und Packliste

- Im Bearbeitungsmodus kann jeder Programmpunkt Dateien wie Tickets (PDF, Bilder, …) bekommen. Bei „geheimnisvoll“
  sind sie erst nach der Enthüllung sichtbar. In der Ansicht öffnen sie sich mit einem Tipp, über „Teilen“ lassen sie
  sich z. B. in Dateien oder Wallet sichern.
- Der Tab **Packliste** ist für beide da und braucht keinen Code: Dinge nach Kategorie hinzufügen, abhaken,
  Vorschläge laden. Anhänge und Packliste werden mit exportiert.

## Anderer Titel für Geheimnisse

Bei einem geheimnisvollen Programmpunkt kannst du im Bearbeitungsmodus „Anderen Titel zeigen, solange es geheim ist“ anhaken und einen Ersatztitel eingeben. Bis zur Enthüllung erscheint dann dieser Titel, danach der echte. Ohne Haken wird wie bisher der echte Titel gezeigt.

## Geschenk-Enthüllung

Beim ersten Öffnen mit Reisedaten erscheint ein Geschenk: dreimal antippen, dann das Reiseticket freirubbeln.
Unter ⚙︎ → „Geschenk-Enthüllung abspielen“ lässt sie sich erneut zeigen. Ob sie schon gezeigt wurde,
merkt sich jedes iPhone selbst (wird nicht exportiert).

## Mehrere Trips

Die App kann mehrere Trips nebeneinander verwalten. Unter **Einstellungen → Meine Trips** siehst du alle Trips auf diesem iPhone, kannst zwischen ihnen wechseln, einen neuen anlegen oder einen löschen. Sobald es mehr als einen Trip gibt, erscheint auf der Startseite oben ein Knopf zum Wechseln.

- Jeder Trip hat eigene Tage, Bilder, Anhänge, eine eigene Packliste, einen eigenen Bearbeitungscode und eine eigene Geschenk-Enthüllung.
- „Diesen Trip exportieren" speichert nur den gerade geöffneten Trip.
- Beim Importieren wird erkannt, ob es den Trip schon gibt. Dann kannst du ihn aktualisieren oder als zusätzlichen Trip hinzufügen. Andere Trips bleiben immer unverändert.
- Löschen entfernt nur den gewählten Trip.

## Daten auf ein anderes iPhone übertragen

1. In der App oben rechts auf ⚙︎ tippen und **Diesen Trip exportieren** wählen.
2. Die Datei per AirDrop oder Nachricht schicken bzw. in „Dateien“ sichern.
3. Auf dem anderen iPhone in der App unter ⚙︎ **Trip-Datei importieren** wählen und die Datei auswählen.

Gibt es den Trip dort schon, fragt die App, ob er aktualisiert oder zusätzlich angelegt werden soll. Andere Trips auf dem Zielgerät bleiben unberührt.

## Reise bearbeiten

1. In der App oben rechts auf ⚙︎ tippen und **Bearbeitungsmodus öffnen** wählen.
2. Beim ersten Mal einen Code festlegen, danach den Code eingeben. Der Code wird beim Export mitgenommen.
3. Tage und Programmpunkte anlegen. Programmpunkte am Griff ☰ ziehen, um sie umzusortieren.
   Bilder am Griff ⠿ unten links am Bild ziehen. Das erste Bild ist das Titelbild.
   Unter **Bild des Tages** bekommt ein Tag ein eigenes Bild für die Übersicht. Ohne eigenes Bild wird das erste sichtbare Bild eines Programmpunkts genommen.
4. Für jeden Programmpunkt die **Sichtbarkeit** festlegen:
   - *Sofort sichtbar*
   - *Geheimnisvoll*: bis zum Enthüllungszeitpunkt sind nur Titel, Uhrzeit und eine optionale Andeutung zu sehen,
     das erste Bild erscheint stark verschwommen. Ort, Beschreibung und Bilder kommen erst mit der Enthüllung.
5. Mit **Beenden** den Modus wieder sperren. Dann am besten **Exportieren** und die Datei aufs andere iPhone schicken.

Alles wird sofort gespeichert.

## Technik

- Reines HTML, CSS und JavaScript ohne Build-Schritt, gehostet über GitHub Pages
- Daten in IndexedDB, Offline-Betrieb über einen Service Worker
- Freischalt-Logik: jeder Programmpunkt hat optional einen Enthüllungszeitpunkt (`revealAt`), davor ist er geheimnisvoll

Lokal testen: `python3 -m http.server` im Projektordner und `http://localhost:8000` öffnen.
