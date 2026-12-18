/* Cevi Schönholzerswilen-Wuppenau – Darstellung Automatisch / Hell / Dunkel
   Wird im <head> geladen, damit die gewählte Darstellung schon vor dem ersten Zeichnen gilt.
   Gespeichert wird nur die Wahl («hell» oder «dunkel») im Browser; ohne Wahl folgt die Seite dem Gerät. */
(function () {
  "use strict";
  var KEY = "cevi-darstellung";
  var root = document.documentElement;

  function lesen() {
    try { var w = localStorage.getItem(KEY); return w === "hell" || w === "dunkel" ? w : "auto"; }
    catch (e) { return "auto"; }
  }
  function schreiben(w) {
    try { if (w === "auto") localStorage.removeItem(KEY); else localStorage.setItem(KEY, w); } catch (e) { /* Speicher gesperrt: gilt nur bis zum Neuladen */ }
  }
  function anwenden(w) {
    if (w === "auto") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", w);
  }

  var wahl = lesen();
  anwenden(wahl);

  var REIHE = ["auto", "hell", "dunkel"];
  var NAME = { auto: "Automatisch", hell: "Hell", dunkel: "Dunkel" };
  var NS = "http://www.w3.org/2000/svg";

  function symbol(w) {
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    function el(name, attrs) {
      var e = document.createElementNS(NS, name);
      for (var k in attrs) e.setAttribute(k, attrs[k]);
      svg.appendChild(e);
    }
    if (w === "hell") {
      el("circle", { cx: 12, cy: 12, r: 4 });
      el("path", { d: "M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" });
    } else if (w === "dunkel") {
      el("path", { d: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" });
    } else {
      el("circle", { cx: 12, cy: 12, r: 8.5 });
      el("path", { class: "fill", d: "M12 3.5a8.5 8.5 0 0 1 0 17z" });
    }
    return svg;
  }

  function knopfEinfuegen() {
    var kopf = document.querySelector(".header-inner");
    if (!kopf || kopf.querySelector(".theme-toggle")) return;
    var b = document.createElement("button");
    b.type = "button";
    b.className = "theme-toggle";
    function zeichnen() {
      var weiter = REIHE[(REIHE.indexOf(wahl) + 1) % REIHE.length];
      b.textContent = "";
      b.appendChild(symbol(wahl));
      b.setAttribute("aria-label", "Darstellung: " + NAME[wahl] + ". Wechseln zu: " + NAME[weiter]);
      b.title = "Darstellung: " + NAME[wahl] + " (Klick: " + NAME[weiter] + ")";
    }
    b.addEventListener("click", function () {
      wahl = REIHE[(REIHE.indexOf(wahl) + 1) % REIHE.length];
      schreiben(wahl);
      anwenden(wahl);
      zeichnen();
    });
    zeichnen();
    kopf.appendChild(b);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", knopfEinfuegen);
  else knopfEinfuegen();
})();
