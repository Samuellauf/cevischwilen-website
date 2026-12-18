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
  function knopfEinfuegen() {
    var ziel = document.querySelector(".footer-bottom > span:last-child");
    if (!ziel || ziel.querySelector(".theme-toggle")) return;
    var b = document.createElement("button");
    b.type = "button";
    b.className = "theme-toggle";
    function zeichnen() {
      var weiter = REIHE[(REIHE.indexOf(wahl) + 1) % REIHE.length];
      b.textContent = "Darstellung: " + NAME[wahl];
      b.setAttribute("aria-label", "Darstellung: " + NAME[wahl] + ". Wechseln zu: " + NAME[weiter]);
      b.title = "Klick: " + NAME[weiter];
    }
    b.addEventListener("click", function () {
      wahl = REIHE[(REIHE.indexOf(wahl) + 1) % REIHE.length];
      schreiben(wahl);
      anwenden(wahl);
      zeichnen();
    });
    zeichnen();
    ziel.appendChild(document.createTextNode(" · "));
    ziel.appendChild(b);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", knopfEinfuegen);
  else knopfEinfuegen();
})();
