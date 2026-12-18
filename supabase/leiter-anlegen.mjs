#!/usr/bin/env node
/* Legt Leiter-Konten für den Leiterbereich an oder setzt ein Passwort zurück.
   Läuft auf DEINEM Computer, nie auf der Webseite. Der «service_role»-Schlüssel gehört
   nur in die Umgebungsvariable dieses Terminal-Fensters, nie in eine Datei im Repository.

   Konten anlegen:     node leiter-anlegen.mjs leiter.csv
   Nur prüfen:         node leiter-anlegen.mjs leiter.csv --trockenlauf
   Passwort zurück:    node leiter-anlegen.mjs --zuruecksetzen vorname.ceviname

   Vorher:  npm install            (einmalig, im Ordner supabase/)
            export SUPABASE_URL="https://xxxx.supabase.co"
            export SUPABASE_SERVICE_ROLE_KEY="…"      (Windows PowerShell: $env:SUPABASE_URL="…")
*/
import { readFileSync, writeFileSync } from "node:fs";
import { randomInt } from "node:crypto";

const EMAIL_DOMAIN = "leiter.cevischwilen.ch"; // muss zu js/leiterbereich-config.js passen
const ROLLEN = ["leiter", "gruppenleiter", "al"];
const ZEICHEN = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // ohne l, I, O, 0, 1

function slug(s) {
  return String(s).trim().toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
}
const benutzername = (vorname, ceviname) => slug(vorname) + "." + slug(ceviname); // z. B. samuel.fumbo
const emailFuer = (u) => u + "@" + EMAIL_DOMAIN;

function startpasswort(laenge = 12) {
  let p = "";
  for (let i = 0; i < laenge; i++) p += ZEICHEN[randomInt(ZEICHEN.length)];
  return p;
}

function csvLesen(datei) {
  const zeilen = readFileSync(datei, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).filter((z) => z.trim());
  const kopf = zeilen.shift().split(";").map((s) => s.trim().toLowerCase());
  const soll = ["vorname", "nachname", "cevi_name", "rolle", "gruppe"];
  if (soll.some((k, i) => kopf[i] !== k)) throw new Error("Kopfzeile muss lauten: " + soll.join(";"));
  const gesehen = new Set();
  return zeilen.map((z, i) => {
    const [vorname, nachname, cevi_name, rolle, gruppe] = z.split(";").map((s) => (s ?? "").trim());
    const nr = i + 2;
    if (!vorname || !cevi_name) throw new Error(`Zeile ${nr}: Vorname und Cevi-Name sind Pflicht (Nachname ist freiwillig)`);
    if (!ROLLEN.includes(rolle)) throw new Error(`Zeile ${nr}: rolle muss ${ROLLEN.join(", ")} sein (war: «${rolle}»)`);
    const username = benutzername(vorname, cevi_name);
    if (gesehen.has(username)) throw new Error(`Zeile ${nr}: Benutzername ${username} kommt doppelt vor`);
    gesehen.add(username);
    return { username, vorname, nachname: nachname || null, cevi_name, rolle, gruppe: gruppe || null };
  });
}

function verbinden() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL und SUPABASE_SERVICE_ROLE_KEY müssen gesetzt sein.");
  return import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }));
}

function zugangsdatenSpeichern(liste) {
  const datei = `zugangsdaten-${new Date().toISOString().slice(0, 10)}.csv`;
  const text = "benutzername;startpasswort\n" + liste.map((x) => `${x.username};${x.passwort}`).join("\n") + "\n";
  writeFileSync(datei, text, { mode: 0o600 });
  console.log(`\nStartpasswörter stehen in ${datei}. Persönlich weitergeben, danach die Datei löschen.`);
}

async function anlegen(datei, trocken) {
  const leute = csvLesen(datei);
  console.log(`${leute.length} Personen gelesen:`);
  leute.forEach((l) => console.log(`  ${l.username.padEnd(32)} ${l.rolle.padEnd(14)} ${l.cevi_name ?? ""}`));
  if (trocken) { console.log("\nTrockenlauf: nichts angelegt."); return; }

  const sb = await verbinden();
  const fertig = [];
  for (const l of leute) {
    const passwort = startpasswort();
    const { data, error } = await sb.auth.admin.createUser({
      email: emailFuer(l.username), password: passwort, email_confirm: true,
    });
    if (error) { console.log(`ÜBERSPRUNGEN ${l.username}: ${error.message}`); continue; }
    const { error: pe } = await sb.from("profiles").insert({ id: data.user.id, ...l });
    if (pe) {
      await sb.auth.admin.deleteUser(data.user.id); // kein Konto ohne Profil zurücklassen
      console.log(`FEHLER ${l.username}: ${pe.message}`);
      continue;
    }
    console.log(`angelegt     ${l.username}`);
    fertig.push({ username: l.username, passwort });
  }
  if (fertig.length) zugangsdatenSpeichern(fertig);
}

async function zuruecksetzen(username) {
  const sb = await verbinden();
  const { data: p, error } = await sb.from("profiles").select("id").eq("username", username.toLowerCase()).maybeSingle();
  if (error || !p) throw new Error(`Benutzer «${username}» nicht gefunden`);
  const passwort = startpasswort();
  const r = await sb.auth.admin.updateUserById(p.id, { password: passwort });
  if (r.error) throw new Error(r.error.message);
  const u = await sb.from("profiles").update({ pw_gesetzt: false }).eq("id", p.id);
  if (u.error) throw new Error(u.error.message);
  console.log(`Neues Startpasswort für ${username}: ${passwort}`);
  console.log("Beim nächsten Login muss die Person ein eigenes Passwort wählen.");
}

const args = process.argv.slice(2);
try {
  if (args[0] === "--zuruecksetzen" && args[1]) await zuruecksetzen(args[1]);
  else if (args[0] && !args[0].startsWith("--")) await anlegen(args[0], args.includes("--trockenlauf"));
  else console.log("Aufruf:\n  node leiter-anlegen.mjs leiter.csv [--trockenlauf]\n  node leiter-anlegen.mjs --zuruecksetzen vorname.ceviname");
} catch (e) {
  console.error("Fehler: " + e.message);
  process.exit(1);
}
