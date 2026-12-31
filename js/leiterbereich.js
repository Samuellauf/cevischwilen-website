/* Leiterbereich: Login, Abmeldungen, Anwesenheit, Einstellungen, Übersicht, Leiterliste und Auswertung (AL und Gruppenleitung).
   Alle Zugriffsregeln erzwingt die Datenbank (supabase/schema.sql). Dieses Skript ist nur die
   Oberfläche. Texte aus der Datenbank werden ausschliesslich mit textContent eingefügt. */
(function () {
  "use strict";

  var cfg = window.LEITERBEREICH || {};
  var $ = function (id) { return document.getElementById(id); };
  var sb = null;          // Supabase-Client
  var profil = null;      // eigenes Profil
  var istFuehrung = false;
  var istAL = false;
  var aktuellerTab = "meine";
  var RollenText = { al: "Abteilungsleitung", gruppenleiter: "Gruppenleitung", leiter: "Leiter/-in" };

  /* ---------- Hilfsfunktionen ---------- */

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function leeren(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  function zeige(id, sichtbar) { $(id).hidden = !sichtbar; }

  /* Benutzername: «Vorname.Ceviname», Gross-/Kleinschreibung egal, Umlaute wie im Anlege-Skript */
  function benutzername(eingabe) {
    var s = String(eingabe).trim().toLowerCase()
      .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (s.indexOf(".") === -1) s = s.replace(/\s+/g, ".");
    return s.replace(/\s+/g, "-").replace(/[^a-z0-9.\-]/g, "");
  }

  function heute() {
    return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" }); // JJJJ-MM-TT
  }

  /* Abmeldeschluss: Dienstag 23:59 Uhr der Programmwoche (Samstagprogramm oder Höck).
     Liegt das Programm selbst auf Montag oder Dienstag, gilt dessen Datum. Gleiche Regel wie
     public.abmeldeschluss() in supabase/schema.sql. Rückgabe: letzter Abmeldetag (JJJJ-MM-TT). */
  function abmeldeschluss(iso) {
    var t = iso.split("-");
    var d = new Date(Date.UTC(+t[0], +t[1] - 1, +t[2]));
    var wt = d.getUTCDay();                       // 0 = Sonntag
    var zumMontag = wt === 0 ? 6 : wt - 1;
    var di = new Date(d.getTime() + (1 - zumMontag) * 86400000);
    return (di < d ? di : d).toISOString().slice(0, 10);
  }

  function abmeldenOffen(p) { return heute() <= abmeldeschluss(p.datum); }

  function datumKurzTag(iso) {
    var t = iso.split("-");
    return new Date(+t[0], +t[1] - 1, +t[2]).toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long" });
  }

  function datumText(iso) {
    var t = iso.split("-");
    return new Date(+t[0], +t[1] - 1, +t[2]).toLocaleDateString("de-CH", {
      weekday: "long", day: "numeric", month: "long", year: "numeric"
    });
  }

  var meldungTimer = null;
  function meldung(text, art) {
    var m = $("lb-meldung");
    m.textContent = text || "";
    m.className = "lb-meldung" + (art ? " lb-" + art : "");
    m.hidden = !text;
    clearTimeout(meldungTimer);
    if (text && art === "ok") meldungTimer = setTimeout(function () { m.hidden = true; }, 5000);
    if (text && art !== "ok") m.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function fehlertext(error) {
    if (!error) return "Unbekannter Fehler.";
    var code = String(error.code || "");
    var status = error.status;
    if (code === "P0001" && error.message) return error.message; // eigene, deutsche Meldungen aus schema.sql
    if (code === "23505") return "Du bist für dieses Programm bereits abgemeldet.";
    if (code === "42501" || /row-level security/i.test(error.message || ""))
      return "Das ist nicht erlaubt. Die Abmeldefrist (Dienstag, 23:59 Uhr) ist vielleicht schon abgelaufen.";
    if (code === "23514") return "Bitte gib einen Grund an (mindestens 3 Zeichen).";
    if (status === 429 || /rate limit/i.test(error.message || ""))
      return "Zu viele Versuche. Bitte warte ein paar Minuten und versuche es dann erneut.";
    if (error.name === "AuthRetryableFetchError" || /fetch/i.test(error.message || ""))
      return "Keine Verbindung zum Server. Prüfe dein Internet und versuche es erneut.";
    return "Das hat nicht geklappt. Bitte versuche es nochmals.";
  }

  function beschaeftigt(button, an) {
    button.disabled = an;
    button.setAttribute("aria-busy", an ? "true" : "false");
  }

  /* ---------- Ansichten ---------- */

  function ansicht(name, angemeldet) {
    zeige("lb-setup", name === "setup");
    zeige("lb-login", name === "login");
    zeige("lb-pw-card", name === "passwort");
    zeige("lb-app", name === "app");
    imLeiterbereich = name === "app" || !!angemeldet;
    kopfZeigen();
  }

  /* ---------- Titelfoto ----------
     Vor dem Anmelden das Feuer. Angemeldet das eigene Foto aus dem privaten Speicher
     (supabase/titelfoto.sql), solange keines hochgeladen ist die Zelte. Auf dem Foto sind Kinder:
     es darf nie in dieses öffentliche Repository. */
  var TITEL_EIMER = "intern", TITEL_DATEI = "titelfoto.jpg";
  var titelbild = "";                              // data:-Adresse, sobald geladen
  var imLeiterbereich = false;

  function kopfZeigen() {
    var kopf = $("lb-kopf"), bild = $("lb-kopf-bild");
    var eigenes = imLeiterbereich && !!titelbild;
    kopf.classList.toggle("foto", !eigenes);
    kopf.classList.toggle("mit-bild", eigenes);
    kopf.classList.toggle("kopf-leiter-feuer", !imLeiterbereich);
    kopf.classList.toggle("kopf-leiter-zelte", imLeiterbereich && !titelbild);
    if (eigenes) bild.src = titelbild; else bild.removeAttribute("src");
    bild.hidden = !eigenes;
  }

  function alsDataUrl(blob) {
    return new Promise(function (ok, nein) {
      var leser = new FileReader();
      leser.onload = function () { ok(leser.result); };
      leser.onerror = nein;
      leser.readAsDataURL(blob);
    });
  }

  async function titelbildLaden() {
    var r = await sb.storage.from(TITEL_EIMER).download(TITEL_DATEI);
    if (!r.data || !profil) return;                // noch keines hochgeladen
    titelbild = await alsDataUrl(r.data);
    kopfZeigen();
  }

  async function titelbildHochladen(ereignis) {
    ereignis.preventDefault();
    var datei = $("lb-titel-datei").files[0];
    if (!datei) return;
    var knopf = ereignis.target.querySelector("button[type=submit]");
    var status = $("lb-titel-status");
    beschaeftigt(knopf, true);
    status.textContent = "Wird hochgeladen …";
    try {
      var bild = await createImageBitmap(datei, { imageOrientation: "from-image" });
      var f = Math.min(1, 2000 / Math.max(bild.width, bild.height));
      var flaeche = document.createElement("canvas");
      flaeche.width = Math.round(bild.width * f);
      flaeche.height = Math.round(bild.height * f);
      flaeche.getContext("2d").drawImage(bild, 0, 0, flaeche.width, flaeche.height);
      var klein = await new Promise(function (ok) { flaeche.toBlob(ok, "image/jpeg", 0.82); });
      var r = await sb.storage.from(TITEL_EIMER).upload(TITEL_DATEI, klein, { upsert: true, contentType: "image/jpeg", cacheControl: "60" });
      if (r.error) throw r.error;
      titelbild = await alsDataUrl(klein);
      kopfZeigen();
      ereignis.target.reset();
      status.textContent = "Gespeichert. Das Foto ist jetzt oben zu sehen.";
    } catch (fehler) {
      status.textContent = "Das Foto konnte nicht gespeichert werden. Versuche es mit einer JPG-Datei nochmals.";
    }
    beschaeftigt(knopf, false);
  }

  function passwortAnsicht(erstes) {
    $("lb-pw-titel").textContent = erstes ? "Wähle dein eigenes Passwort" : "Passwort ändern";
    $("lb-pw-text").textContent = erstes
      ? "Du bist zum ersten Mal hier. Das Startpasswort kennt die Abteilungsleitung, darum brauchst du jetzt ein eigenes, das nur du kennst."
      : "Das neue Passwort gilt ab sofort.";
    zeige("lb-pw-abbrechen", !erstes);
    $("lb-pw-form").reset();
    ansicht("passwort", !erstes);
    $("lb-pw-neu").focus();
  }

  /* ---------- Start ---------- */

  function start() {
    var konfiguriert = cfg.url && cfg.anonKey && !/DEIN-/.test(cfg.url + cfg.anonKey);
    if (!konfiguriert || !window.supabase) { ansicht("setup"); return; }

    sb = window.supabase.createClient(cfg.url, cfg.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });

    sb.auth.onAuthStateChange(function (event) {
      if (event === "SIGNED_OUT") setTimeout(function () { profil = null; titelbild = ""; window.Kurse.leeren(); ansicht("login"); }, 0);
    });

    sb.auth.getSession().then(function (r) {
      if (r.data && r.data.session) laden(); else ansicht("login");
    });

    $("lb-login-form").addEventListener("submit", einloggen);
    $("lb-pw-form").addEventListener("submit", passwortSpeichern);
    $("lb-pw-abbrechen").addEventListener("click", function () { ansicht("app"); });
    $("lb-pw-aendern").addEventListener("click", function () { passwortAnsicht(false); });
    $("lb-logout").addEventListener("click", ausloggen);
    $("lb-titel-form").addEventListener("submit", titelbildHochladen);
    $("lb-tab-meine-btn").addEventListener("click", function () { meldung(""); tab("meine"); });
    $("lb-tab-anwesenheit-btn").addEventListener("click", function () { meldung(""); tab("anwesenheit"); });
    $("lb-tab-einladen-btn").addEventListener("click", function () { meldung(""); tab("einladen"); });
    einladenEinrichten();
    $("lb-tab-kurse-btn").addEventListener("click", function () { meldung(""); tab("kurse"); });
    window.Kurse.einrichten();
    $("lb-tab-einstellungen-btn").addEventListener("click", function () { meldung(""); tab("einstellungen"); });
    $("lb-tab-uebersicht-btn").addEventListener("click", function () { meldung(""); tab("uebersicht"); });
    $("lb-tab-liste-btn").addEventListener("click", function () { meldung(""); tab("liste"); });
    $("lb-tab-auswertung-btn").addEventListener("click", function () { meldung(""); tab("auswertung"); });
    $("lb-anw-programm").addEventListener("change", anwesenheitLaden);
    $("lb-anw-neu").addEventListener("click", anwesenheitLaden);
    $("lb-anw-abschliessen").addEventListener("click", anwesenheitAbschliessen);
    $("lb-ausw-jahr").addEventListener("change", auswertungLaden);
    filterEinrichten();
    $("lb-liste-export").addEventListener("click", listeExportieren);
    $("lb-daten-form").addEventListener("submit", datenSpeichern);
    $("lb-gruppe-erst-wahl").addEventListener("change", function () {
      var wahl = this;
      if (wahl.value) gruppeSetzen(wahl.value, wahl).then(function (ok) { if (!ok) wahl.value = ""; });
    });
    $("lb-vergangene").addEventListener("change", ladeUebersicht);
    $("lb-neu-form").addEventListener("submit", programmAnlegen);
    $("lb-gruppe-form").addEventListener("submit", gruppeSpeichern);
    $("lb-gruppe-aendern").addEventListener("click", function () { gruppeAnsicht(true); $("lb-gruppe-wahl").focus(); });
  }

  /* Einstellungen: Ist eine Gruppe gewählt, steht nur der Name da. Die Auswahl erscheint erst bei «Gruppe ändern». */
  function gruppeAnsicht(aendern) {
    var hat = !!profil.gruppe;
    $("lb-gruppe-text").textContent = profil.gruppe || "";
    zeige("lb-gruppe-anzeige", hat && !aendern);
    zeige("lb-gruppe-form", !hat || aendern);
    if (!hat || aendern) $("lb-gruppe-wahl").value = profil.gruppe || "";
  }

  function rolleZeile() {
    return RollenText[profil.rolle] + (profil.gruppe ? " · " + profil.gruppe : "");
  }

  /* Gruppe speichern (Einstellungen: mit Knopf; erste Wahl: sofort beim Auswählen) */
  async function gruppeSetzen(neu, steuerelement) {
    steuerelement.disabled = true;
    var r = await sb.rpc("gruppe_waehlen", { neue_gruppe: neu || null });
    steuerelement.disabled = false;
    if (r.error) { meldung(fehlertext(r.error), "fehler"); return false; }
    profil.gruppe = neu || null;
    $("lb-rolle").textContent = rolleZeile();
    gruppeAnsicht(false);
    zeige("lb-gruppe-erst", !profil.gruppe);
    meldung(neu ? "Deine Gruppe ist jetzt «" + neu + "»." : "Deine Gruppe ist entfernt.", "ok");
    if (aktuellerTab === "meine") ladeMeine();
    if (istFuehrung && aktuellerTab === "uebersicht") ladeUebersicht();
    return true;
  }

  function gruppeSpeichern(e) {
    e.preventDefault();
    gruppeSetzen($("lb-gruppe-wahl").value, e.target.querySelector("button[type=submit]"));
  }

  /* ---------- Eigene Daten ---------- */

  var DATEN_FELDER = ["vorname", "nachname", "cevi_name", "email", "telefon", "handy", "strasse", "ort", "geburtsdatum"];

  function datenAnzeigen() {
    var f = $("lb-daten-form").elements;
    DATEN_FELDER.forEach(function (k) { f[k].value = profil[k] || ""; });
  }

  async function datenSpeichern(e) {
    e.preventDefault();
    var f = e.target.elements;
    var btn = e.target.querySelector("button[type=submit]");
    var werte = {};
    DATEN_FELDER.forEach(function (k) { werte[k] = f[k].value.trim(); });
    if (werte.vorname.length < 2) { meldung("Bitte gib deinen Vornamen an.", "fehler"); f.vorname.focus(); return; }
    beschaeftigt(btn, true);
    var r = await sb.rpc("profil_speichern", {
      p_vorname: werte.vorname, p_nachname: werte.nachname, p_cevi_name: werte.cevi_name,
      p_email: werte.email, p_telefon: werte.telefon, p_handy: werte.handy,
      p_strasse: werte.strasse, p_ort: werte.ort, p_geburtsdatum: werte.geburtsdatum || null
    });
    beschaeftigt(btn, false);
    if (r.error) { meldung(fehlertext(r.error), "fehler"); return; }
    DATEN_FELDER.forEach(function (k) { profil[k] = werte[k] || null; });
    $("lb-hallo").textContent = "Hallo " + (profil.cevi_name || profil.vorname) + "!";
    meldung("Deine Daten sind gespeichert.", "ok");
  }

  /* ---------- Login ---------- */

  async function einloggen(e) {
    e.preventDefault();
    var btn = e.target.querySelector("button[type=submit]");
    var name = benutzername($("lb-user").value);
    var pw = $("lb-pw").value;
    if (!name || !pw) return;
    meldung("");
    beschaeftigt(btn, true);
    var r = await sb.auth.signInWithPassword({ email: name + "@" + cfg.emailDomain, password: pw });
    beschaeftigt(btn, false);
    $("lb-pw").value = "";
    if (r.error) {
      var rate = r.error.status === 429 || /rate limit/i.test(r.error.message || "");
      meldung(rate ? fehlertext(r.error) : "Benutzername oder Passwort stimmt nicht.", "fehler");
      return;
    }
    $("lb-login-form").reset();
    popupZeigen();
    laden();
  }

  /* Nach dem Anmelden: Fenster mit Text, das 8 Sekunden lang sichtbar bleibt und dann von selbst verschwindet.
     Wird nur beim Eingeben der Zugangsdaten gezeigt, nicht beim Neuladen einer bestehenden Sitzung. */
  var POPUP_SEKUNDEN = 8;
  var popupTimer = null;

  function popupZeigen() {
    var alt = $("lb-popup");
    if (alt) alt.remove();
    clearTimeout(popupTimer);

    var overlay = el("div", "lb-popup");
    overlay.id = "lb-popup";
    var box = el("div", "lb-popup-box");
    box.setAttribute("role", "alertdialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", "Eifach chli sii");
    box.appendChild(el("p", "lb-popup-text", "Eifach chli sii"));
    var balken = el("div", "lb-popup-balken");
    balken.appendChild(el("div", "lb-popup-fuellung"));
    box.appendChild(balken);
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    popupTimer = setTimeout(function () { overlay.remove(); }, POPUP_SEKUNDEN * 1000);
  }

  async function ausloggen() {
    einladenLeeren();
    window.Kurse.leeren();
    await sb.auth.signOut();
    meldung("Du bist abgemeldet.", "ok");
  }

  /* ---------- Profil laden und Ansicht wählen ---------- */

  async function laden() {
    var u = await sb.auth.getUser();
    if (u.error || !u.data.user) { await sb.auth.signOut(); ansicht("login"); return; }
    var p = await sb.from("profiles").select("*").eq("id", u.data.user.id).maybeSingle();
    if (p.error || !p.data) {
      await sb.auth.signOut();
      meldung("Für dieses Konto gibt es keinen Zugang zum Leiterbereich.", "fehler");
      return;
    }
    profil = p.data;
    istFuehrung = profil.rolle === "al" || profil.rolle === "gruppenleiter";
    istAL = profil.rolle === "al";
    if (!profil.pw_gesetzt) { passwortAnsicht(true); return; }
    appZeigen();
  }

  function appZeigen(zielTab) {
    var name = profil.cevi_name || profil.vorname;
    $("lb-hallo").textContent = "Hallo " + name + "!";
    $("lb-rolle").textContent = rolleZeile();
    gruppeAnsicht(false);
    $("lb-gruppe-erst-wahl").value = "";
    datenAnzeigen();
    zeige("lb-tab-uebersicht-btn", istFuehrung);
    zeige("lb-tab-liste-btn", istFuehrung);
    zeige("lb-tab-auswertung-btn", istAL);
    zeige("lb-titel-card", istAL);
    ansicht("app");
    if (!titelbild) titelbildLaden();
    tab(zielTab || "meine");
  }

  function tab(name) {
    if (!istFuehrung && (name === "uebersicht" || name === "liste")) name = "meine";
    if (!istAL && name === "auswertung") name = "meine";
    aktuellerTab = name;
    ["meine", "anwesenheit", "kurse", "einladen", "einstellungen", "uebersicht", "liste", "auswertung"].forEach(function (t) {
      zeige("lb-tab-" + t, t === name);
      $("lb-tab-" + t + "-btn").setAttribute("aria-pressed", t === name ? "true" : "false");
    });
    if (name === "meine") { zeige("lb-gruppe-erst", !profil.gruppe); ladeMeine(); }
    else if (name === "uebersicht") ladeUebersicht();
    else if (name === "liste") ladeListe();
    else if (name === "anwesenheit") anwesenheitStart();
    else if (name === "einladen") einladenStart();
    else if (name === "kurse") window.Kurse.zeigen({ sb: sb, profil: profil, istFuehrung: istFuehrung, istAL: istAL, meldung: meldung, fehlertext: fehlertext });
    else if (name === "auswertung") auswertungStart();
  }


  /* ---------- Eltern einladen ----------
     Baut eine Willkommensnachricht (Website, Formular für die Angaben zum Kind). Sie geht nur per E-Mail:
     Die Edge Function «einladung» verschickt sie und hängt das Jahresprogramm als PDF an. */

  var einlFormular = null;     // Link zum Formular, wird nach dem Login aus Supabase geladen
  var einlFormularGeladen = false;
  var einlGeaendert = false;   // Text wurde von Hand angepasst: nicht mehr automatisch überschreiben

  function einladungText(kind) {
    var seite = (cfg.seite || "https://cevischwilen.ch").replace(/\/+$/, "");
    var wer = kind || "euer Kind";
    var name = (profil && profil.vorname) || "";
    if (profil && profil.cevi_name) name += (name ? " v/o " : "") + profil.cevi_name;
    var z = [
      kind ? "Liebe Eltern von " + kind : "Liebe Eltern",
      "",
      "Herzlich willkommen im Cevi Schönholzerswilen-Wuppenau! Wir freuen uns sehr, dass " + wer + " bei uns dabei ist.",
      "",
      "Das Wichtigste auf einen Blick:",
      "• Jahresprogramm 2027: als PDF im Anhang",
      "• Alle Termine auch online: " + seite + "/daten-und-orte.html",
      "• So läuft ein Cevinachmittag ab: " + seite + "/programm.html",
      "• Kurzfristige Änderungen in unserer WhatsApp-Community: " + (cfg.whatsapp || ""),
      "• Alles Weitere auf unserer Website: " + seite,
      "",
      "Damit wir " + wer + " in die passende Gruppe einteilen und euch erreichen können, tragt bitte kurz die Angaben ein (dauert etwa zwei Minuten):",
      einlFormular || "[Link zum Formular fehlt: bitte bei der Abteilungsleitung melden]",
      "",
      "Ihr müsst euer Kind nirgends sonst anmelden. Bei Fragen meldet euch einfach bei mir.",
      "",
      "Herzliche Grüsse",
      name,
      "Cevi Schönholzerswilen-Wuppenau"
    ];
    return z.join("\n");
  }

  function einladungAdresse() {
    var t = $("lb-einl-kontakt").value.trim();
    return /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[A-Za-z]{2,}$/.test(t) ? t : "";
  }

  function einladungVorlage() {
    $("lb-einl-text").value = einladungText($("lb-einl-kind").value.trim());
    einlGeaendert = false;
    zeige("lb-einl-zurueck", false);
  }

  function einladungHinweis() {
    var roh = $("lb-einl-kontakt").value.trim(), an = einladungAdresse();
    $("lb-einl-hinweis").textContent = an ? "Die Einladung mit Jahresprogramm (PDF) geht an " + an + "."
      : roh ? "Bitte eine E-Mail-Adresse eingeben, z. B. name@beispiel.ch. Telefonnummern gehen nicht."
      : "Gib die E-Mail-Adresse der Eltern ein.";
  }

  async function einladungSenden() {
    var an = einladungAdresse(), text = $("lb-einl-text").value, knopf = $("lb-einl-senden");
    var hinweis = $("lb-einl-hinweis");
    if (!an) { einladungHinweis(); $("lb-einl-kontakt").focus(); return; }
    if (text.indexOf("[Link zum Formular fehlt") !== -1) {
      meldung("Der Link zum Formular fehlt in der Nachricht. Lade die Seite neu oder melde dich bei der Abteilungsleitung.", "fehler");
      return;
    }
    knopf.disabled = true;
    hinweis.textContent = "Wird gesendet …";
    var fehler = "";
    try {
      var r = await sb.functions.invoke(cfg.einladungFunktion, { body: { an: an, text: text } });
      if (r.error) {
        fehler = "Senden hat nicht geklappt. Versuch es nochmals.";
        try { var j = await r.error.context.json(); if (j && j.fehler) fehler = j.fehler; } catch (e) { /* Standardtext */ }
      }
    } catch (e) { fehler = "Keine Verbindung. Versuch es nochmals."; }
    knopf.disabled = false;
    if (fehler) { einladungHinweis(); meldung(fehler, "fehler"); return; }
    $("lb-einl-form").reset();
    einladungVorlage();
    hinweis.textContent = "Einladung mit Jahresprogramm (PDF) an " + an + " verschickt.";
    meldung("Einladung verschickt.", "ok");
  }

  function einladenEinrichten() {
    $("lb-einl-form").addEventListener("submit", function (e) { e.preventDefault(); einladungSenden(); });
    $("lb-einl-kontakt").addEventListener("input", einladungHinweis);
    $("lb-einl-kind").addEventListener("input", function () {
      if (!einlGeaendert) einladungVorlage();
    });
    $("lb-einl-text").addEventListener("input", function () {
      einlGeaendert = true;
      zeige("lb-einl-zurueck", true);
    });
    $("lb-einl-zurueck").addEventListener("click", einladungVorlage);
  }

  async function einladenStart() {
    if (!einlGeaendert) einladungVorlage();
    einladungHinweis();
    if (einlFormularGeladen) return;
    var r = await sb.from("einstellungen").select("wert").eq("schluessel", "eltern_formular").maybeSingle();
    if (r.error) { meldung("Der Formular-Link konnte nicht geladen werden. Bitte versuche es später nochmals.", "fehler"); return; }
    einlFormularGeladen = true;
    einlFormular = r.data && r.data.wert ? r.data.wert : null;
    if (!einlGeaendert) einladungVorlage();
  }

  /* Beim Abmelden alles löschen, damit auf einem gemeinsam genutzten Gerät nichts stehen bleibt */
  function einladenLeeren() {
    einlFormular = null; einlFormularGeladen = false;
    $("lb-einl-form").reset();
    einlGeaendert = false;
    zeige("lb-einl-zurueck", false);
  }

  /* ---------- Passwort ---------- */

  async function passwortSpeichern(e) {
    e.preventDefault();
    var erstesPasswort = !profil.pw_gesetzt;
    var a = $("lb-pw-neu").value, b = $("lb-pw-neu2").value;
    if (a.length < 10) { meldung("Das Passwort braucht mindestens 10 Zeichen.", "fehler"); return; }
    if (a !== b) { meldung("Die beiden Passwörter sind nicht gleich.", "fehler"); return; }
    var btn = e.target.querySelector("button[type=submit]");
    beschaeftigt(btn, true);
    var r = await sb.auth.updateUser({ password: a });
    if (r.error) {
      beschaeftigt(btn, false);
      var schwach = /weak|short|least|different|same/i.test(r.error.message || "");
      meldung(schwach ? "Dieses Passwort ist nicht erlaubt (zu kurz, zu einfach oder gleich wie das alte). Wähle ein anderes." : fehlertext(r.error), "fehler");
      return;
    }
    var f = await sb.rpc("passwort_gesetzt");
    beschaeftigt(btn, false);
    if (f.error) { meldung(fehlertext(f.error), "fehler"); return; }
    profil.pw_gesetzt = true;
    $("lb-pw-form").reset();
    meldung("Dein Passwort wurde gespeichert.", "ok");
    appZeigen(erstesPasswort ? "meine" : "einstellungen");
  }

  /* ---------- Meine Abmeldungen ---------- */

  var meineDaten = null;   // { progs, abm } für das Filtern ohne neues Laden

  async function ladeMeine() {
    var box = $("lb-programme");
    leeren(box);
    box.appendChild(el("p", "form-note", "Lade Programme …"));
    var results = await Promise.all([
      sb.from("programme").select("id,datum,titel,beschreibung,sichtbar_fuer").gte("datum", heute()).order("datum"),
      sb.from("abmeldungen").select("id,programm_id,grund").eq("user_id", profil.id)
    ]);
    var progs = results[0], mine = results[1];
    leeren(box);
    if (progs.error || mine.error) { meldung(fehlertext(progs.error || mine.error), "fehler"); return; }
    var nachProgramm = {};
    mine.data.forEach(function (a) { nachProgramm[a.programm_id] = a; });
    meineDaten = { progs: progs.data, abm: nachProgramm };
    meineFilter.setzeOptionen("fuer", fuerOptionen(progs.data));
    meineZeigen();
  }

  function meineZeigen() {
    var box = $("lb-programme");
    leeren(box);
    if (!meineDaten) return;
    if (!meineDaten.progs.length) {
      box.appendChild(el("p", "hinweis", "Aktuell sind keine kommenden Programme eingetragen."));
      filterInfo("lb-meine-info", meineFilter, 0, 0, "Programme");
      return;
    }
    var f = meineFilter.werte;
    var treffer = meineDaten.progs.filter(function (p) {
      var abm = meineDaten.abm[p.id];
      if (f.status.length && f.status.indexOf(abm ? "abgemeldet" : "offen") < 0) return false;
      if (f.fuer.length && f.fuer.indexOf(p.sichtbar_fuer || "alle") < 0) return false;
      if (f.zeit !== "alle" && p.datum > inTagen(+f.zeit)) return false;
      return textTrifft(f.suche, p.titel + " " + (p.beschreibung || ""));
    });
    treffer.forEach(function (p) { box.appendChild(programmKarte(p, meineDaten.abm[p.id])); });
    if (!treffer.length) box.appendChild(el("p", "hinweis", "Kein Programm passt zu deinen Filtern."));
    filterInfo("lb-meine-info", meineFilter, treffer.length, meineDaten.progs.length, "Programme");
  }

  function programmKarte(p, abm) {
    var karte = el("article", "card lb-prog" + (abm ? " lb-abgemeldet" : ""));
    var kopf = el("div", "lb-prog-kopf");
    var titel = el("div");
    titel.appendChild(el("p", "lb-datum", datumText(p.datum)));
    titel.appendChild(el("h3", null, p.titel));
    kopf.appendChild(titel);
    /* Rechts oben, immer am gleichen Ort: zuerst der Knopf (Abmelden usw.), darunter Status und Zielgruppe */
    var seite = el("div", "lb-prog-seite");
    kopf.appendChild(seite);
    karte.appendChild(kopf);
    if (p.beschreibung) karte.appendChild(el("p", "form-note", p.beschreibung));

    if (abm) {
      var g = el("p", "lb-grund");
      g.appendChild(el("strong", null, "Dein Grund: "));
      g.appendChild(document.createTextNode(abm.grund));
      karte.appendChild(g);
      var wieder = el("button", "btn btn-outline btn-klein", "Doch wieder anmelden");
      wieder.type = "button";
      wieder.addEventListener("click", function () { wiederAnmelden(abm, wieder); });
      seite.appendChild(wieder);
    } else if (abmeldenOffen(p)) {
      var oeffnen = el("button", "btn btn-primary btn-klein", "Abmelden");
      oeffnen.type = "button";
      oeffnen.setAttribute("aria-expanded", "false");
      var form = abmeldeFormular(p, function () { form.hidden = true; oeffnen.setAttribute("aria-expanded", "false"); oeffnen.focus(); });
      form.hidden = true;
      oeffnen.addEventListener("click", function () {
        form.hidden = false; oeffnen.setAttribute("aria-expanded", "true");
        form.querySelector("textarea").focus();
      });
      seite.appendChild(oeffnen);
      karte.appendChild(form);
      var schluss = abmeldeschluss(p.datum);
      if (schluss < p.datum) karte.appendChild(el("p", "form-note", "Abmelden bis " + datumKurzTag(schluss) + ", 23:59 Uhr."));
    } else {
      karte.appendChild(el("p", "form-note", "Die Abmeldefrist ist abgelaufen (Dienstag, 23:59 Uhr). Bitte melde dich bei der Gruppenleitung oder der AL."));
    }
    if (abm) seite.appendChild(el("span", "tag lb-tag-abm", "Abgemeldet"));
    else if (p.sichtbar_fuer) seite.appendChild(el("span", "tag", sichtbarText(p.sichtbar_fuer)));
    return karte;
  }

  function abmeldeFormular(p, abbrechen) {
    var form = el("form", "lb-abmeldeform");
    var id = "grund-" + p.id;
    var wrap = el("div");
    var label = el("label", null, "Grund für die Abmeldung (Pflichtfeld)");
    label.htmlFor = id;
    var ta = el("textarea");
    ta.id = id; ta.required = true; ta.minLength = 3; ta.maxLength = 500; ta.rows = 3;
    ta.placeholder = "z. B. Prüfung, krank, Ferien …";
    wrap.appendChild(label); wrap.appendChild(ta);
    var row = el("div", "btn-row");
    var ok = el("button", "btn btn-primary btn-klein", "Abmeldung speichern"); ok.type = "submit";
    var no = el("button", "btn btn-outline btn-klein", "Abbrechen"); no.type = "button";
    no.addEventListener("click", abbrechen);
    row.appendChild(ok); row.appendChild(no);
    form.appendChild(wrap); form.appendChild(row);
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var grund = ta.value.trim();
      if (grund.length < 3) { meldung("Bitte gib einen Grund an (mindestens 3 Zeichen).", "fehler"); ta.focus(); return; }
      beschaeftigt(ok, true);
      var r = await sb.from("abmeldungen").insert({ programm_id: p.id, user_id: profil.id, grund: grund });
      beschaeftigt(ok, false);
      if (r.error) { meldung(fehlertext(r.error), "fehler"); if (r.error.code === "23505") ladeMeine(); return; }
      meldung("Du bist für «" + p.titel + "» abgemeldet.", "ok");
      ladeMeine();
    });
    return form;
  }

  async function wiederAnmelden(abm, btn) {
    beschaeftigt(btn, true);
    var r = await sb.from("abmeldungen").delete().eq("id", abm.id);
    beschaeftigt(btn, false);
    if (r.error) { meldung(fehlertext(r.error), "fehler"); return; }
    meldung("Du bist wieder angemeldet.", "ok");
    ladeMeine();
  }

  /* ---------- Leiterliste (AL und Gruppenleitung) ---------- */

  var listeDaten = [];

  function datumKurz(iso) {
    if (!iso) return "";
    var t = iso.split("-");
    return t[2] + "." + t[1] + "." + t[0];
  }

  function adresse(p) {
    return [p.strasse, p.ort].filter(Boolean).join(", ");
  }

  async function ladeListe() {
    var tbody = $("lb-liste-tabelle").tBodies[0];
    leeren(tbody);
    var r = await sb.from("profiles")
      .select("username,vorname,nachname,cevi_name,rolle,gruppe,email,telefon,handy,strasse,ort,geburtsdatum");
    if (r.error) { meldung(fehlertext(r.error), "fehler"); return; }
    listeDaten = r.data.slice().sort(function (a, b) {
      return (a.cevi_name || a.vorname).localeCompare(b.cevi_name || b.vorname, "de");
    });
    listeDaten.forEach(function (p) {
      var tr = el("tr");
      tr.appendChild(el("td", null, p.cevi_name || ""));
      tr.appendChild(el("td", null, (p.vorname + " " + (p.nachname || "")).trim()));
      tr.appendChild(el("td", null, [RollenText[p.rolle], p.gruppe].filter(function (x) { return x && x !== "Leiter/-in"; }).join(" · ")));
      tr.appendChild(el("td", null, p.handy || p.telefon || ""));
      tr.appendChild(el("td", null, p.email || ""));
      tr.appendChild(el("td", null, adresse(p)));
      tr.appendChild(el("td", null, datumKurz(p.geburtsdatum)));
      tbody.appendChild(tr);
    });
  }

  /* CSV für Excel: Semikolon, UTF-8 mit BOM. Zellen, die Excel als Formel lesen könnte, bekommen ein ' davor. */
  function csvZelle(wert) {
    var t = wert == null ? "" : String(wert);
    if (/^[=+\-@\t\r]/.test(t) && !/^[+\-]?[\d\s()\/.\-]+$/.test(t)) t = "'" + t;
    return /[;"\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  }

  function listeExportieren() {
    if (!listeDaten.length) { meldung("Die Liste ist leer oder noch nicht geladen.", "fehler"); return; }
    var kopf = ["Nachname", "Vorname", "Ceviname", "Email", "Strasse", "Ort", "Telefon", "Handy", "Geburtsdatum", "Rolle", "Gruppe", "Benutzername"];
    var zeilen = [kopf].concat(listeDaten.map(function (p) {
      return [p.nachname, p.vorname, p.cevi_name, p.email, p.strasse, p.ort, p.telefon, p.handy,
        datumKurz(p.geburtsdatum), RollenText[p.rolle], p.gruppe, p.username];
    }));
    var text = "\ufeff" + zeilen.map(function (z) { return z.map(csvZelle).join(";"); }).join("\r\n") + "\r\n";
    var url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    var a = document.createElement("a");
    a.href = url;
    a.download = "Leiterliste-" + heute() + ".csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    meldung("Die Leiterliste wurde heruntergeladen. Bitte lösche die Datei nach Gebrauch.", "ok");
  }

  /* ---------- Übersicht (AL und Gruppenleitung) ---------- */

  var uebersichtDaten = null;   // { progs, nach } für das Filtern ohne neues Laden

  async function ladeUebersicht() {
    var box = $("lb-uebersicht");
    leeren(box);
    box.appendChild(el("p", "form-note", "Lade Übersicht …"));
    var alle = $("lb-vergangene").checked;
    var q = sb.from("programme").select("id,datum,titel,beschreibung,sichtbar_fuer").order("datum", { ascending: !alle });
    q = alle ? q.lt("datum", heute()).gte("datum", vorTagen(180)) : q.gte("datum", heute());
    var progs = await q;
    if (progs.error) { leeren(box); meldung(fehlertext(progs.error), "fehler"); return; }
    var ids = progs.data.map(function (p) { return p.id; });
    var abm = ids.length
      ? await sb.from("abmeldungen")
          .select("id,programm_id,user_id,grund,created_at,profiles(vorname,nachname,cevi_name,gruppe)")
          .in("programm_id", ids)
      : { data: [] };
    if (abm.error) { leeren(box); meldung(fehlertext(abm.error), "fehler"); return; }
    var nach = {}, personen = {}, gruppen = {};
    abm.data.forEach(function (a) {
      (nach[a.programm_id] = nach[a.programm_id] || []).push(a);
      personen[a.user_id] = anzeigeName(a.profiles);
      gruppen[(a.profiles && a.profiles.gruppe) || "ohne"] = true;
    });
    uebersichtDaten = { progs: progs.data, nach: nach, alle: alle };
    uebersichtFilter.setzeOptionen("fuer", fuerOptionen(progs.data));
    uebersichtFilter.setzeOptionen("person", Object.keys(personen)
      .sort(function (x, y) { return personen[x].localeCompare(personen[y], "de"); })
      .map(function (id) { return { wert: id, text: personen[id] }; }));
    uebersichtFilter.setzeOptionen("pgruppe", Object.keys(gruppen).sort().map(function (g) {
      return { wert: g, text: g === "ohne" ? "Ohne Gruppe" : g };
    }));
    uebersichtZeigen();
  }

  function uebersichtZeigen() {
    var box = $("lb-uebersicht");
    leeren(box);
    if (!uebersichtDaten) return;
    var d = uebersichtDaten, f = uebersichtFilter.werte;
    if (!d.progs.length) {
      box.appendChild(el("p", "hinweis", d.alle ? "Keine vergangenen Programme in den letzten 6 Monaten." : "Keine kommenden Programme eingetragen. Lege unten eines an."));
      filterInfo("lb-uebersicht-info", uebersichtFilter, 0, 0, "Programme");
      return;
    }
    var nurPerson = f.person || f.pgruppe.length;
    var gezeigt = 0;
    d.progs.forEach(function (p) {
      var liste = (d.nach[p.id] || []).filter(function (a) {
        var g = (a.profiles && a.profiles.gruppe) || "ohne";
        return (!f.person || a.user_id === f.person) && (!f.pgruppe.length || f.pgruppe.indexOf(g) >= 0);
      });
      if (f.abm === "mit" && !liste.length) return;
      if (f.abm === "ohne" && (d.nach[p.id] || []).length) return;
      if (nurPerson && f.abm !== "ohne" && !liste.length) return;
      if (f.fuer.length && f.fuer.indexOf(p.sichtbar_fuer || "alle") < 0) return;
      if (f.zeit !== "alle" && (d.alle ? p.datum < vorTagen(+f.zeit) : p.datum > inTagen(+f.zeit))) return;
      if (!textTrifft(f.suche, p.titel + " " + (p.beschreibung || ""))) return;
      gezeigt++;
      box.appendChild(uebersichtKarte(p, liste));
    });
    if (!gezeigt) box.appendChild(el("p", "hinweis", "Kein Programm passt zu den Filtern."));
    filterInfo("lb-uebersicht-info", uebersichtFilter, gezeigt, d.progs.length, "Programme");
  }

  function sichtbarText(s) {
    return s === "al" ? "Nur AL" : "Nur " + s;
  }

  function vorTagen(n) {
    var d = new Date(); d.setDate(d.getDate() - n);
    return d.toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
  }

  function inTagen(n) { return vorTagen(-n); }

  function anzeigeName(pr) {
    if (!pr) return "Unbekannt";
    var n = (pr.vorname + " " + (pr.nachname || "")).trim();
    return pr.cevi_name ? pr.cevi_name + " (" + n + ")" : n;
  }

  function uebersichtKarte(p, liste) {
    var karte = el("article", "card lb-prog");
    var kopf = el("div", "lb-prog-kopf");
    var titel = el("div");
    titel.appendChild(el("p", "lb-datum", datumText(p.datum)));
    titel.appendChild(el("h3", null, p.titel));
    kopf.appendChild(titel);
    /* Rechts oben, immer am gleichen Ort: Anzahl Abmeldungen, darunter für wen */
    var seite = el("div", "lb-prog-seite");
    seite.appendChild(el("span", "tag" + (liste.length ? " lb-tag-abm" : ""),
      liste.length === 0 ? "Keine Abmeldungen" : liste.length === 1 ? "1 Abmeldung" : liste.length + " Abmeldungen"));
    if (p.sichtbar_fuer) seite.appendChild(el("span", "tag", sichtbarText(p.sichtbar_fuer)));
    kopf.appendChild(seite);
    karte.appendChild(kopf);

    if (liste.length) {
      liste.sort(function (a, b) { return anzeigeName(a.profiles).localeCompare(anzeigeName(b.profiles), "de"); });
      var ul = el("ul", "lb-abm-liste");
      liste.forEach(function (a) {
        var li = el("li");
        var wer = el("strong", null, anzeigeName(a.profiles));
        li.appendChild(wer);
        if (a.profiles && a.profiles.gruppe) li.appendChild(el("span", "lb-gruppe", " · " + a.profiles.gruppe));
        li.appendChild(el("span", "lb-grund-zeile", "Grund: " + a.grund));
        ul.appendChild(li);
      });
      karte.appendChild(ul);
    }

    var row = el("div", "btn-row");
    var del = el("button", "btn btn-outline btn-klein", "Programm löschen");
    del.type = "button";
    del.addEventListener("click", async function () {
      var n = (uebersichtDaten.nach[p.id] || []).length;
      var hinweis = n ? " Die " + n + " Abmeldung(en) werden dabei auch gelöscht." : "";
      if (!window.confirm("Programm «" + p.titel + "» wirklich löschen?" + hinweis)) return;
      beschaeftigt(del, true);
      var r = await sb.from("programme").delete().eq("id", p.id);
      beschaeftigt(del, false);
      if (r.error) { meldung(fehlertext(r.error), "fehler"); return; }
      meldung("Programm gelöscht.", "ok");
      ladeUebersicht();
    });
    row.appendChild(del);
    karte.appendChild(row);
    return karte;
  }

  async function programmAnlegen(e) {
    e.preventDefault();
    var f = e.target.elements;
    var datum = f.datum.value, titel = f.titel.value.trim(), text = f.beschreibung.value.trim();
    var sichtbar = f.sichtbar.value || null;
    if (!datum || titel.length < 2) { meldung("Bitte Datum und Titel angeben.", "fehler"); return; }
    var btn = e.target.querySelector("button[type=submit]");
    beschaeftigt(btn, true);
    var r = await sb.from("programme").insert({ datum: datum, titel: titel, beschreibung: text || null, sichtbar_fuer: sichtbar });
    beschaeftigt(btn, false);
    if (r.error) { meldung(fehlertext(r.error), "fehler"); return; }
    e.target.reset();
    meldung("Programm «" + titel + "» ist eingetragen.", "ok");
    ladeUebersicht();
  }

  /* ---------- Runder Filterknopf ---------- */

  var meineFilter = null, uebersichtFilter = null;

  function textTrifft(suche, text) {
    var worte = String(suche || "").toLowerCase().split(/\s+/).filter(Boolean);
    var t = String(text || "").toLowerCase();
    return worte.every(function (w) { return t.indexOf(w) >= 0; });
  }

  /* Wer darf das Programm sehen? (leer = alle Leitenden) */
  function fuerOptionen(progs) {
    var vorhanden = {};
    progs.forEach(function (p) { vorhanden[p.sichtbar_fuer || "alle"] = true; });
    return Object.keys(vorhanden).sort(function (a, b) {
      var ra = a === "alle" ? 0 : a === "al" ? 1 : 2, rb = b === "alle" ? 0 : b === "al" ? 1 : 2;
      return ra - rb || a.localeCompare(b, "de");
    }).map(function (w) { return { wert: w, text: w === "alle" ? "Alle Leitenden" : sichtbarText(w) }; });
  }

  function trichterSymbol() {
    var NS = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    var pfad = document.createElementNS(NS, "path");
    pfad.setAttribute("d", "M4 5h16l-6.2 7.6V19l-3.6 1.6v-8z");
    svg.appendChild(pfad);
    return svg;
  }

  /* felder: [{ key, art: "checks" | "radio" | "select" | "text", label, optionen, standard }]
     Gefiltert wird im Browser, über die schon geladenen Programme. */
  function filterBauen(host, name, felder, beiAenderung) {
    var zustand = {}, bereiche = {};
    felder.forEach(function (f) {
      zustand[f.key] = f.art === "checks" ? [] : f.art === "radio" ? f.standard : "";
    });

    var knopf = el("button", "lb-filterknopf");
    knopf.type = "button";
    knopf.setAttribute("aria-expanded", "false");
    knopf.setAttribute("aria-controls", "lb-filterpanel-" + name);
    knopf.setAttribute("aria-label", "Filter");
    knopf.title = "Filter";
    knopf.appendChild(trichterSymbol());
    var zahl = el("span", "lb-filterzahl");
    zahl.hidden = true;
    zahl.setAttribute("aria-hidden", "true");
    knopf.appendChild(zahl);

    var panel = el("div", "lb-filterpanel");
    panel.id = "lb-filterpanel-" + name;
    panel.hidden = true;
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-label", "Filter");

    function istAktiv(f) {
      var w = zustand[f.key];
      return f.art === "checks" ? w.length > 0 : f.art === "radio" ? w !== f.standard : String(w).trim() !== "";
    }
    function aktiv() { return felder.filter(istAktiv).length; }

    function badge() {
      var n = aktiv();
      zahl.hidden = n === 0;
      zahl.textContent = String(n);
      knopf.classList.toggle("aktiv", n > 0);
      knopf.setAttribute("aria-label", n ? "Filter (" + n + " aktiv)" : "Filter");
    }
    function geaendert() { badge(); beiAenderung(); }

    function bereichZeichnen(f) {
      var fs = bereiche[f.key] || (bereiche[f.key] = el("fieldset"));
      leeren(fs);
      fs.appendChild(el("legend", null, f.label));
      var opts = f.optionen || [];
      fs.hidden = (f.art === "checks" && opts.length < 2) || (f.art === "select" && opts.length < 1);
      if (f.art === "text") {
        var inp = el("input");
        inp.type = "search"; inp.maxLength = 60; inp.value = zustand[f.key];
        inp.setAttribute("aria-label", f.label);
        inp.addEventListener("input", function () { zustand[f.key] = inp.value; geaendert(); });
        fs.appendChild(inp);
      } else if (f.art === "select") {
        var sel = el("select");
        sel.setAttribute("aria-label", f.label);
        var alle = el("option", null, "Alle"); alle.value = ""; sel.appendChild(alle);
        opts.forEach(function (o) { var oe = el("option", null, o.text); oe.value = o.wert; sel.appendChild(oe); });
        sel.value = zustand[f.key];
        sel.addEventListener("change", function () { zustand[f.key] = sel.value; geaendert(); });
        fs.appendChild(sel);
      } else {
        opts.forEach(function (o) {
          var lab = el("label", "lb-check");
          var inp = el("input");
          inp.type = f.art === "radio" ? "radio" : "checkbox";
          inp.name = "lb-f-" + name + "-" + f.key;
          inp.value = o.wert;
          inp.checked = f.art === "radio" ? zustand[f.key] === o.wert : zustand[f.key].indexOf(o.wert) >= 0;
          inp.addEventListener("change", function () {
            if (f.art === "radio") zustand[f.key] = o.wert;
            else {
              var i = zustand[f.key].indexOf(o.wert);
              if (inp.checked && i < 0) zustand[f.key].push(o.wert);
              if (!inp.checked && i >= 0) zustand[f.key].splice(i, 1);
            }
            geaendert();
          });
          lab.appendChild(inp);
          lab.appendChild(el("span", null, o.text));
          fs.appendChild(lab);
        });
      }
    }

    felder.forEach(function (f) { bereichZeichnen(f); panel.appendChild(bereiche[f.key]); });

    var fuss = el("div", "lb-filterfuss");
    var reset = el("button", "btn btn-outline btn-klein", "Zurücksetzen");
    reset.type = "button";
    var fertig = el("button", "btn btn-primary btn-klein", "Fertig");
    fertig.type = "button";
    fuss.appendChild(reset); fuss.appendChild(fertig);
    panel.appendChild(fuss);

    function offen(an) {
      panel.hidden = !an;
      knopf.setAttribute("aria-expanded", an ? "true" : "false");
    }
    knopf.addEventListener("click", function () { offen(panel.hidden); });
    fertig.addEventListener("click", function () { offen(false); knopf.focus(); });
    reset.addEventListener("click", function () { zuruecksetzen(); });
    document.addEventListener("click", function (e) { if (!panel.hidden && !host.contains(e.target)) offen(false); });
    host.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !panel.hidden) { offen(false); knopf.focus(); }
    });

    host.appendChild(knopf);
    host.appendChild(panel);

    function zuruecksetzen() {
      felder.forEach(function (f) {
        zustand[f.key] = f.art === "checks" ? [] : f.art === "radio" ? f.standard : "";
        bereichZeichnen(f);
      });
      geaendert();
    }

    return {
      werte: zustand,
      aktiv: aktiv,
      zuruecksetzen: zuruecksetzen,
      /* Auswahl neu setzen (z. B. nach dem Laden); alte Wahl bleibt, soweit es sie noch gibt */
      setzeOptionen: function (key, optionen) {
        var f = felder.filter(function (x) { return x.key === key; })[0];
        f.optionen = optionen;
        var gueltig = optionen.map(function (o) { return o.wert; });
        if (f.art === "checks") zustand[key] = zustand[key].filter(function (w) { return gueltig.indexOf(w) >= 0; });
        else if (f.art === "select" && gueltig.indexOf(zustand[key]) < 0) zustand[key] = "";
        bereichZeichnen(f);
        badge();
      }
    };
  }

  var ZEIT_OPTIONEN = [
    { wert: "alle", text: "Alle" }, { wert: "7", text: "7 Tage" },
    { wert: "30", text: "30 Tage" }, { wert: "90", text: "3 Monate" }
  ];

  function filterEinrichten() {
    meineFilter = filterBauen($("lb-filter-meine"), "meine", [
      { key: "status", art: "checks", label: "Status", optionen: [
        { wert: "offen", text: "Noch nicht abgemeldet" }, { wert: "abgemeldet", text: "Abgemeldet" }] },
      { key: "fuer", art: "checks", label: "Für wen", optionen: [] },
      { key: "zeit", art: "radio", label: "Zeitraum (ab heute)", standard: "alle", optionen: ZEIT_OPTIONEN },
      { key: "suche", art: "text", label: "Suche im Titel" }
    ], meineZeigen);
    uebersichtFilter = filterBauen($("lb-filter-uebersicht"), "uebersicht", [
      { key: "abm", art: "radio", label: "Abmeldungen", standard: "alle", optionen: [
        { wert: "alle", text: "Alle Programme" }, { wert: "mit", text: "Nur mit Abmeldungen" }, { wert: "ohne", text: "Nur ohne Abmeldungen" }] },
      { key: "person", art: "select", label: "Person", optionen: [] },
      { key: "pgruppe", art: "checks", label: "Gruppe der Person", optionen: [] },
      { key: "fuer", art: "checks", label: "Für wen ist das Programm", optionen: [] },
      { key: "zeit", art: "radio", label: "Zeitraum", standard: "alle", optionen: ZEIT_OPTIONEN },
      { key: "suche", art: "text", label: "Suche im Titel" }
    ], uebersichtZeigen);
  }

  function filterInfo(id, filter, treffer, gesamt, wort) {
    var p = $(id);
    leeren(p);
    if (!filter.aktiv()) { p.hidden = true; return; }
    p.hidden = false;
    p.appendChild(document.createTextNode(treffer + " von " + gesamt + " " + wort + " werden angezeigt. "));
    var b = el("button", null, "Filter zurücksetzen");
    b.type = "button";
    b.addEventListener("click", function () { filter.zuruecksetzen(); });
    p.appendChild(b);
  }

  /* ---------- Anwesenheit ---------- */

  function leiterName(r) { return r.cevi_name ? r.cevi_name + " (" + r.vorname + ")" : r.vorname; }

  async function anwesenheitStart() {
    var tage = istAL ? 90 : 14;
    var r = await sb.from("programme").select("id,datum,titel,sichtbar_fuer")
      .lte("datum", heute()).gte("datum", vorTagen(tage)).order("datum", { ascending: false });
    if (r.error) { meldung(fehlertext(r.error), "fehler"); return; }
    var sel = $("lb-anw-programm"), alt = sel.value;
    leeren(sel);
    r.data.forEach(function (p) {
      var o = el("option", null, datumKurz(p.datum) + " – " + p.titel + (p.sichtbar_fuer ? " (" + sichtbarText(p.sichtbar_fuer) + ")" : ""));
      o.value = p.id;
      sel.appendChild(o);
    });
    zeige("lb-anw-leer", !r.data.length);
    zeige("lb-anw-karte", false);
    zeige("lb-anw-programm", r.data.length > 0);
    if (!r.data.length) return;
    if (alt && r.data.some(function (p) { return p.id === alt; })) sel.value = alt;
    await anwesenheitLaden();
  }

  function anwesenheitSumme(liste) {
    var erwartet = liste.filter(function (x) { return !x.abgemeldet; });
    var da = erwartet.filter(function (x) { return x.cb.checked; }).length;
    $("lb-anw-summe").textContent = da + " von " + erwartet.length + " anwesend";
  }

  async function anwesenheitLaden() {
    var id = $("lb-anw-programm").value;
    if (!id) return;
    var res = await Promise.all([
      sb.rpc("anwesenheit_liste", { p_programm: id }),
      sb.rpc("anwesenheit_status", { p_programm: id })
    ]);
    if ($("lb-anw-programm").value !== id) return;   // inzwischen ein anderes Programm gewählt
    if (res[0].error || res[1].error) { zeige("lb-anw-karte", false); meldung(fehlertext(res[0].error || res[1].error), "fehler"); return; }

    var ul = $("lb-anw-liste"), abm = $("lb-anw-abm");
    leeren(ul); leeren(abm);
    var zeilen = [];
    var abgemeldete = res[0].data.filter(function (x) { return x.abgemeldet; });
    res[0].data.filter(function (x) { return !x.abgemeldet; }).forEach(function (x) {
      var li = el("li", x.anwesend ? "da" : "");
      var lab = el("label");
      var cb = el("input");
      cb.type = "checkbox"; cb.checked = !!x.anwesend;
      lab.appendChild(cb);
      lab.appendChild(el("span", null, leiterName(x)));
      if (x.gruppe) lab.appendChild(el("span", "lb-gruppe", "· " + x.gruppe));
      li.appendChild(lab);
      ul.appendChild(li);
      var zeile = { abgemeldet: false, cb: cb };
      zeilen.push(zeile);
      cb.addEventListener("change", async function () {
        var da = cb.checked;
        cb.disabled = true;
        var r = await sb.rpc("anwesenheit_setzen", { p_programm: id, p_user: x.user_id, p_da: da });
        cb.disabled = false;
        if (r.error) { cb.checked = !da; meldung(fehlertext(r.error), "fehler"); return; }
        li.classList.toggle("da", da);
        anwesenheitSumme(zeilen);
      });
    });
    if (!zeilen.length) ul.appendChild(el("li", "form-note", "Bei diesem Programm wird niemand erwartet."));
    abgemeldete.forEach(function (x) {
      var li = el("li");
      li.appendChild(el("strong", null, leiterName(x)));
      if (x.grund) li.appendChild(el("span", "lb-grund-zeile", "Grund: " + x.grund));
      abm.appendChild(li);
    });
    zeige("lb-anw-abm-box", abgemeldete.length > 0);
    anwesenheitSumme(zeilen);

    var st = res[1].data && res[1].data[0];
    var zu = !!(st && st.abgeschlossen);
    $("lb-anw-status").textContent = zu
      ? "Die Liste ist abgeschlossen (von " + st.von + ", " + datumKurz(String(st.am).slice(0, 10)) + "). Sie zählt in der Auswertung."
      : "Die Liste ist noch nicht abgeschlossen. Erst abgeschlossene Listen zählen in der Auswertung.";
    zeige("lb-anw-abschliessen", !zu);
    zeige("lb-anw-karte", true);
  }

  async function anwesenheitAbschliessen() {
    var id = $("lb-anw-programm").value;
    var btn = $("lb-anw-abschliessen");
    if (!id) return;
    beschaeftigt(btn, true);
    var r = await sb.rpc("anwesenheit_abschliessen", { p_programm: id });
    beschaeftigt(btn, false);
    if (r.error) { meldung(fehlertext(r.error), "fehler"); return; }
    meldung("Die Liste ist abgeschlossen.", "ok");
    anwesenheitLaden();
  }

  /* ---------- Auswertung Anwesenheit (nur AL) ---------- */

  function auswertungStart() {
    var sel = $("lb-ausw-jahr");
    if (!sel.options.length) {
      var j = new Date().getFullYear();
      [j - 1, j, j + 1].forEach(function (y) {
        var o = el("option", null, String(y)); o.value = String(y); sel.appendChild(o);
      });
      sel.value = String(j);
    }
    auswertungLaden();
  }

  async function auswertungLaden() {
    var jahr = +$("lb-ausw-jahr").value;
    var res = await Promise.all([
      sb.rpc("anwesenheit_auswertung", { p_jahr: jahr }),
      sb.rpc("anwesenheit_fehlt", { p_jahr: jahr }),
      sb.rpc("anwesenheit_offen", { p_jahr: jahr })
    ]);
    if (+$("lb-ausw-jahr").value !== jahr) return;
    var fehler = res[0].error || res[1].error || res[2].error;
    if (fehler) { meldung(fehlertext(fehler), "fehler"); return; }
    var tbody = $("lb-ausw-tabelle").tBodies[0];
    leeren(tbody);
    var fehlt = {};
    res[1].data.forEach(function (x) { (fehlt[x.user_id] = fehlt[x.user_id] || []).push(datumKurz(x.datum) + " " + x.titel); });
    res[0].data.forEach(function (x) {
      var tr = el("tr");
      tr.appendChild(el("td", null, anzeigeName(x)));
      tr.appendChild(el("td", "zahl" + (x.ohne_abmeldung ? " lb-zahl-rot" : ""), String(x.ohne_abmeldung)));
      tr.appendChild(el("td", null, x.gruppe || ""));
      tr.appendChild(el("td", "zahl", String(x.erwartet)));
      tr.appendChild(el("td", "zahl", String(x.anwesend)));
      tr.appendChild(el("td", "zahl", String(x.abgemeldet)));
      tr.appendChild(el("td", null, (fehlt[x.user_id] || []).join("; ")));
      tbody.appendChild(tr);
    });
    zeige("lb-ausw-wrap", res[0].data.length > 0);
    zeige("lb-ausw-leer", res[0].data.length === 0);
    var offen = $("lb-ausw-offen");
    var o = res[2].data;
    if (o.length) {
      offen.textContent = "Noch nicht abgeschlossen (zählen noch nicht): " +
        o.map(function (x) { return datumKurz(x.datum) + " " + x.titel; }).join("; ");
    }
    offen.hidden = !o.length;
  }

  start();
})();
