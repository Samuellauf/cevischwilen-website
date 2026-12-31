// Edge Function «cevidb-abgleich»: holt Kurse und J+S-Gültigkeit der Leitenden aus der cevi.db.
// NOCH NICHT EINGESCHALTET. Ohne die Geheimnisse CEVIDB_TOKEN und ABGLEICH_KEY antwortet sie nur mit 503.
// Ohne {"schreiben": true} ist jeder Aufruf ein Probelauf. Die Antwort enthält nur Zahlen, keine Personendaten.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { abgleichen } from "./logik.mjs";

const antwort = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const heute = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return antwort(405, { fehler: "Nur POST" });
  const token = Deno.env.get("CEVIDB_TOKEN") ?? "";
  const schluessel = Deno.env.get("ABGLEICH_KEY") ?? "";
  if (!token || !schluessel) return antwort(503, { fehler: "Abgleich nicht eingerichtet" });
  if (req.headers.get("x-abgleich-key") !== schluessel) return antwort(401, { fehler: "Nicht erlaubt" });

  let auftrag: { schreiben?: boolean } = {};
  try { auftrag = await req.json(); } catch { /* ohne Inhalt: Probelauf */ }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const personen = await db.from("profiles").select("id, cevidb_id").not("cevidb_id", "is", null);
  const vorhanden = await db.from("leiter_kurse").select("user_id, stufe, jahr, gueltig_bis");
  if (personen.error || vorhanden.error) return antwort(500, { fehler: "Datenbank nicht lesbar" });

  // Der Token geht per Kopfzeile raus; bei einer Weiterleitung wird abgebrochen statt ihn weiterzugeben.
  const hole = async (url: string) => {
    const r = await fetch(url, {
      headers: { "X-TOKEN": token, Accept: "application/vnd.api+json" },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error("cevi.db " + r.status);
    return r.json();
  };
  try {
    return antwort(200, await abgleichen({
      personen: personen.data.map((p: { id: string; cevidb_id: number }) => ({ user_id: p.id, cevidb_id: p.cevidb_id })),
      vorhanden: vorhanden.data,
      hole,
      speichere: async (zeilen: unknown[]) => {
        const { error } = await db.from("leiter_kurse").upsert(zeilen, { onConflict: "user_id,stufe" });
        if (error) throw new Error("Speichern fehlgeschlagen");
      },
      heute: heute(),
      schreiben: auftrag.schreiben === true,
    }));
  } catch {
    return antwort(500, { fehler: "Speichern fehlgeschlagen" });
  }
});
