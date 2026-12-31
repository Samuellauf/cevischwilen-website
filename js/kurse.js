/* Reiter «Kurse»: eigene Kurse, was als Nächstes ansteht, Übersicht für AL und Gruppenleitung.
   Die Zugriffsregeln erzwingt die Datenbank (supabase/kurse.sql). Die Anmeldung selbst läuft in der cevi.db,
   dort mit dem eigenen cevi.db-Login. Texte werden ausschliesslich mit textContent eingefügt. */
(function (root) {
  "use strict";

  var STUFEN = ["gk", "lt", "glk", "js_leiter", "js_lager"];   // Reihenfolge der Ausbildung
  var NAMEN = {
    gk: "Grundkurs / Nau Hau", lt: "Leiter*innentraining", glk: "Gruppenleiter*innenkurs (GLK)",
    js_leiter: "J+S-Leiterkurs LS/T", js_lager: "J+S-Lagerleiterkurs LS/T"
  };

  var ANMELDEFORMULAR = "/participations/contact_data?event_role%5Btype%5D=Event%3A%3ACourse%3A%3ARole%3A%3AParticipant";

  /* J+S-Anerkennung: abgelaufen, läuft in diesem oder nächstem Jahr ab, oder gültig */
  function jsStatus(bis, heute) {
    if (!bis) return "unbekannt";
    if (bis < heute) return "abgelaufen";
    return bis <= (+heute.slice(0, 4) + 1) + "-12-31" ? "laeuft_ab" : "gueltig";
  }

  /* Regeln: Die höchste absolvierte Stufe zählt, als Nächstes folgt die darüber. J+S-Weiterbildungen sieht,
     wer J+S abgeschlossen hat; Frösch-Up die Gruppe Fröschli; NOLK die AL.
     person: { geburtsdatum, rolle, gruppe } */
  function vorschlaege(kurse, person, angebot, heute) {
    var hoechste = -1;
    kurse.forEach(function (k) { hoechste = Math.max(hoechste, STUFEN.indexOf(k.stufe)); });
    var stufe = STUFEN[hoechste + 1] || null;

    var js = kurse.filter(function (k) { return k.stufe === "js_leiter" || k.stufe === "js_lager"; });
    var bis = js.map(function (k) { return k.gueltig_bis; }).filter(Boolean).sort()[0] || null;   // das frühere Datum

    var darf = {
      fortbildung: js.length > 0,
      froeschli: person.gruppe === "Fröschli",
      al: person.rolle === "al"
    };
    var sichtbar = angebot.filter(function (a) { return a.beginn >= heute && darf[a.stufe] !== false; }).map(function (a) {
      var kopie = {};
      for (var feld in a) kopie[feld] = a[feld];
      kopie.zuJung = !!(person.geburtsdatum && a.alter && +a.beginn.slice(0, 4) - +person.geburtsdatum.slice(0, 4) < a.alter);
      kopie.anmeldungZu = !!(a.schluss && heute > a.schluss);
      // Mit offener Anmeldung direkt ins Formular der cevi.db, sonst auf die Kursseite
      kopie.ziel = a.schluss && !kopie.anmeldungZu ? a.url + ANMELDEFORMULAR : a.url;
      return kopie;
    });
    var nur = function (s) { return sichtbar.filter(function (a) { return a.stufe === s; }); };
    return {
      stufe: stufe,
      kurse: stufe ? nur(stufe) : [],
      zusatz: nur("froeschli").concat(nur("al")),
      fortbildung: nur("fortbildung"),
      js: { status: js.length ? jsStatus(bis, heute) : "keine", bis: bis },
      alle: sichtbar
    };
  }

  if (typeof module !== "undefined" && module.exports) { module.exports = { vorschlaege: vorschlaege, jsStatus: jsStatus, NAMEN: NAMEN, STUFEN: STUFEN }; return; }

  /* ---------- Oberfläche ---------- */

  var $ = function (id) { return document.getElementById(id); };
  var ctx = null;          // { sb, profil, istFuehrung, istAL, meldung, fehlertext }
  var lauf = 0;            // verhindert, dass eine alte Antwort nach dem Abmelden noch angezeigt wird

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function leer(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function heute() { return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" }); }
  function datum(iso) { var t = iso.split("-"); return t[2] + "." + t[1] + "." + t[0]; }
  function zeitraum(a) { return a.beginn === a.ende ? datum(a.beginn) : datum(a.beginn) + " bis " + datum(a.ende); }
  function kursName(k) { return k.jahr ? NAMEN[k.stufe] + " (" + k.jahr + ")" : NAMEN[k.stufe]; }
  function personName(p) { return p.cevi_name || p.vorname; }

  function karte(a) {
    var box = el("article", "card lb-prog");
    var kopf = el("div", "lb-prog-kopf");
    var titel = el("div");
    titel.appendChild(el("p", "lb-datum", zeitraum(a)));
    titel.appendChild(el("h3", null, a.titel));
    var seite = el("div", "lb-prog-seite");
    kopf.appendChild(titel);
    kopf.appendChild(seite);
    box.appendChild(kopf);

    if (!a.anmeldungZu) {
      var link = el("a", "btn btn-primary btn-klein", a.schluss ? "Jetzt anmelden" : "In der cevi.db ansehen");
      link.href = a.ziel; link.target = "_blank"; link.rel = "noopener";
      seite.appendChild(link);
    }
    if (a.schluss) {
      var tage = Math.round((Date.parse(a.schluss) - Date.parse(heute())) / 86400000);
      if (a.anmeldungZu) box.appendChild(el("p", "form-note", "Anmeldeschluss war am " + datum(a.schluss) + "."));
      else {
        box.appendChild(el("p", "form-note", "Anmelden bis " + datum(a.schluss) + "."));
        if (tage <= 30) seite.appendChild(el("span", "tag lb-tag-abm", tage === 0 ? "Heute Anmeldeschluss" : "Noch " + tage + (tage === 1 ? " Tag" : " Tage")));
      }
    }
    if (a.zuJung) box.appendChild(el("p", "form-note", "Erst ab " + a.alter + " Jahren."));
    if (a.hinweis) box.appendChild(el("p", "form-note", a.hinweis));
    return box;
  }

  function karten(ziel, liste, leerText) {
    leer(ziel);
    liste.forEach(function (a) { ziel.appendChild(karte(a)); });
    if (!liste.length && leerText) ziel.appendChild(el("p", "hinweis", leerText));
  }

  /* Zeile «Gültig bis …» mit Markierung, wenn J+S abläuft oder abgelaufen ist */
  function gueltigkeit(bis) {
    var status = jsStatus(bis, heute());
    var zeile = el("span", "lb-grund-zeile");
    if (status === "gueltig") zeile.textContent = "Gültig bis " + datum(bis);
    else if (status === "unbekannt") zeile.textContent = "Gültigkeit nicht erfasst";
    else zeile.appendChild(el("span", "tag " + (status === "abgelaufen" ? "lb-tag-abm" : "lb-tag-bald"),
      (status === "abgelaufen" ? "Abgelaufen am " : "Läuft ab am ") + datum(bis)));
    return zeile;
  }

  function meineZeigen(meine, bereit) {
    var v = vorschlaege(meine, ctx.profil, root.KURSANGEBOT, heute());
    var ul = $("lb-kurs-meine");
    leer(ul);
    meine.slice().sort(function (a, b) { return STUFEN.indexOf(a.stufe) - STUFEN.indexOf(b.stufe); }).forEach(function (k) {
      var li = el("li");
      li.appendChild(el("strong", null, kursName(k)));
      if (k.stufe === "js_leiter" || k.stufe === "js_lager") li.appendChild(gueltigkeit(k.gueltig_bis));
      ul.appendChild(li);
    });
    if (!meine.length) ul.appendChild(el("li", null, bereit
      ? "Für dich sind noch keine Kurse erfasst. Bist du neu, starte mit Grundkurs oder Nau Hau. Sonst melde dich bei der AL."
      : "Die Kursübersicht wird noch eingerichtet."));

    var warnung = $("lb-kurs-warnung");
    warnung.hidden = !(bereit && (v.js.status === "abgelaufen" || v.js.status === "laeuft_ab"));
    if (!warnung.hidden) warnung.textContent = v.js.status === "abgelaufen"
      ? "Deine J+S-Anerkennung ist am " + datum(v.js.bis) + " abgelaufen. Mit einer J+S-Weiterbildung kannst du sie reaktivieren."
      : "Deine J+S-Anerkennung läuft am " + datum(v.js.bis) + " ab. Besuche vorher eine J+S-Weiterbildung.";

    var naechste = bereit ? v.kurse.concat(v.zusatz) : [];
    karten($("lb-kurs-naechste"), naechste, !bereit ? "" : v.stufe
      ? "Für «" + NAMEN[v.stufe] + "» ist gerade kein Kurs ausgeschrieben."
      : "Du hast alle Stufen bis Lagerleiter.");
    $("lb-kurs-naechste-titel").hidden = !bereit;
    $("lb-kurs-weiter-box").hidden = !(bereit && v.fortbildung.length);
    karten($("lb-kurs-weiter"), bereit ? v.fortbildung : [], "");
    karten($("lb-kurs-alle"), v.alle, "Zurzeit sind keine Kurse erfasst.");
    $("lb-kurs-alle-box").open = !bereit;
  }

  function tabelleZeigen(leute, kurse) {
    var tbody = $("lb-kurs-tabelle").tBodies[0];
    leer(tbody);
    leute.forEach(function (p) {
      var seine = kurse.filter(function (k) { return k.user_id === p.id; });
      var tr = el("tr");
      tr.appendChild(el("td", null, personName(p)));

      var td = el("td");
      seine.forEach(function (k) {
        var zeile = el("div", "lb-kurs-zeile");
        zeile.appendChild(el("span", null, kursName(k)));
        if (ctx.istAL) {
          var weg = el("button", "lb-kurs-weg", "×");
          weg.type = "button";
          weg.setAttribute("aria-label", kursName(k) + " bei " + personName(p) + " löschen");
          weg.addEventListener("click", function () { loeschen(k, p); });
          zeile.appendChild(weg);
        }
        td.appendChild(zeile);
      });
      if (!seine.length) td.textContent = "noch nichts erfasst";
      tr.appendChild(td);

      var v = vorschlaege(seine, p, root.KURSANGEBOT, heute());
      var js = el("td");
      if (v.js.status !== "keine") js.appendChild(gueltigkeit(v.js.bis));
      tr.appendChild(js);

      var als = [];
      if (seine.length) {
        if (v.js.status === "abgelaufen" || v.js.status === "laeuft_ab") als.push("J+S-Weiterbildung");
        if (v.stufe) als.push(NAMEN[v.stufe]);
      }
      tr.appendChild(el("td", null, als.join(", ")));
      tbody.appendChild(tr);
    });

    var wahl = $("lb-kurs-person");
    var vorher = wahl.value;
    leer(wahl);
    leute.forEach(function (p) { var o = el("option", null, personName(p)); o.value = p.id; wahl.appendChild(o); });
    if (vorher) wahl.value = vorher;
  }

  async function zeigen(neu) {
    ctx = neu;
    var nr = ++lauf;
    var res = await Promise.all([
      ctx.sb.from("leiter_kurse").select("id,user_id,stufe,jahr,gueltig_bis"),
      ctx.istFuehrung ? ctx.sb.from("profiles").select("id,vorname,cevi_name,geburtsdatum,rolle,gruppe") : Promise.resolve({ data: [] })
    ]);
    if (nr !== lauf) return;
    var fehlt = res[0].error && (res[0].error.code === "42P01" || res[0].error.code === "PGRST205");   // kurse.sql noch nicht ausgeführt
    var fehler = (fehlt ? null : res[0].error) || res[1].error;
    if (fehler) { ctx.meldung(ctx.fehlertext(fehler), "fehler"); return; }
    var kurse = fehlt ? [] : res[0].data;
    meineZeigen(kurse.filter(function (k) { return k.user_id === ctx.profil.id; }), !fehlt);
    var fuehrung = ctx.istFuehrung && !fehlt;
    $("lb-kurs-fuehrung").hidden = !fuehrung;
    $("lb-kurs-form").hidden = !(fuehrung && ctx.istAL);
    if (fuehrung) {
      tabelleZeigen(res[1].data.slice().sort(function (a, b) { return personName(a).localeCompare(personName(b), "de"); }), kurse);
    }
  }

  async function loeschen(k, p) {
    if (!root.confirm("«" + kursName(k) + "» bei " + personName(p) + " löschen?")) return;
    var r = await ctx.sb.from("leiter_kurse").delete().eq("id", k.id);
    if (r.error) { ctx.meldung(ctx.fehlertext(r.error), "fehler"); return; }
    ctx.meldung("Der Eintrag ist gelöscht.", "ok");
    zeigen(ctx);
  }

  async function speichern(e) {
    e.preventDefault();
    var f = e.target.elements;
    var btn = e.target.querySelector("button[type=submit]");
    btn.disabled = true;
    var r = await ctx.sb.from("leiter_kurse").upsert({
      user_id: f.person.value, stufe: f.stufe.value,
      jahr: f.jahr.value ? +f.jahr.value : null, gueltig_bis: f.gueltig_bis.value || null
    }, { onConflict: "user_id,stufe" });
    btn.disabled = false;
    if (r.error) { ctx.meldung(ctx.fehlertext(r.error), "fehler"); return; }
    ctx.meldung("Der Kurs ist gespeichert.", "ok");
    f.jahr.value = ""; f.gueltig_bis.value = "";
    zeigen(ctx);
  }

  function einrichten() {
    $("lb-kurs-form").addEventListener("submit", speichern);
  }

  /* Beim Abmelden alles entfernen, damit auf einem gemeinsam genutzten Gerät nichts stehen bleibt */
  function leeren() {
    lauf++;
    ["lb-kurs-meine", "lb-kurs-naechste", "lb-kurs-weiter", "lb-kurs-alle", "lb-kurs-person"].forEach(function (id) { leer($(id)); });
    leer($("lb-kurs-tabelle").tBodies[0]);
    $("lb-kurs-fuehrung").hidden = true;
    $("lb-kurs-warnung").hidden = true;
    $("lb-kurs-weiter-box").hidden = true;
    $("lb-kurs-form").reset();
  }

  root.Kurse = { einrichten: einrichten, zeigen: zeigen, leeren: leeren };
})(this);
