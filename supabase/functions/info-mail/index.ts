// Edge Function «info-mail»: Infoformular auf «Neu dabei?».
// E-Mail-Adresse eingegeben → Jahresprogramm geht automatisch an die Eltern, Hinweis an den Cevi.
// Versand über Gmail (SMTP) mit einem App-Passwort. Die Zugangsdaten liegen als Supabase-Secrets, nie im Code.
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ERLAUBT = ["https://cevischwilen.ch", "https://www.cevischwilen.ch"];
const GMAIL_USER = Deno.env.get("GMAIL_USER") ?? "";
const GMAIL_PASS = Deno.env.get("GMAIL_APP_PASSWORD") ?? "";
const NOTIFY = Deno.env.get("INFO_NOTIFY") || GMAIL_USER;
const PRO_TAG_MAX = 40;

// Jahresprogramm als PDF auf der Website (ohne private Nummern und Konto). Neues Jahr: PDF, TERMINE und NACHMITTAGE ersetzen.
const PDF_URL = "https://cevischwilen.ch/downloads/jungscharprogramm-2027.pdf";
const PDF_NAME = "Jungscharprogramm-2027.pdf"; // ohne Leerzeichen: die Mailbibliothek setzt den Namen nicht in Anführungszeichen

// Samstagnachmittage wie im Cevi-Kalender: [Datum, Beginn, Schluss, für wen, Treffpunkt (leer = Begegnungsraum)]
type Wer = "alle" | "jungschar" | "froeschli";
type Nachmittag = [string, string, string, Wer, string?];
const BEGEGNUNG = "Begegnungsraum der evangelischen Kirche, 8577 Schönholzerswilen";
const NACHMITTAGE: Nachmittag[] = [
  ["2027-01-09", "13:45", "17:00", "alle"],
  ["2027-01-23", "13:45", "17:00", "jungschar"],
  ["2027-02-20", "13:45", "17:00", "alle"],
  ["2027-03-13", "13:45", "17:00", "jungschar"],
  ["2027-04-17", "13:45", "17:00", "alle"],
  ["2027-05-01", "13:45", "17:00", "jungschar"],
  ["2027-05-22", "13:45", "17:00", "froeschli"], // Jungschar: Gruppenweekend 21.–23. Mai
  ["2027-06-05", "13:45", "17:00", "jungschar"],
  ["2027-06-19", "13:45", "17:00", "alle"],
  ["2027-07-03", "13:45", "17:00", "jungschar", "Freibad Weinfelden, vor der Badi"],
  ["2027-08-28", "13:45", "17:00", "jungschar"],
  ["2027-09-11", "13:45", "17:00", "alle"],
  ["2027-09-25", "13:45", "17:00", "jungschar"],
  ["2027-10-23", "13:45", "17:00", "froeschli"], // Jungschar: Herbstwochenende 22.–24. Oktober
  ["2027-11-06", "13:45", "17:00", "alle"],
  ["2027-11-20", "13:45", "17:00", "jungschar"],
  ["2027-12-04", "16:00", "19:00", "alle"],
];
const TAGE = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

// Jetzt in der Schweiz als "JJJJ-MM-TT HH:MM" (der Server läuft auf UTC)
function jetztSchweiz() {
  const t = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date()).map((p) => [p.type, p.value]));
  return `${t.year}-${t.month}-${t.day} ${t.hour}:${t.minute}`;
}

// Textzeilen mit dem nächsten Samstagnachmittag; null, wenn keine Daten mehr erfasst sind
function naechsterNachmittag(jetzt: string): string[] | null {
  const kommt = NACHMITTAGE.filter(([datum, von]) => `${datum} ${von}` > jetzt);
  const j = kommt.find((n) => n[3] !== "froeschli");
  const f = kommt.find((n) => n[3] !== "jungschar");
  if (!j && !f) return null;
  const termin = ([datum, von, bis, , ort]: Nachmittag) => {
    const d = new Date(datum + "T12:00:00Z");
    return [`${TAGE[d.getUTCDay()]}, ${d.getUTCDate()}. ${MONATE[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${von} – ${bis} Uhr`, "Wo: " + (ort ?? BEGEGNUNG)];
  };
  if (j && j === f) return ["Der nächste Samstagnachmittag:", ...termin(j)];
  const zeilen: string[] = [];
  if (j) zeilen.push("Der nächste Samstagnachmittag ab der 2. Klasse:", ...termin(j));
  if (j && f) zeilen.push("");
  if (f) zeilen.push("Der nächste Samstagnachmittag für die Fröschli (Kindergarten bis 1. Klasse):", ...termin(f));
  return zeilen;
}

// Text selbst als Base64 kodieren: die Mailbibliothek zerstört sonst beim Zeilenumbruch einzelne Umlaute
function textTeil(text: string) {
  const bytes = new TextEncoder().encode(text.replace(/\r?\n/g, "\r\n"));
  const b64 = btoa(String.fromCharCode(...bytes)).replace(/.{76}/g, "$&\r\n");
  return [{ mimeType: 'text/plain; charset="utf-8"', content: b64, transferEncoding: "base64" }];
}

async function ladePdf(): Promise<Uint8Array | null> {
  try {
    const r = await fetch(PDF_URL, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const bytes = new Uint8Array(await r.arrayBuffer());
    return new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-" ? bytes : null;
  } catch {
    return null;
  }
}

const TERMINE = [
  "Sa 9. Januar 2027 – Gruppenprogramm",
  "Sa 23. Januar 2027 – Alliprogramm",
  "Sa 20. Februar 2027 – Gruppenprogramm",
  "Sa 13. März 2027 – Alliprogramm",
  "Sa 17. April 2027 – Gruppenprogramm",
  "Sa 1. Mai 2027 – Alliprogramm",
  "21.–23. Mai 2027 – Gruppenweekend (Fröschli: Samstagnachmittag)",
  "Sa 5. Juni 2027 – Alliprogramm",
  "Sa 19. Juni 2027 – Gruppenprogramm",
  "Sa 3. Juli 2027 – Badiprogramm (Freibad Weinfelden)",
  "24. Juli – 2. August 2027 – conveniat27, das nationale Cevi-Lager",
  "Sa 28. August 2027 – Alliprogramm",
  "Sa 11. September 2027 – CEVI-Tag mit Fröschli",
  "Sa 25. September 2027 – Alliprogramm",
  "22.–24. Oktober 2027 – Herbstwochenende",
  "Sa 6. November 2027 – Gruppenprogramm",
  "Sa 20. November 2027 – Alliprogramm",
  "Sa 4. Dezember 2027, 16–19 Uhr – Waldwiänacht",
];

function cors(origin: string | null) {
  const o = origin && ERLAUBT.includes(origin) ? origin : ERLAUBT[0];
  return {
    "Access-Control-Allow-Origin": o,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
const antwort = (status: number, body: unknown, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json" } });

const einzeilig = (s: string) => s.replace(/[\r\n\t]+/g, " ").trim();
const EMAIL = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,190}\.[A-Za-z]{2,}$/;

async function sha256(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== "POST") return antwort(405, { fehler: "Nur POST" }, origin);
  if (origin && !ERLAUBT.includes(origin)) return antwort(403, { fehler: "Nicht erlaubt" }, origin);
  if (!GMAIL_USER || !GMAIL_PASS) return antwort(500, { fehler: "Versand nicht eingerichtet" }, origin);

  let d: Record<string, unknown>;
  try { d = await req.json(); } catch { return antwort(400, { fehler: "Ungültige Anfrage" }, origin); }

  if (typeof d.website === "string" && d.website !== "") return antwort(200, { ok: true }, origin); // Honeypot: Bots stillschweigend ignorieren

  const name = einzeilig(String(d.name ?? "")).slice(0, 80);
  const kontakt = einzeilig(String(d.kontakt ?? "")).slice(0, 120);
  if (name.length < 2 || kontakt.length < 5) return antwort(400, { fehler: "Bitte Name und Kontakt ausfüllen." }, origin);

  if (!EMAIL.test(kontakt)) return antwort(400, { fehler: "Bitte eine gültige E-Mail-Adresse eingeben." }, origin);

  // Missbrauchsschutz: pro Person eine Anfrage pro 24 h, insgesamt höchstens PRO_TAG_MAX pro 24 h
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const hash = await sha256(kontakt.toLowerCase());
  const seit = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count: gesamt } = await db.from("info_anfragen").select("id", { count: "exact", head: true }).gte("am", seit);
  if ((gesamt ?? 0) >= PRO_TAG_MAX) return antwort(429, { fehler: "Heute sind schon viele Anfragen eingegangen. Schreib uns bitte direkt." }, origin);
  const { count: person } = await db.from("info_anfragen").select("id", { count: "exact", head: true }).eq("hash", hash).gte("am", seit);
  if ((person ?? 0) > 0) return antwort(200, { ok: true, schonGesendet: true }, origin);
  // Alte Hashwerte entfernen (älter als 30 Tage)
  await db.from("info_anfragen").delete().lt("am", new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString());
  await db.from("info_anfragen").insert({ hash });

  const smtp = new SMTPClient({
    connection: { hostname: "smtp.gmail.com", port: 465, tls: true, auth: { username: GMAIL_USER, password: GMAIL_PASS } },
  });
  try {
    {
      const termin = naechsterNachmittag(jetztSchweiz());
      const pdf = termin ? await ladePdf() : null;
      // Ohne PDF (nicht erreichbar) steht das Programm wie früher als Liste im Text
      const programm = !termin
        ? ["Die Daten für das neue Jahr sind noch nicht erfasst. Antworte einfach auf diese E-Mail, dann melden wir uns."]
        : pdf
        ? ["Das ganze Jahresprogramm 2027 findest du als PDF im Anhang."]
        : ["Unser Jahresprogramm 2027:", ...TERMINE.map((t) => "• " + t)];
      const text = [
        `Hallo ${name}`,
        "",
        "Schön, dass dein Kind beim Cevi Schönholzerswilen-Wuppenau reinschnuppern möchte!",
        "Eine Anmeldung brauchst du dafür nicht. Dein Kind kommt einfach vorbei.",
        "",
        ...(termin ? [...termin, ""] : []),
        ...programm,
        "",
        "Jahresbeitrag (erst bezahlen, wenn dein Kind regelmässig kommt):",
        "• CHF 90.– Jungschar (2. Klasse bis 1. Oberstufe)",
        "• CHF 50.– Fröschli (Kindergarten bis 1. Klasse)",
        "",
        "Gefällt es deinem Kind? Das Anmeldeformular bekommst du dann von unseren Leitenden.",
        "",
        "Aktuelle Infos und kurzfristige Änderungen: WhatsApp-Community",
        "https://chat.whatsapp.com/JTQDPzQR4R84HKKHf14DCH",
        "",
        "Fragen? Antworte einfach auf diese E-Mail.",
        "",
        "Herzliche Grüsse",
        "Cevi Schönholzerswilen-Wuppenau",
        "https://cevischwilen.ch",
      ].join("\n");
      await smtp.send({ from: `Cevi Schönholzerswilen-Wuppenau <${GMAIL_USER}>`, to: kontakt, replyTo: NOTIFY,
        subject: "Willkommen beim Cevi Schönholzerswilen-Wuppenau", mimeContent: textTeil(text),
        attachments: pdf ? [{ filename: PDF_NAME, contentType: "application/pdf", encoding: "binary", content: pdf }] : [] });
      await smtp.send({ from: GMAIL_USER, to: NOTIFY, subject: "Neue Familie: Infos automatisch verschickt",
        mimeContent: textTeil(`Über cevischwilen.ch hat sich jemand für Infos eingetragen.\n\nName: ${name}\nE-Mail: ${kontakt}\n\n${pdf ? "Das Jahresprogramm wurde automatisch als PDF an diese Adresse geschickt." : "Die Willkommensmail ging OHNE PDF raus. Bitte prüfen: " + PDF_URL}`) });
    }
  } catch (e) {
    console.error("Versand fehlgeschlagen", e);
    await db.from("info_anfragen").delete().eq("hash", hash).gte("am", seit); // nächster Versuch soll möglich bleiben
    return antwort(502, { fehler: "Senden hat nicht geklappt. Schreib uns bitte direkt." }, origin);
  } finally {
    try { await smtp.close(); } catch { /* egal */ }
  }
  return antwort(200, { ok: true }, origin);
});
