/* Ausgeschriebene Kurse, von Hand aus der cevi.db übernommen (Stand 31.12.2026): Cevi Ostschweiz bis Lagerleiter
   und J+S-Weiterbildungen, dazu Frösch-Up (Cevi Schweiz) für die Fröschli und NOLK (Cevi Schweiz) für die AL.
   Einmal im Jahr bzw. bei Änderungen nachführen. Alles hier ist öffentlich: keine Personendaten eintragen.
   stufe: gk, lt, glk, js_leiter, js_lager · fortbildung (nur mit J+S) · froeschli (Gruppe Fröschli) · al (nur AL)
    alter: Mindestalter (nach Jahrgang)
   schluss: Anmeldeschluss (leer = keiner angegeben) */
(function (root) {
  "use strict";
  function k(stufe, titel, beginn, ende, schluss, alter, pfad, hinweis) {
    return { stufe: stufe, titel: titel, beginn: beginn, ende: ende, schluss: schluss, alter: alter,
             url: "https://db.cevi.ch/groups/" + pfad, hinweis: hinweis || "" };
  }
  var angebot = [
    k("js_lager", "J+S Modul Lager hauptleiten 2027", "2027-02-20", "2027-04-25", "2027-01-17", 19, "3681/events/5539",
      "Zulassungsprüfung am 20.02., braucht J+S-Leiteranerkennung und Empfehlung des Coachs."),
    k("fortbildung", "J+S Modul Fortbildung Prävention 2027", "2027-02-20", "2027-02-20", "2027-01-20", null, "3681/events/5540",
      "Organisiert mit Voilà Thurgau."),
    k("froeschli", "Frösch-Up 2027", "2027-03-07", "2027-03-07", "2027-02-21", 14, "1/events/5295"),
    k("al", "NOLK 2027", "2027-03-12", "2027-03-14", "2027-02-28", 17, "1/events/5296"),
    k("gk", "Grundkurs 2027", "2027-03-26", "2027-03-29", "2027-01-17", 13, "3681/events/5544", "Für Mädchen."),
    k("glk", "Gruppenleiter*innenkurs 2027", "2027-03-26", "2027-04-11", "2027-01-17", 16, "3681/events/5541"),
    k("gk", "Nau Hau 2027", "2027-04-08", "2027-04-11", "2027-01-31", 13, "3681/events/5545", "Für Jungs."),
    k("fortbildung", "Agenda-Weekend (J+S Weiterbildung)", "2027-09-04", "2027-09-05", "", null, "3681/events/5881"),
    k("js_leiter", "J+S Leiter*innenkurs 2027", "2027-10-09", "2027-10-16", "2027-08-08", 17, "3681/events/5543",
      "Braucht den GLK und eine Zulassungsprüfung."),
    k("lt", "Leiter*innentraining 2027", "2027-10-16", "2027-10-23", "2027-09-05", 14, "3681/events/5546")
  ];
  if (typeof module !== "undefined" && module.exports) module.exports = angebot;
  else root.KURSANGEBOT = angebot;
})(this);
