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

## Daten auf ein anderes iPhone übertragen

1. In der App oben rechts auf ⚙︎ tippen und **Exportieren** wählen.
2. Die Datei per AirDrop oder Nachricht schicken bzw. in „Dateien“ sichern.
3. Auf dem anderen iPhone in der App unter ⚙︎ **Importieren** wählen und die Datei auswählen.

Der Import ersetzt die Daten auf dem Zielgerät vollständig.

## Technik

- Reines HTML, CSS und JavaScript ohne Build-Schritt, gehostet über GitHub Pages
- Daten in IndexedDB, Offline-Betrieb über einen Service Worker
- Freischalt-Logik: jeder Tag und Programmpunkt hat optional einen Teaser-Zeitpunkt
  (ab dann geheimnisvoll angedeutet) und einen Freischalt-Zeitpunkt (ab dann voll sichtbar)

Lokal testen: `python3 -m http.server` im Projektordner und `http://localhost:8000` öffnen.
