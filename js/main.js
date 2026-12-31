/* Cevi Schönholzerswilen-Wuppenau – kleines Skript ohne externe Abhängigkeiten */
(function () {
  "use strict";

  /* ---- Mobile Navigation ---- */
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("site-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && nav.classList.contains("open")) {
        nav.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
        toggle.focus();
      }
    });
  }

  /* Ein Tipp auf einen Menüpunkt schliesst das Menü, auch beim Sprung innerhalb derselben Seite */
  document.querySelectorAll("#site-nav a").forEach(function (a) {
    a.addEventListener("click", function () {
      if (nav) nav.classList.remove("open");
      if (toggle) toggle.setAttribute("aria-expanded", "false");
      document.querySelectorAll(".nav-gruppe").forEach(function (g) {
        g.classList.remove("auf");
        g.querySelector(".nav-auf").setAttribute("aria-expanded", "false");
      });
    });
  });

  /* ---- Aufklappmenüs «Termine» und «Über uns»: Maus, Klick, Tastatur ---- */
  var breit = window.matchMedia("(min-width: 1241px)");
  document.querySelectorAll(".nav-gruppe").forEach(function (gruppe) {
    var knopf = gruppe.querySelector(".nav-auf");
    var perMaus = false;
    function setzen(an) {
      gruppe.classList.toggle("auf", an);
      knopf.setAttribute("aria-expanded", an ? "true" : "false");
    }
    knopf.addEventListener("click", function (e) {
      // Wer schon mit der Maus darauf ist, soll das Menü mit einem Klick nicht wieder zumachen
      setzen(perMaus && e.detail > 0 ? true : !gruppe.classList.contains("auf"));
    });
    gruppe.addEventListener("pointerenter", function (e) {
      if (e.pointerType === "mouse" && breit.matches) { perMaus = true; setzen(true); }
    });
    gruppe.addEventListener("pointerleave", function (e) {
      if (e.pointerType === "mouse" && breit.matches) { perMaus = false; setzen(false); }
    });
    gruppe.addEventListener("focusout", function (e) {
      if (breit.matches && e.relatedTarget && !gruppe.contains(e.relatedTarget)) setzen(false);
    });
    gruppe.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && gruppe.classList.contains("auf")) { e.stopPropagation(); setzen(false); knopf.focus(); }
    });
    document.addEventListener("click", function (e) {
      if (breit.matches && !gruppe.contains(e.target)) setzen(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && breit.matches) setzen(false);
    });
    // Auf dem Handy gleich offen zeigen, wenn man schon auf einer dieser Seiten ist
    if (!breit.matches && knopf.classList.contains("ist-hier")) setzen(true);
  });

  /* ---- E-Mail-Adressen (Spamschutz: erst im Browser zusammengesetzt) ---- */
  document.querySelectorAll("a.mail").forEach(function (a) {
    var adr = a.dataset.u + "@" + a.dataset.d;
    a.href = "mailto:" + adr;
    a.textContent = adr;
  });

  /* ---- Bilder, die (noch) fehlen, ausblenden ---- */
  document.querySelectorAll("img[data-optional]").forEach(function (img) {
    function weg() { img.remove(); }
    if (img.complete && img.naturalWidth === 0) weg();
    else img.addEventListener("error", weg);
  });

  /* ---- Google-Kalender: Monatsansicht auf breiten Bildschirmen, Liste auf dem Handy ---- */
  document.querySelectorAll("iframe[data-monat]").forEach(function (f) {
    if (window.matchMedia("(min-width: 800px)").matches) f.src = f.dataset.monat;
  });

  /* ---- Kontaktformular: öffnet das E-Mail-Programm mit ausgefüllter Nachricht ---- */
  var form = document.getElementById("kontaktformular");
  if (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var f = form.elements;
      var betreff = "Anfrage über cevischwilen.ch von " + f.vorname.value + " " + f.nachname.value;
      var text = f.nachricht.value + "\n\n" + f.vorname.value + " " + f.nachname.value + "\n" + f.email.value;
      window.location.href = "mailto:" + form.dataset.u + "@" + form.dataset.d +
        "?subject=" + encodeURIComponent(betreff) + "&body=" + encodeURIComponent(text);
      var ok = document.getElementById("form-ok");
      if (ok) ok.hidden = false;
    });
  }

  /* ---- Befristete Hinweise: data-bis="JJJJ-MM-TT" blendet das Element nach diesem Tag aus ---- */
  document.querySelectorAll("[data-bis]").forEach(function (el) {
    var bis = new Date(el.dataset.bis + "T23:59:59");
    if (!isNaN(bis) && new Date() > bis) el.remove();
  });


  /* ---- "Neu dabei?": Klick öffnet ein Fenster mit dem nächsten Cevinachmittag ----
     Termine von Hand aus dem Cevi-Kalender übernommen (Stand 19.12.2026).
     Format: [Datum, Beginn, Schluss, Name, Treffpunkt (leer = Begegnungsraum)] */
  var BEGEGNUNG = "Begegnungsraum Schönholzerswilen";
  var NACHMITTAGE = [
    ["2027-01-09", "13:45", "17:00", "Gruppenprogramm"],
    ["2027-01-23", "13:45", "17:00", "Alliprogramm"],
    ["2027-02-20", "13:45", "17:00", "Gruppenprogramm"],
    ["2027-03-13", "13:45", "17:00", "Alliprogramm"],
    ["2027-04-17", "13:45", "17:00", "Gruppenprogramm"],
    ["2027-05-01", "13:45", "17:00", "Alliprogramm"],
    ["2027-05-22", "13:45", "17:00", "nur Fröschli (Jungschar: Gruppenweekend 21.–23. Mai)"],
    ["2027-06-05", "13:45", "17:00", "Alliprogramm"],
    ["2027-06-19", "13:45", "17:00", "Gruppenprogramm"],
    ["2027-07-03", "13:45", "17:00", "Badiprogramm", "Freibad Weinfelden, vor der Badi"],
    ["2027-08-28", "13:45", "17:00", "Alliprogramm"],
    ["2027-09-11", "13:45", "17:00", "CEVI-Tag mit Fröschli"],
    ["2027-09-25", "13:45", "17:00", "Alliprogramm"],
    ["2027-10-23", "13:45", "17:00", "nur Fröschli (Jungschar: Herbstwochenende 22.–24. Oktober)"],
    ["2027-11-06", "13:45", "17:00", "Gruppenprogramm"],
    ["2027-11-20", "13:45", "17:00", "Alliprogramm"],
    ["2027-12-04", "16:00", "19:00", "Waldweihnacht"]
  ];
  var TAGE = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
  var MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

  function naechsterNachmittag() {
    var n = new Date();
    var heute = n.getFullYear() + "-" + ("0" + (n.getMonth() + 1)).slice(-2) + "-" + ("0" + n.getDate()).slice(-2);
    for (var i = 0; i < NACHMITTAGE.length; i++) if (NACHMITTAGE[i][0] >= heute) return NACHMITTAGE[i];
    return null;
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  /* Seite "Neu dabei?": nächsten Nachmittag einsetzen (ohne JavaScript bleibt der Standardtext) */
  (function () {
    var nt = naechsterNachmittag();
    var d = document.querySelector("[data-naechster=datum]");
    var z = document.querySelector("[data-naechster=zeit]");
    if (!nt || !d || !z) return;
    var dt = new Date(nt[0] + "T12:00:00");
    d.innerHTML = "";
    d.appendChild(el("strong", "", TAGE[dt.getDay()] + ", " + dt.getDate() + ". " + MONATE[dt.getMonth()] + " " + dt.getFullYear()));
    z.textContent = nt[1] + " – " + nt[2] + " Uhr · " + nt[3] + " · " + (nt[4] || BEGEGNUNG);
  })();

  /* Infoformular: die Edge Function info-mail schickt das Jahresprogramm automatisch.
     Ohne Eintrag in der Config öffnet sich stattdessen das E-Mail-Programm. */
  var info = document.getElementById("infoformular");
  if (info) {
    var ok = document.getElementById("info-ok");
    var meldung = function (text) { if (ok) { ok.textContent = text; ok.hidden = false; } };
    var adresse = info.dataset.u + "@" + info.dataset.d;
    var fehlerText = "Das hat nicht geklappt. Schreib uns bitte direkt an " + adresse + ".";
    info.addEventListener("submit", function (e) {
      e.preventDefault();
      var f = info.elements;
      var name = f.name.value, mail = f.kontakt.value.trim();
      var cfg = window.LEITERBEREICH || {};
      if (!cfg.infoFunktion || !cfg.url) {
        window.location.href = "mailto:" + adresse + "?subject=" + encodeURIComponent("Infos für neue Familie (cevischwilen.ch)") +
          "&body=" + encodeURIComponent("Bitte schickt mir die Infos zum Cevi.\n\nName: " + name + "\nE-Mail: " + mail);
        meldung("Falls sich kein E-Mail-Programm geöffnet hat, schreib uns direkt an " + adresse + ".");
        return;
      }
      var knopf = info.querySelector("button[type=submit]");
      knopf.disabled = true;
      meldung("Wird gesendet …");
      fetch(cfg.url + "/functions/v1/" + cfg.infoFunktion, {
        method: "POST",
        headers: { "Content-Type": "application/json", "apikey": cfg.anonKey, "Authorization": "Bearer " + cfg.anonKey },
        body: JSON.stringify({ name: name, kontakt: mail, website: f.website.value })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; });
      }).then(function (x) {
        knopf.disabled = false;
        if (!x.ok || !x.d.ok) { meldung(x.d.fehler || fehlerText); return; }
        meldung(x.d.schonGesendet
          ? "Diese Adresse hat die Infos in den letzten 24 Stunden schon bekommen. Schau auch im Spam-Ordner nach."
          : "Danke! Das Jahresprogramm ist unterwegs an " + mail + ". Schau auch im Spam-Ordner nach.");
        info.reset();
      }).catch(function () {
        knopf.disabled = false;
        meldung(fehlerText);
      });
    });
  }

  var cta = document.querySelector("a.nav-cta");
  if (cta && typeof HTMLDialogElement === "function") {
    var dlg = null;
    var bauen = function () {
      var t = naechsterNachmittag();
      var d = el("dialog", "termin-popup");
      d.setAttribute("aria-labelledby", "tp-titel");
      var in_ = el("div", "tp-inner");
      var h = el("h2", "", "Neu dabei? Schnupper einfach vorbei!");
      h.id = "tp-titel";
      in_.appendChild(h);
      if (t) {
        var dt = new Date(t[0] + "T12:00:00");
        in_.appendChild(el("p", "tp-label", "Der nächste Cevinachmittag"));
        in_.appendChild(el("p", "tp-datum", TAGE[dt.getDay()] + ", " + dt.getDate() + ". " + MONATE[dt.getMonth()] + " " + dt.getFullYear()));
        in_.appendChild(el("p", "tp-zeit", t[1] + " – " + t[2] + " Uhr · " + t[3] + " · " + (t[4] || BEGEGNUNG)));
      } else {
        in_.appendChild(el("p", "tp-label", "Die nächsten Termine findest du im Kalender."));
      }
      in_.appendChild(el("p", "tp-hinweis", "Keine Anmeldung nötig: Dein Kind kommt einfach vorbei."));
      var row = el("div", "btn-row");
      var weiter = el("a", "btn btn-primary", "So geht es weiter");
      weiter.href = cta.getAttribute("href");
      var alle = el("a", "btn btn-outline", "Alle Termine");
      alle.href = cta.getAttribute("href").replace(/[^\/]*$/, "") + "daten-und-orte.html";
      var zu = el("button", "btn btn-outline", "Schliessen");
      zu.type = "button";
      zu.addEventListener("click", function () { d.close(); });
      row.appendChild(weiter); row.appendChild(alle); row.appendChild(zu);
      in_.appendChild(row);
      d.appendChild(in_);
      d.addEventListener("click", function (e) { if (e.target === d) d.close(); });
      document.body.appendChild(d);
      return d;
    };
    cta.addEventListener("click", function (e) {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      if (typeof document.createElement("dialog").showModal !== "function") return;
      e.preventDefault();
      if (nav) nav.classList.remove("open");
      if (toggle) toggle.setAttribute("aria-expanded", "false");
      if (!dlg) dlg = bauen();
      dlg.showModal();
    });
  }

  /* ---- Jahr in der Fusszeile ---- */
  var j = document.getElementById("jahr");
  if (j) j.textContent = new Date().getFullYear();
})();
