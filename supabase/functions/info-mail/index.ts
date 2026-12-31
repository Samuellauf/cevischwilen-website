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

const TERMINE = [
  "Sa 9. Januar 2027 – Gruppenprogramm",
  "Sa 23. Januar 2027 – Alliprogramm",
  "Sa 20. Februar 2027 – Gruppenprogramm",
  "Sa 13. März 2027 – Alliprogramm",
  "Sa 17. April 2027 – Gruppenprogramm",
  "Sa 1. Mai 2027 – Alliprogramm",
  "Sa 22. Mai 2027 – Gruppenprogramm",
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
      const text = [
        `Hallo ${name}`,
        "",
        "Schön, dass dein Kind beim Cevi Schönholzerswilen-Wuppenau reinschnuppern möchte!",
        "Eine Anmeldung brauchst du dafür nicht. Dein Kind kommt einfach vorbei:",
        "",
        "Wann: jeden zweiten Samstag, 13:45 – 17:00 Uhr",
        "Wo: Begegnungsraum der evangelischen Kirche, 8577 Schönholzerswilen",
        "",
        "Unser Jahresprogramm 2027:",
        ...TERMINE.map((t) => "• " + t),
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
        subject: "Willkommen beim Cevi Schönholzerswilen-Wuppenau", content: text });
      await smtp.send({ from: GMAIL_USER, to: NOTIFY, subject: "Neue Familie: Infos automatisch verschickt",
        content: `Über cevischwilen.ch hat sich jemand für Infos eingetragen.\n\nName: ${name}\nE-Mail: ${kontakt}\n\nDas Jahresprogramm wurde automatisch an diese Adresse geschickt.` });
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
