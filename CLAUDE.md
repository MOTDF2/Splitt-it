# CLAUDE.md – splitt’it

## Kurzbeschreibung
- Gruppenkasse: Ausgaben in Gruppen erfassen, aufteilen und mit minimalen Zahlungen ausgleichen. Alle Beträge in CHF.
- Zielgerät: iPhone als Homescreen-App (PWA). Läuft auch am Computer im Browser.
- Hosting: GitHub Pages, `https://motdf2.github.io/Splitt-it/`, Branch `main`. Dateien liegen im Hauptordner des Repositorys [prüfen: aus der Adresse geschlossen].
- Daten: nur lokal im Browser (IndexedDB), kein Login, kein Server. Offline nutzbar.
- Safari und Homescreen-App haben getrennte Speicher. Daten wandern nicht zwischen Geräten, nur per JSON-Sicherung.

## Sprache und Stil
- Deutsch, Schweizer Schreibweise (ss statt ß), CHF, metrische Einheiten.
- Sachlich, direkt, Antworten in Stichpunkten.
- Bei Unsicherheit nachfragen statt raten.
- Logikfehler oder Widersprüche in einer Anforderung zuerst melden und Optionen zeigen, dann erst umsetzen.
- Nach jeder Änderung kurze Zusammenfassung: was geändert, wie getestet, was Gregi tun muss.
- Name in der Oberfläche: «splitt’it» (typografischer Apostroph). Im `<title>`: «Splitt'it — Gruppenkasse».

## Dateien
| Datei | Zweck |
|---|---|
| `index.html` | Die ganze App (HTML, CSS, JS in einer Datei, ca. 2200 Zeilen) |
| `sw.js` | Service Worker (Cache-Name `splittit-v<APP_VERSION>`) |
| `manifest.webmanifest` | PWA-Manifest (standalone, theme `#2856E8`) |
| `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` | Icons (blauer Verlauf, «s’i») |
| `CLAUDE.md` | Diese Datei |

## Pflicht bei jeder Änderung
- **Version:** `APP_VERSION` (ganze Zahl, oben im Script von `index.html`) bei jeder Auslieferung um 1 erhöhen. Sie steht als «Version N» klein und grau unten auf dem Startbildschirm.
- **Cache-Name:** In `sw.js` gleichzeitig `CACHE` auf `splittit-v<N>` setzen, gleiche Zahl wie `APP_VERSION`.
- Nur nötige Dateien ändern. Für GitHub nur die geänderten Dateien liefern (kein ZIP, keine unveränderten Dateien) und kurz sagen, welche hochzuladen sind. Da die Version bei jeder Auslieferung steigt, sind das immer mindestens `index.html` und `sw.js`.
- Syntaxprüfung: Inline-JS aus `index.html` extrahieren und mit `node --check` prüfen, ebenso `sw.js`.
- Browsertest wenn möglich (Playwright/Chromium, 390×844, Handy-Grösse). Offen sagen, was nicht getestet werden konnte, vor allem iOS-Verhalten (Teilen-Menü, Homescreen-App, Layout).
- Nach dem Entfernen einer Funktion alle Reste aufräumen (CSS-Klassen, JS-Funktionen, Variablen, Texte). Danach Scan auf tote Klassen und Funktionen.
- Bestehende Daten und Backups dürfen nie brechen.
- Alle Änderungen gelten für `index.html`. Es gibt keine zweite Kopie der App.

## Datenmodell
Speicher: IndexedDB `splittit-db`, Store `kv`, Schlüssel `state` und `meta` (je als JSON-String).
Notfall bei Fehler von IndexedDB: localStorage (`splittr-data` für den State, `splittit-meta`) plus Warnung in der UI.
Der alte localStorage-Schlüssel `splittr-data` bleibt absichtlich. Er dient der einmaligen Übernahme alter Daten in IndexedDB und bleibt als Sicherheitsnetz liegen.

```
state = { people: [Person], groups: [Gruppe], currentUserId: Person.id | null }
Person  = { id, name }                       // Name eindeutig (ohne Gross-/Kleinschreibung), max. 24 Zeichen
Gruppe  = { id, name, memberIds: [Person.id], expenses: [Ausgabe], archived?: true }  // Name max. 30 Zeichen
Ausgabe = { id, desc, amount, paidBy: Person.id, date, time, mode, participants: [{ id: Person.id, value? }],
            payers?: [{ id: Person.id, amount }], settlement?: true }
meta    = { lastBackup: Zeitstempel in ms | null }
```
- `id`: `uid()` (8 Zeichen, zufällig).
- `amount`: CHF, auf 2 Stellen gerundet. Bei `mode: 'amount'` ist `value` ebenfalls CHF.
- `date`: `YYYY-MM-DD`, `time`: `HH:MM`. Ältere Ausgaben können beides leer haben.
- `mode`: `equal` | `percent` (value in %) | `amount` (value in CHF) | `weight` (value = Anteile). Bei `equal` wird `value` nicht benutzt.
- `payers` (ab Version 4, optional): nur bei mindestens 2 Zahlern. Summe der `amount` = `amount` der Ausgabe, auf den Rappen genau. `paidBy` ist dann die Person mit dem grössten Betrag (Hauptzahler, damit ältere Versionen nicht abstürzen). Ohne `payers` hat `paidBy` den ganzen Betrag bezahlt. Im Code immer über `expensePayers(e)` lesen.
- `settlement: true` (ab Version 4, optional): Rückzahlung, d. h. eine als bezahlt erfasste Ausgleichszahlung. `paidBy` = zahlende Person, `participants = [{ id: Empfänger, value: amount }]`, `mode: 'amount'`, `desc: 'Rückzahlung'`. Zählt für die Salden, aber nicht für Total, Statistik, «Deine Kosten», Anzahl Ausgaben und die Ausgabentabelle im PDF (`realExpenses(g)`).
- `currentUserId`: «Das bin ich», nur über die Mitgliederverwaltung setzbar.
- Backup-Datei: `{ app: 'splittit', version: 1, exportedAt: ISO-Zeit, state }`. Import prüft `app` und den Aufbau aller Personen, Gruppen und Ausgaben (`isValidState()`, altes Format mit `g.members` inklusive), lehnt unvollständige Dateien ab und überschreibt nach Rückfrage. Das `version` im Backup ist das Dateiformat und hat nichts mit `APP_VERSION` zu tun.
- Abwärtskompatibilität: `migrateState()` wandelt das alte Format (`g.members` pro Gruppe) in zentrale Personen um. Neue Felder immer optional lesen. Backup-`version` nur bei inkompatiblen Änderungen erhöhen und alte Versionen weiter importieren.

## Fachregeln (im Code umgesetzt, nicht versehentlich ändern)
**Berechnung**
- Anteile: `equal` = Betrag / Teilnehmerzahl; `percent` = Betrag × % / Summe der %; `amount` = Betrag × eingegebener Betrag / Summe der eingegebenen Beträge (seit Version 5 auf den Gesamtbetrag umgerechnet, damit innerhalb der Toleranz kein Rest bleibt: 3 × 33.3 % von 1000 → je 333.33); `weight` = Betrag × Anteil / Summe der Anteile.
- Anteile werden nicht gerundet. Der Saldo pro Person wird auf Rappen gerundet, und zwar so, dass die Summe aller Salden exakt aufgeht (Methode der grössten Reste, `roundBalances()`; bei gleichem Rest alphabetisch nach Name). Beispiel: 93.55 gleich auf 3 Personen → +62.37 / −31.18 / −31.19 (ab Version 4; vorher −31.18 / −31.18 mit 1 Rappen Differenz).
- Einträge ganz ohne Teilnehmer (Altdaten aus Version 4 und früher) zählen für die Salden nicht.
- Im Formular werden Prozent und Betrag wie eingegeben angezeigt, solange die Summe ausserhalb der Toleranz liegt.
- Saldo = was die Person bezahlt hat (bei mehreren Zahlern ihr Teilbetrag) minus ihre Anteile. Positiv: bekommt, negativ: schuldet. Nur Gruppenmitglieder zählen. Rückzahlungen sind normale Buchungen «A zahlt B».
- Ausgleich: Greedy-Verfahren in ganzen Rappen. Gläubiger und Schuldner je nach Betrag absteigend, Beträge unter 0.01 werden ignoriert. Danach Sortierung der Zahlungen alphabetisch nach Name «von», dann nach Name «an» (`localeCompare` de, Basisbuchstaben, «Ärger» also bei A).

**Validierung im Ausgabeformular**
- Mindestens ein Teilnehmer. Betrag grösser als 0.
- Prozent: Summe 100 mit Toleranz unter 0.5 %.
- Betrag: Summe gleich Gesamtbetrag mit Toleranz unter 0.02 CHF.
- Anteile: Summe grösser als 0.
- Keine negativen Werte.
- CHF-Beträge mit mehr als 2 Nachkommastellen (z. B. «1,234») sind nicht eindeutig: Meldung, Speichern gesperrt, keine automatische Umwandlung.
- Mehrere Zahler: mindestens ein Betrag grösser als 0, Summe der bezahlten Beträge gleich Gesamtbetrag auf den Rappen genau. Meldung direkt unter «Bezahlt von».
- Fehlermeldung (inkl. Fehlbetrag) steht direkt unter dem Titel «Teilnehmer», nur bei Fehler. In den Modi mit Eingabe bleibt der Platz reserviert. Bei «Gleich» gibt es keine «Je CHF … pro Person»-Zeile.
- Teilnehmerzeile: Name | Eingabefeld (%/CHF/Anteile) | berechneter Betrag rechts. Alle Zeilen gleich hoch (54 px).

**Zahlen**
- Eingabe mit Komma oder Punkt, nur Ziffern und Trennzeichen erlaubt. Tausendertrennzeichen werden erkannt (1'234.50, 1,234.50, 1.234,50 → 1234.50). Beim Verlassen des Feldes Umwandlung auf Punkt und 2 Nachkommastellen (89,5 → 89.50). Betragsfelder sind `type="text"` mit `inputmode="decimal"`, nicht `type="number"`.
- Anzeige: `CHF 12.34`, Datum `DD.MM.YYYY`, Zeit `HH:MM`.

**Sortierung**
- Personen, Gruppenmitglieder und Statistik: alphabetisch (de, Basisbuchstaben).
- Ausgaben: neueste zuerst nach Datum und Zeit. Ohne Datum ganz unten.

**Verhalten der Oberfläche**
- Startbildschirm: Button «Mitgliederverwaltung» (blau) oben ohne Titel und ohne Anzahl, dann nur Gruppennamen, darunter «Archivierte Gruppen» (violett), ganz unten «Version N». ⋯ auf dem Startbildschirm = Datensicherung.
- In der Gruppe: ⋯ = Gruppe umbenennen, archivieren/wiederherstellen, löschen. Löschen, Archivieren und Umbenennen gibt es nur dort, nicht auf dem Startbildschirm.
- «Bezahlt von»: eine Person (Auswahlliste) oder über «+ Mehrere Personen haben bezahlt» ein Betrag pro Person (Zeilen wie bei den Teilnehmern). Beim Umschalten wird der bisherige Zahler mit dem ganzen Betrag vorbelegt; zurück zu einer Person übernimmt die Person mit dem grössten Betrag.
- Tab Ausgaben: Suchfeld (Beschreibung, zahlende Person, Betrag; ohne Akzente und Gross-/Kleinschreibung). Bei aktiver Suche «x von y Einträgen» und «Total Treffer». Rückzahlungen erscheinen in der Liste grau mit grünem Betrag («Rückzahlung A → B»); Antippen zeigt sie mit Löschen-Knopf, nicht das Ausgabeformular.
- Tab Ausgleich: ✓ neben einer Ausgleichszahlung erfasst sie nach Rückfrage als Rückzahlung (Datum/Zeit jetzt, voller Betrag). «Ausgleich als Text teilen»: Teilen-Menü auf Touchgeräten (`navigator.share({ text })`), sonst Fenster mit Text und «Kopieren». Darunter Export: PDF und CSV (Excel).
- Ausgabeformular: Beim Wechsel der Aufteilung oder der Zahler bleiben die Eingaben je Aufteilungsart erhalten. Tippen neben das Fenster oder Escape fragt bei Änderungen «Eingaben verwerfen?»; der Abbrechen-Knopf schliesst ohne Rückfrage.
- Ausgabe antippen öffnet die Bearbeitung. Löschen nur dort (Papierkorb-Icon, mit Rückfrage). Speichern, Abbrechen und Löschen sind gleich breite Icon-Buttons ohne Text. Bei neuer Ausgabe: Datum und Zeit vorbelegt, Cursor in der Beschreibung.
- Karten «Du schuldest/bekommst» und «Deine Kosten» erscheinen nur, wenn «Das bin ich» gesetzt ist und die Person in der Gruppe ist.
- Mitgliederverwaltung: hinter dem Namen grau die Anzahl Gruppen (archivierte zählen mit).
- «Mitglied hinzufügen»: neues Namensfeld oder bestehende Person aus der Liste antippen, kein Dropdown.
- Ausgaben sind kompakt in der Höhe. Lange Beschreibungen werden mit «…» gekürzt, der Betrag bleibt sichtbar.
- Eine Person lässt sich nur aus einer Gruppe entfernen, wenn sie dort in keinem Eintrag als Zahler oder Teilnehmer vorkommt, und nur ganz löschen, wenn das für alle Gruppen gilt (auch archivierte). Sonst Hinweis, es wird nichts gelöscht (seit Version 5; vorher wurden Ausgaben mitgelöscht und Salden verfälscht).
- Dunkelmodus folgt automatisch der Systemeinstellung (`prefers-color-scheme`), kein Schalter. Farben nur über die Variablen in `:root`; Textfarben auf hellen Flächen über `--accent-text`/`--accent-strong`, nicht über `--primary-dark(er)` (das sind Flächenfarben).
- Kein automatischer Sicherungshinweis. Das ist ein bewusster Entscheid (auf Wunsch entfernt, nicht wieder einbauen). Export und Import bleiben über ⋯ erhalten.

**PDF**
- Eigener PDF-Generator ohne Bibliothek (A4, Helvetica, WinAnsi), funktioniert offline. Kein `window.print()`.
- Inhalt: Ausgaben (Datum/Zeit, Beschreibung, Betrag, Bezahlt von – bei mehreren Zahlern mit Beträgen –, Aufteilung), falls vorhanden «Erfasste Rückzahlungen», Salden, Ausgleichszahlungen. Total ohne Rückzahlungen.
- Zeichen ausserhalb Latin-1 werden zu «?».
- Auslieferung über `deliverFile()`: Teilen-Menü auf Touchgeräten (`navigator.share({ files })`), sonst Download.

**CSV**
- Semikolon, UTF-8 mit BOM, Dezimalpunkt (passt zu Excel mit Schweizer Einstellungen), Zeilenende CRLF.
- Spalten: Datum, Zeit, Typ (Ausgabe/Rückzahlung), Beschreibung, Betrag CHF, Bezahlt von (bei mehreren mit Beträgen), Aufteilung, danach «Anteil <Name>» pro Mitglied (auf 2 Stellen; Summe kann um Rappen abweichen). Reihenfolge wie die Liste.
- Zellen, die mit = + - @ beginnen, bekommen ein ' davor (keine Formeln). Dateiname `Splittit_<Gruppe>_<Datum>.csv`, Auslieferung über `deliverFile()`.

## Technische Grundregeln
- Keine externen Abhängigkeiten, kein CDN, keine Google Fonts. Schrift: Systemschrift-Stack (`--font`). Bibliotheken lokal im Repository.
- Keine Schlüssel oder Passwörter im öffentlichen Repository.
- Teilen auf iOS: Dateien mit `navigator.share({ files })` ohne `title` und `text`. Reiner Text (Ausgleich) mit `navigator.share({ text })`, ohne Dateien.
- Global gilt `[hidden]{display:none !important;}`.
- Service Worker (`sw.js`): network-first, offline aus dem Cache. `index.html` und die Startadresse `./` mit `cache: 'no-store'`, alles andere mit `cache: 'no-cache'`. Icons (png) cache-first. `skipWaiting()` und `clients.claim()` bleiben. Beim Aktivieren werden nur eigene alte Caches gelöscht (Präfix `splittit-`), weil sich alle Apps unter `motdf2.github.io` im selben Browser den Cache-Speicher teilen.
- IndexedDB: Bei verlorener Verbindung wird einmal neu verbunden (`Storage._withDb`). Schreibvorgänge laufen nacheinander (`_queue`).

## iOS-Erkenntnisse
- `apple-mobile-web-app-status-bar-style` = `default` (`black-translucent` ist seit iOS 26.1 fehlerhaft).
- Höhen per JS statt `100vh`/`100dvh`: `--app-h` (aus `window.innerHeight`) und `--head-h` (Kopfzeile) werden bei Start, `resize` und `orientationchange` gesetzt. `100vh` bleibt nur als Rückfall.
- Eingabefelder mindestens 16 px (`input, select, textarea` haben `font-size:16px`).
- Kein Zoom: `maximum-scale=1, user-scalable=no`, `touch-action: manipulation`.
- Fokus synchron im Tipp-Handler setzen.
- Bei Layoutproblemen nach Screenshot und iOS-Version fragen statt blind zu korrigieren.
- Updates kommen oft erst nach komplettem Schliessen und erneutem Öffnen der App an. Prüfen kann man es an «Version N» auf dem Startbildschirm.

## Bekannte offene Punkte
- Aufteilungen, aus denen vor Version 5 eine Person entfernt wurde, werden auf die verbleibenden Teilnehmer umgerechnet. Der ursprüngliche Anteil ist nicht mehr bekannt.
- Ungeprüft auf dem iPhone (Version 4 und 5): Dunkelmodus inkl. Statusleiste, Teilen-Menü mit Text, CSV-Teilen, Suchfeld (`type="search"`).
- iOS-Verhalten ist nie auf einem echten iPhone geprüft worden: Teilen-Menü für PDF und JSON, Layout in der Homescreen-App, `--app-h` statt `100vh`, Zoom nach Fensterwechsel. Die Ursache des früheren «Hineinzoomens» ist nur vermutet (überlaufende lange Beschreibung).
- Keine automatische Datensicherung. Gregi sichert selbst über ⋯.
- Import überschreibt alle aktuellen Daten.
- Ausgaben, die vor der Einführung von Datum und Zeit erfasst wurden, haben kein Datum und müssen von Hand ergänzt werden.
