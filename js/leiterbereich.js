/* Leiterbereich: Login, Abmeldungen, Einstellungen, Übersicht und Leiterliste für AL und Gruppenleitung.
   Alle Zugriffsregeln erzwingt die Datenbank (supabase/schema.sql). Dieses Skript ist nur die
   Oberfläche. Texte aus der Datenbank werden ausschliesslich mit textContent eingefügt. */
(function () {
  "use strict";

  var cfg = window.LEITERBEREICH || {};
  var $ = function (id) { return document.getElementById(id); };
  var sb = null;          // Supabase-Client
  var profil = null;      // eigenes Profil
  var istFuehrung = false;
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
      return "Das ist nicht erlaubt. Das Programm liegt vielleicht schon in der Vergangenheit.";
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

  function ansicht(name) {
    zeige("lb-setup", name === "setup");
    zeige("lb-login", name === "login");
    zeige("lb-pw-card", name === "passwort");
    zeige("lb-app", name === "app");
  }

  function passwortAnsicht(erstes) {
    $("lb-pw-titel").textContent = erstes ? "Wähle dein eigenes Passwort" : "Passwort ändern";
    $("lb-pw-text").textContent = erstes
      ? "Du bist zum ersten Mal hier. Das Startpasswort kennt die Abteilungsleitung, darum brauchst du jetzt ein eigenes, das nur du kennst."
      : "Das neue Passwort gilt ab sofort.";
    zeige("lb-pw-abbrechen", !erstes);
    $("lb-pw-form").reset();
    ansicht("passwort");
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
      if (event === "SIGNED_OUT") setTimeout(function () { profil = null; ansicht("login"); }, 0);
    });

    sb.auth.getSession().then(function (r) {
      if (r.data && r.data.session) laden(); else ansicht("login");
    });

    $("lb-login-form").addEventListener("submit", einloggen);
    $("lb-pw-form").addEventListener("submit", passwortSpeichern);
    $("lb-pw-abbrechen").addEventListener("click", function () { ansicht("app"); });
    $("lb-pw-aendern").addEventListener("click", function () { passwortAnsicht(false); });
    $("lb-logout").addEventListener("click", ausloggen);
    $("lb-tab-meine-btn").addEventListener("click", function () { tab("meine"); });
    $("lb-tab-einstellungen-btn").addEventListener("click", function () { tab("einstellungen"); });
    $("lb-tab-uebersicht-btn").addEventListener("click", function () { tab("uebersicht"); });
    $("lb-tab-liste-btn").addEventListener("click", function () { tab("liste"); });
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
    laden();
  }

  async function ausloggen() {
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
    ansicht("app");
    tab(zielTab || "meine");
  }

  function tab(name) {
    if (!istFuehrung && (name === "uebersicht" || name === "liste")) name = "meine";
    aktuellerTab = name;
    ["meine", "einstellungen", "uebersicht", "liste"].forEach(function (t) {
      zeige("lb-tab-" + t, t === name);
      $("lb-tab-" + t + "-btn").setAttribute("aria-pressed", t === name ? "true" : "false");
    });
    if (name === "meine") { zeige("lb-gruppe-erst", !profil.gruppe); ladeMeine(); }
    else if (name === "uebersicht") ladeUebersicht();
    else if (name === "liste") ladeListe();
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
    if (!progs.data.length) {
      box.appendChild(el("p", "hinweis", "Aktuell sind keine kommenden Programme eingetragen."));
      return;
    }
    var nachProgramm = {};
    mine.data.forEach(function (a) { nachProgramm[a.programm_id] = a; });
    progs.data.forEach(function (p) { box.appendChild(programmKarte(p, nachProgramm[p.id])); });
  }

  function programmKarte(p, abm) {
    var karte = el("article", "card lb-prog" + (abm ? " lb-abgemeldet" : ""));
    var kopf = el("div", "lb-prog-kopf");
    var titel = el("div");
    titel.appendChild(el("p", "lb-datum", datumText(p.datum)));
    titel.appendChild(el("h3", null, p.titel));
    kopf.appendChild(titel);
    if (abm) kopf.appendChild(el("span", "tag lb-tag-abm", "Abgemeldet"));
    else if (p.sichtbar_fuer) kopf.appendChild(el("span", "tag", sichtbarText(p.sichtbar_fuer)));
    karte.appendChild(kopf);
    if (p.beschreibung) karte.appendChild(el("p", "form-note", p.beschreibung));

    if (abm) {
      var g = el("p", "lb-grund");
      g.appendChild(el("strong", null, "Dein Grund: "));
      g.appendChild(document.createTextNode(abm.grund));
      karte.appendChild(g);
      var row = el("div", "btn-row");
      var wieder = el("button", "btn btn-outline btn-klein", "Doch wieder anmelden");
      wieder.type = "button";
      wieder.addEventListener("click", function () { wiederAnmelden(abm, wieder); });
      row.appendChild(wieder);
      karte.appendChild(row);
    } else {
      var oeffnen = el("button", "btn btn-primary btn-klein", "Abmelden");
      oeffnen.type = "button";
      var form = abmeldeFormular(p, function () { form.hidden = true; oeffnen.hidden = false; });
      form.hidden = true;
      oeffnen.addEventListener("click", function () {
        form.hidden = false; oeffnen.hidden = true;
        form.querySelector("textarea").focus();
      });
      karte.appendChild(oeffnen);
      karte.appendChild(form);
    }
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
          .select("id,programm_id,grund,created_at,profiles(vorname,nachname,cevi_name,gruppe)")
          .in("programm_id", ids)
      : { data: [] };
    leeren(box);
    if (abm.error) { meldung(fehlertext(abm.error), "fehler"); return; }
    if (!progs.data.length) {
      box.appendChild(el("p", "hinweis", alle ? "Keine vergangenen Programme in den letzten 6 Monaten." : "Keine kommenden Programme eingetragen. Lege unten eines an."));
      return;
    }
    var nach = {};
    abm.data.forEach(function (a) { (nach[a.programm_id] = nach[a.programm_id] || []).push(a); });
    progs.data.forEach(function (p) { box.appendChild(uebersichtKarte(p, nach[p.id] || [])); });
  }

  function sichtbarText(s) {
    return s === "al" ? "Nur AL" : "Nur " + s;
  }

  function vorTagen(n) {
    var d = new Date(); d.setDate(d.getDate() - n);
    return d.toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
  }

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
    kopf.appendChild(el("span", "tag" + (liste.length ? " lb-tag-abm" : ""),
      liste.length === 0 ? "Keine Abmeldungen" : liste.length === 1 ? "1 Abmeldung" : liste.length + " Abmeldungen"));
    if (p.sichtbar_fuer) kopf.appendChild(el("span", "tag", sichtbarText(p.sichtbar_fuer)));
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
      var hinweis = liste.length ? " Die " + liste.length + " Abmeldung(en) werden dabei auch gelöscht." : "";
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

  start();
})();
