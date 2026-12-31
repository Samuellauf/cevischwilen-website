# Leiterbereich einrichten

Die Webseite selbst liegt auf GitHub Pages und ist öffentlich. Ein sicherer Login braucht deshalb einen
Dienst, der Passwörter prüft und Daten schützt: **Supabase** (Gratis-Stufe reicht). Die Zugriffsregeln
erzwingt dessen Datenbank, nicht die Webseite.

## Was die Leiter können

- Sich mit **Vorname.Ceviname** und eigenem Passwort anmelden (z. B. `samuel.fumbo`, Umlaute als ae/oe/ue, also `jonas.pakueue`).
- Sich von kommenden Programmen **abmelden, immer mit Grund** (Pflichtfeld, mind. 3 Zeichen). Abmelden geht nur bis **Dienstag 23:59 Uhr** der Woche, in der das Programm (Samstagprogramm oder Höck) stattfindet; wieder anmelden geht bis zum Programmtag. Die Regel steht in der Datenbank (`abmeldeschluss()`); bei bestehender Datenbank einmal `abmeldefrist.sql` im SQL Editor ausführen.
- Bei vergangenen Programmen (heute bis 14 Tage zurück) im Tab **«Anwesenheit»** ankreuzen, wer da war, und die Liste **abschliessen**. Erwartet werden alle, die das Programm sehen dürfen (Gruppen-Höcks: die Leitenden der Gruppe, AL-Höcks: nur die AL).
- Die **AL** sieht im Tab **«Auswertung Anwesenheit»**, wer wie oft ohne Abmeldung gefehlt hat (nur abgeschlossene Listen, pro Jahr).
- **AL und Gruppenleitung** sehen zusätzlich die Übersicht «Wer ist abgemeldet?» mit Grund und können Programme eintragen und löschen.

Die Programme trägt die AL/Gruppenleitung im Leiterbereich ein (Tab «Übersicht», unten). Sie kommen nicht aus dem Google-Kalender.

## Kursübersicht (Reiter «Kurse»)

- Einmal `kurse.sql` im SQL Editor ausführen. Vorher zeigt der Reiter nur die ausgeschriebenen Kurse.
- Besuchte Kurse erfasst die AL im Reiter «Kurse» (aus der cevi.db übernehmen). Jede Person sieht nur ihre eigenen, AL und Gruppenleitung alle.
- Die ausgeschriebenen Kurse (Cevi Ostschweiz bis Lagerleiter, J+S-Weiterbildungen für alle mit J+S, Frösch-Up für die Gruppe Fröschli, NOLK für die AL) stehen in `js/kursangebot.js` und werden einmal im Jahr von Hand nachgeführt.
- Angemeldet wird in der cevi.db mit dem eigenen Login, der Leiterbereich verlinkt nur dorthin.

## Einmalige Einrichtung (ca. 20 Minuten)

1. Auf <https://supabase.com> ein Konto erstellen und ein **neues Projekt** anlegen.
   Region: *Central EU (Zurich)* oder *Frankfurt*. Ein langes Datenbank-Passwort wählen und im Passwort-Manager ablegen.
2. **SQL Editor → New query**: den ganzen Inhalt von `schema.sql` einfügen und **Run** drücken.
3. **Authentication → Sign In / Providers**:
   - **«Allow new users to sign up» ausschalten.** Sonst könnte sich jeder selbst ein Konto erstellen.
   - Beim Provider *Email*: **Mindestlänge Passwort auf 10** setzen. «Confirm email» spielt keine Rolle, die Konten werden fertig bestätigt angelegt.
4. **Project Settings → API**: *Project URL* und *Publishable key* (oder *anon key*) kopieren und in
   `js/leiterbereich-config.js` eintragen. Diese beiden Werte dürfen öffentlich sein.
   **Den «service_role»- bzw. «secret»-Schlüssel nie ins Repository oder in den Chat legen.**
5. **Leiter anlegen** (auf dem eigenen Computer, Node.js 18+ nötig):
   ```bash
   cd supabase
   npm install
   cp leiter.beispiel.csv leiter.csv      # und mit den echten Leitern ausfüllen
   node leiter-anlegen.mjs leiter.csv --trockenlauf      # prüft nur
   export SUPABASE_URL="https://xxxx.supabase.co"
   export SUPABASE_SERVICE_ROLE_KEY="…"                  # Windows PowerShell: $env:SUPABASE_URL="…"
   node leiter-anlegen.mjs leiter.csv
   ```
   Das Skript schreibt für jede Person ein zufälliges **Startpasswort** in `zugangsdaten-<Datum>.csv`.
   Persönlich weitergeben, die Datei danach löschen. Beim ersten Login muss jede Person ein eigenes Passwort wählen.
   `leiter.csv` und `zugangsdaten*.csv` stehen in `.gitignore` und kommen nie ins Repository.
6. Testen: `leiterbereich.html` öffnen, mit einem Konto anmelden, Programm eintragen, abmelden.

## Im Alltag

| Was | Wie |
|---|---|
| Passwort vergessen | `node leiter-anlegen.mjs --zuruecksetzen vorname.ceviname` gibt ein neues Startpasswort aus |
| Neue Leiterin | Zeile in `leiter.csv` (Nachname darf leer sein), Skript erneut ausführen (bestehende Konten werden übersprungen) |
| Leiter tritt aus | Supabase → Authentication → Users → Konto löschen (Abmeldungen werden mitgelöscht) |
| Rolle ändern | Supabase → Table Editor → `profiles` → Spalte `rolle` (`leiter`, `gruppenleiter`, `al`) |
| Link zum Formular für neue Eltern | Tabelle `einstellungen` (`supabase/einstellungen.sql`, Block am Ende), nur für eingeloggte Leitende lesbar |
| Alte Programme aufräumen | Befehl am Ende von `schema.sql` |

## Sicherheit in Kürze

- Passwörter speichert Supabase nur als Hash. Weder die Webseite noch dieses Repository enthalten Passwörter oder Daten.
- Ohne Login sieht und ändert niemand etwas. Leiter sehen nur ihre eigenen Abmeldungen, ihre Rolle können sie nicht ändern.
- Die Webseite setzt Texte aus der Datenbank nur als reinen Text ein (kein HTML) und hat eine Content-Security-Policy.
- Es gibt kein Passwort-Zurücksetzen per E-Mail (die internen Adressen `…@leiter.cevischwilen.ch` sind keine Postfächer). Das macht die AL mit dem Skript.
- Supabase begrenzt Anmeldeversuche automatisch.

## «Eltern einladen» (Edge Function `einladung`)

Nur per E-Mail. Eingeloggte Leitende schicken die Einladung vom Cevi-Gmail, das Jahresprogramm (PDF) hängt an, Antworten gehen an die E-Mail-Adresse im Profil.

- Code: `functions/einladung/index.ts`; nutzt dieselben Secrets wie `info-mail`
- Zugriff nur mit gültiger Anmeldung und Eintrag in `profiles`
- Neues Jahr: PDF-Adresse auch hier anpassen (und in `leiterbereich.html`)

## Infoformular «Neu dabei?» (Edge Function `info-mail`)

Wer auf `neu-dabei.html` Name und E-Mail-Adresse einträgt, bekommt automatisch das Jahresprogramm. Der Cevi bekommt einen Hinweis.

- Code: `functions/info-mail/index.ts`, Tabelle: `info-anfragen.sql`
- Secrets in Supabase: `GMAIL_USER`, `GMAIL_APP_PASSWORD`, optional `INFO_NOTIFY`
- Ein-/Ausschalten: `infoFunktion` in `js/leiterbereich-config.js`
- Die Mail nennt den nächsten Samstagnachmittag (Schweizer Zeit, ab 13:45 Uhr den folgenden) und hängt `downloads/jungscharprogramm-2027.pdf` an
- Das PDF ist öffentlich und enthält deshalb bewusst keine privaten Nummern, keine IBAN und keine persönlichen Kontakte
- **Bei neuen Terminen** anpassen: PDF in `downloads/`, `TERMINE` und `NACHMITTAGE` in `index.ts` (danach Funktion neu hochladen) und `NACHMITTAGE` in `js/main.js`
- Der Link zum Elternformular steht bewusst nicht in der Mail.

## Automatischer Abgleich mit der cevi.db (vorbereitet, nicht eingeschaltet)

`functions/cevidb-abgleich` holt J+S-Anerkennungen und Kursteilnahmen der Leitenden und ergänzt `leiter_kurse`.
Er ergänzt und verlängert nur; gelöscht oder verkürzt wird nie.

Stand 31.12.2026: Mit dem persönlichen Login einer AL liefert die Schnittstelle die J+S-Anerkennungen aller Leitenden,
die Kursteilnahmen der anderen aber nur teilweise. Ob ein Service-Token mehr sieht, ist offen. Bis das geklärt ist,
bleibt das Formular «Kurs erfassen» im Leiterbereich.

Einschalten, sobald ein Zugang vorliegt:
1. `abgleich.sql` im SQL Editor ausführen und die cevi.db-Nummern der Konten eintragen.
2. Unter Edge Functions → Secrets `CEVIDB_TOKEN` und `ABGLEICH_KEY` (eigenes langes Zufallswort) setzen.
3. Funktion deployen. Zuerst ein Probelauf (POST mit Kopfzeile `x-abgleich-key`, ohne Inhalt), dann mit `{"schreiben": true}`.
4. Erst wenn der Probelauf stimmt: wöchentlich automatisch aufrufen (Supabase Cron).

