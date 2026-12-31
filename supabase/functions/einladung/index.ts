// Edge Function «einladung»: «Eltern einladen» im Leiterbereich.
// Nur für eingeloggte Leitende. Schickt die Einladung über das Cevi-Gmail und hängt das Jahresprogramm als PDF an.
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ERLAUBT = ["https://cevischwilen.ch", "https://www.cevischwilen.ch"];
const GMAIL_USER = Deno.env.get("GMAIL_USER") ?? "";
const GMAIL_PASS = Deno.env.get("GMAIL_APP_PASSWORD") ?? "";
const NOTIFY = Deno.env.get("INFO_NOTIFY") || GMAIL_USER;
const PRO_TAG_MAX = 40; // gemeinsam mit dem Infoformular, schützt das Gmail-Konto
const BETREFF = "Willkommen im Cevi Schönholzerswilen-Wuppenau!";

// Gleiches PDF wie in info-mail; für ein neues Jahr beide anpassen
const PDF_URL = "https://cevischwilen.ch/downloads/jungscharprogramm-2027.pdf";
const PDF_NAME = "Jungscharprogramm-2027.pdf"; // ohne Leerzeichen: die Mailbibliothek setzt den Namen nicht in Anführungszeichen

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

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== "POST") return antwort(405, { fehler: "Nur POST" }, origin);
  if (origin && !ERLAUBT.includes(origin)) return antwort(403, { fehler: "Nicht erlaubt" }, origin);
  if (!GMAIL_USER || !GMAIL_PASS) return antwort(500, { fehler: "Versand nicht eingerichtet" }, origin);

  // Nur eingeloggte Leitende: gültige Anmeldung UND Eintrag in «profiles»
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return antwort(401, { fehler: "Bitte melde dich neu an." }, origin);
  const { data: profil } = await db.from("profiles").select("email").eq("id", user.id).maybeSingle();
  if (!profil) return antwort(403, { fehler: "Nur für Leitende." }, origin);

  let d: Record<string, unknown>;
  try { d = await req.json(); } catch { return antwort(400, { fehler: "Ungültige Anfrage" }, origin); }
  const an = einzeilig(String(d.an ?? "")).slice(0, 120);
  const text = String(d.text ?? "").slice(0, 5000);
  if (!EMAIL.test(an)) return antwort(400, { fehler: "Bitte eine gültige E-Mail-Adresse eingeben." }, origin);
  if (text.trim().length < 20) return antwort(400, { fehler: "Die Nachricht ist leer." }, origin);

  const seit = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count: gesamt } = await db.from("info_anfragen").select("id", { count: "exact", head: true }).gte("am", seit);
  if ((gesamt ?? 0) >= PRO_TAG_MAX) return antwort(429, { fehler: "Heute wurden schon viele E-Mails verschickt. Versuch es morgen nochmals." }, origin);

  const pdf = await ladePdf();
  if (!pdf) return antwort(502, { fehler: "Das Jahresprogramm (PDF) ist gerade nicht erreichbar. Es wurde nichts verschickt." }, origin);
  const { data: zeile } = await db.from("info_anfragen").insert({ hash: await sha256("einladung:" + an.toLowerCase()) }).select("id").single();

  const smtp = new SMTPClient({
    connection: { hostname: "smtp.gmail.com", port: 465, tls: true, auth: { username: GMAIL_USER, password: GMAIL_PASS } },
  });
  try {
    const eigene = einzeilig(String(profil.email ?? ""));
    await smtp.send({
      from: `Cevi Schönholzerswilen-Wuppenau <${GMAIL_USER}>`, to: an,
      replyTo: EMAIL.test(eigene) ? eigene : NOTIFY, // Antworten an die einladende Person
      subject: BETREFF, mimeContent: textTeil(text),
      attachments: [{ filename: PDF_NAME, contentType: "application/pdf", encoding: "binary", content: pdf }],
    });
  } catch (e) {
    console.error("Versand fehlgeschlagen", e);
    if (zeile) await db.from("info_anfragen").delete().eq("id", zeile.id);
    return antwort(502, { fehler: "Senden hat nicht geklappt. Versuch es nochmals." }, origin);
  } finally {
    try { await smtp.close(); } catch { /* egal */ }
  }
  return antwort(200, { ok: true }, origin);
});
