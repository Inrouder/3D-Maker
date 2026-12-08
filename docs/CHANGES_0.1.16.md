# 0.1.16 – Ausschnitt zeichnen

## Bedienung

1. Ein Objekt auswählen und unter **Geometrie → Ausschnitt zeichnen** oder in den Objekteigenschaften **Ausschnitt zeichnen** öffnen. Auf „Bereit“ warten.
2. Die gewünschte Ansicht wählen. Der Schnitt folgt den Sichtstrahlen dieser Ansicht durch die gesamte Tiefe des ausgewählten Körpers.
3. **Freihand:** Mit gedrückter linker Maustaste eine Fläche umkreisen; Loslassen schließt die Kontur und berechnet die Vorschau. **Punkte setzen:** Eckpunkte anklicken, dann den Startpunkt, **Kontur schließen** oder **Enter** wählen. **Rücktaste** entfernt den letzten Punkt.
4. Für eine Ecke die Kontur teilweise außerhalb des Modells zeichnen. Es müssen nicht alle Punkte auf Material liegen. Die Endpunkte werden verbunden; eine einzelne Linie ohne eingeschlossene Fläche genügt nicht.
5. Die Vorschau zeigt den verbleibenden Körper. Mit rechter Maustaste drehen und mit dem Rad zoomen. **Ausschnitt übernehmen** schreibt das Ergebnis. **Abbrechen/Esc** erhält das Original, **Neu zeichnen** verwirft die Vorschau. Nach dem Übernehmen funktionieren **Strg+Z/Strg+Y**.

Ein Dreieck erzeugt einen dreieckigen Durchbruch, ein Polygon über einer Außenkante entfernt nur den überdeckten Teil. Konkave Konturen sind möglich. Die Blickrichtung beim Zeichnen wird gespeichert: Drehen der fertigen Vorschau ändert den berechneten Schnitt nicht. Wegen der perspektivischen Ansicht folgen die Seiten des Schnitts den Sichtstrahlen und können sich in der Tiefe aufweiten. Vor dem Zeichnen die gewünschte Blickrichtung wählen.

## Verhalten und Grenzen

- Nur das ausgewählte Objekt wird bearbeitet. Drehung, Position, Skalierung, Farbe, Objektkennung und Gruppenzugehörigkeit bleiben erhalten. Andere Objekte bleiben unverändert.
- Die Vorschau ersetzt nur die Darstellung, nicht die gespeicherten Projektdaten. Speichern/Export vor dem Übernehmen enthält weiterhin das Original. Vorschauhilfen werden nicht exportiert.
- Der Schnitt erzeugt geschlossene Schnittflächen. Falls mehrere getrennte Reststücke entstehen, bleiben sie zunächst gemeinsam im bisherigen Objekt enthalten.
- Erforderlich ist ein geschlossenes, gültig orientiertes Volumen. Die vorhandene optionale lokale Meshbereinigung kann kleine Topologiefehler beseitigen; ihre Statistik wird angezeigt. Größere offene Ränder müssen vorab mit dem passenden Reparatur-/Verschlusswerkzeug behandelt werden.
- Selbstüberschneidende, sich selbst berührende, flächenlose oder zu lange Konturen werden mit einer Meldung abgelehnt. Kein Materialtreffer und vollständiges Entfernen des Objekts werden ebenfalls abgelehnt.
- Bis zu 2048 Konturpunkte. Exakt doppelte und kollineare Zwischenpunkte werden bereinigt; Ecken werden nicht auf eine feste Zahl von Punkten umverteilt oder geglättet.
- Ändern der Ansicht oder Fenstergröße verwirft eine noch nicht geschlossene Kontur. Ändern des Quellobjekts oder der Bereinigungsoption setzt die Vorbereitung und Vorschau zurück. Während eines Vorbereitungsfehlers ist Zeichnen gesperrt; Fehler und Wiederholungsmöglichkeit bleiben sichtbar.
- Berechnung im Worker mit lokal eingebettetem WASM, auch offline in der portablen EXE. Große Ergebnis-Geometrien der Vorschau werden als übertragbare typisierte Arrays gesendet. Neue Abhängigkeiten sind nicht erforderlich.

## Technische Umsetzung

Die normalisierte Bildschirmkontur wird auf zwei Ebenen vor und hinter der vollständigen Objekt-Boundingbox projiziert. Aus triangulierten Deckflächen und Seitenwänden entsteht ein geschlossener Schneidkörper. Die Objektmatrix wird invertiert, sodass Schnitte auch bei gedrehten und ungleichmäßig skalierten Objekten in der passenden lokalen Geometrie berechnet werden. Der Manifold-Kern subtrahiert diesen Körper; Status, Restvolumen und Materialtreffer werden geprüft. Die Volumenanzeige berücksichtigt die Welt-Skalierung.

Das Ergebnis behält seine lokalen Koordinaten und erhält aktualisierte Abmessungen; es wird nicht neu zentriert. Damit bleibt die Position auch nach dem Entfernen einer Ecke erhalten. Die bestehende Projektversion 2 und die Undo-/Redo-Snapshots werden weiterverwendet.

## Prüfungen

- 46 Geometrie-/Integrationstests: neue analytische Volumenprüfung eines dreieckigen Durchbruchs, Probe durch die gesamte Tiefe, Ecke mit Kontur außerhalb des Körpers, konkaves Polygon mit kollinearen Punkten, perspektivischer Schnitt an transformiertem Objekt, Selbstüberschneidung, fehlender Treffer, vollständige Entfernung, Kamera im Objekt und zwei getrennte geschlossene Reststücke.
- 32 Oberflächentests, davon sechs neue für das Zeichenwerkzeug: Dreieck mit Vorschau/Übernehmen/Speichern/erneutem Öffnen/Undo/Redo; Freihand-Ecke und Abbrechen; Fehler und erneutes Zeichnen; unveränderte Drehung/Skalierung und unberührtes zweites Objekt; sichtbarer Vorbereitungsfehler; Zurücksetzen nach Fenster- oder Objektänderung. Bestehende Achsen-, Großdatei-, Reparatur- und Verschlusstests bleiben enthalten.
- Der Windows-Anwendungstest zeichnet zusätzlich ein Polygon in der gebauten App und übernimmt den durchgehenden Ausschnitt über den Offline-Worker. Veröffentlichung erfolgt erst nach erfolgreichem Windows-Test.
