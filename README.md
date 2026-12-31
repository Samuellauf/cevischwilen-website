# Website Cevi Schönholzerswilen-Wuppenau

Statische Website aus reinem HTML, CSS und JavaScript. Kein Baukasten. Nur der Leiterbereich (`leiterbereich.html`) nutzt einen externen Dienst (Supabase), siehe `supabase/README.md`.
Bewusst wartungsarm gehalten.

## Was im Alltag zu pflegen ist

| Was | Wo | Wie oft |
|---|---|---|
| **Termine** | Google-Kalender «Cevi Daten für Teilnehmer/-innen» | laufend, die Website zeigt sie automatisch |
| **Leiterteam** | `leiterteam.html` | wenn jemand kommt oder geht |
| **Jahresbeitrag, Zeiten** | Suchen/Ersetzen über alle `.html`-Dateien | selten |
| **Neu dabei? / Eltern einladen** | `neu-dabei.html` (Eltern müssen ihr Kind nicht selbst anmelden); Reiter «Eltern einladen» im Leiterbereich baut die Willkommensnachricht (Texte in `js/leiterbereich.js`, Links und Formular in `js/leiterbereich-config.js`) | wenn sich das Anmeldeformular oder die WhatsApp-Community ändert |
| **Leiterbereich** | Login, Abmeldungen, Leiterliste: siehe `supabase/README.md` | bei Änderungen im Leiterteam |
| **conveniat27** | `conveniat.html` (Reiter im Menü, Infoseite, Anmeldelink), Band auf `index.html`, Hinweis auf `neu-dabei.html` | bis zum Lager im Sommer 2027 |

Alles andere (Jahreszahl in der Fusszeile, Kalenderansicht) aktualisiert sich selbst.
Das conveniat27-Band auf der Startseite blendet sich nach dem 2. August 2027 automatisch aus
(Attribut `data-bis`). Dasselbe Attribut funktioniert für jeden befristeten Hinweis.

## 1. Einmalig: Kalender öffentlich freigeben

Der eingebettete Kalender ist nur sichtbar, wenn er öffentlich ist:

1. Google Kalender öffnen → beim Kalender «Cevi Daten für Teilnehmer/-innen» auf die drei Punkte → **Einstellungen und Freigabe**.
2. Unter **Zugriffsberechtigungen für Termine** das Häkchen **Öffentlich freigeben** setzen
   («Alle Termindetails anzeigen»).

Danach sehen Besucher die Termine, können den Kalender abonnieren und nichts verändern.
Achtung: Alles, was in diesem Kalender steht, ist öffentlich. Interne Termine gehören in einen anderen Kalender.

Soll ein anderer Kalender angezeigt werden: in `index.html` und `daten-und-orte.html` die
Kalender-ID (lange Zeichenfolge vor `%40group.calendar.google.com`) per Suchen/Ersetzen austauschen.

## 2. Bilder

Alle Bilder liegen im Ordner `bilder/`. Wer ein Bild austauschen will, ersetzt die Datei unter gleichem Namen.

| Datei | Verwendung |
|---|---|
| `logo.svg`, `favicon.png` | Logo oben links und Symbol im Browser-Tab |
| `cevi-schweiz.png` | Logo Cevi Schweiz in der Fusszeile |
| `kopf-feuer.jpg` | Titelbild Startseite: Kochtöpfe über dem Feuer (2200 px breit) |
| `kopf-lagerturm.jpg` | Hintergrund «Das erlebt dein Kind» (Startseite) und Kopf «Leiterteam» |
| `kopf-wanderung.jpg`, `kopf-kirche.jpg`, `kopf-haengebruecke.jpg`, `kopf-lagerplatz.jpg` | Kopf von «Programm», «Termine», «Über uns», «Kontakt» (2000 px breit) |
| `kopf-wegweiser.jpg` | Kopf «Neu dabei?» (900 px breit, hochkant) |
| `leiter/<cevi-name>.jpg` | Porträts im Leiterteam (freiwillig, quadratisch, ca. 300 px, z. B. `fumbo.jpg`) |

Das Repository ist öffentlich: Hier gehören nur Bilder hinein, die jeder sehen darf und für die
die Einwilligung der abgebildeten Personen bzw. der Eltern vorliegt. Das Fotoarchiv bleibt auf OneDrive.

## 3. Hosting

Die Website liegt in diesem GitHub-Repository und wird über **GitHub Pages** ausgeliefert.
Jede Änderung im Branch `main` ist nach ein bis zwei Minuten online.

- Einschalten: **Settings → Pages → Source: Deploy from a branch → Branch `main`, Ordner `/ (root)`**.
- Eigene Domain: in **Settings → Pages → Custom domain** `cevischwilen.ch` eintragen und beim
  Domain-Anbieter die DNS-Einträge auf GitHub Pages umstellen. Danach **Enforce HTTPS** aktivieren.
- Lokal testen: `index.html` per Doppelklick im Browser öffnen.

## 4. Gut zu wissen

- **Texte ändern:** direkt in den `.html`-Dateien (Editor wie VS Code oder Notepad++).
  Menü und Fusszeile stehen in jeder Datei; Änderungen per Suchen/Ersetzen über den ganzen Ordner.
- **Farben:** Cevi-Blau `#323394` und Cevi-Rot `#C41333` gemäss Corporate Design Manual Cevi Schweiz; definiert ganz oben in `css/style.css`.
- **Kontaktformular:** öffnet das E-Mail-Programm der Besucher mit der vorbereiteten Nachricht. Braucht keinen Server.
- **Anmeldung:** verlinkt auf das bestehende Google-Formular.
- **Datenschutz:** Die Datenschutzerklärung steht in `datenschutz.html`. Sie muss angepasst werden, wenn ein neuer Dienst dazukommt (z. B. anderes Anmeldeformular, anderes Hosting) oder Daten an weitere Stellen gehen.
- **Alte Links:** Die bisherigen Wix-Adressen funktionieren weiter. `kopie-von-daten-und-orte.html`, `die-gruppen.html`, `galerie.html` und `anmeldeformular.html` sind reine Weiterleitungen und sollen nicht gelöscht werden.
