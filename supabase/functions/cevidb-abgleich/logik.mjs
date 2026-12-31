/* Automatischer Abgleich cevi.db → leiter_kurse: die Regeln, ohne Netz und Datenbank (testbar mit Node). */

export const BASIS = "https://db.cevi.ch/api";

// Kursname in der cevi.db → Stufe. J+S zählt nur über die Qualifikation, nicht über die Kursteilnahme.
const KURSE = [
  ["gk", /^(grundkurs|nau hau)\b/i],
  ["lt", /^leiter\*?innentraining\b/i],
  ["glk", /^gruppenleiter\*?innenkurs\b/i],
];
const ANERKENNUNGEN = [
  ["js_leiter", /^J\+S-Leiter\*?in LS\/T/i],
  ["js_lager", /^J\+S-Lagerleiter\*?in LS\/T/i],
];
const passt = (regeln, text) => (regeln.find(([, muster]) => muster.test(text || "")) || [])[0];
const jahr = (datum) => (datum ? +datum.slice(0, 4) : null);
const kleiner = (a, b) => (a === null ? b : b === null ? a : Math.min(a, b));
const spaeter = (a, b) => (!a ? b : !b ? a : a > b ? a : b);

/* { teilnahmen, qualifikationen } → Zeilen für leiter_kurse (ohne user_id), nach Stufe sortiert */
export function kurseAus(daten, heute) {
  const zeilen = {};
  const merke = (stufe, j, bis) => {
    const z = zeilen[stufe] || { stufe, jahr: null, gueltig_bis: null };
    zeilen[stufe] = { stufe, jahr: kleiner(z.jahr, j), gueltig_bis: spaeter(z.gueltig_bis, bis) };
  };
  for (const t of daten.teilnahmen) {
    const stufe = passt(KURSE, t.name);
    const fertig = t.rolle === "Participant" && t.aktiv && t.qualifiziert !== false && t.status !== "canceled" && !!t.ende && t.ende < heute;
    if (stufe && fertig) merke(stufe, jahr(t.ende), null);
  }
  for (const q of daten.qualifikationen) {
    const stufe = passt(ANERKENNUNGEN, q.label);
    if (stufe) merke(stufe, jahr(q.von), q.bis || null);
  }
  return Object.keys(zeilen).sort().map((s) => zeilen[s]);
}

/* Nur ergänzen und verlängern. Nie löschen oder verkürzen: die Schnittstelle liefert nicht immer alles. */
export function aenderungen(vorhanden, gefunden) {
  const alt = new Map(vorhanden.map((z) => [z.stufe, z]));
  return gefunden.flatMap((neu) => {
    const z = alt.get(neu.stufe);
    if (!z) return [neu];
    if (neu.gueltig_bis && (!z.gueltig_bis || neu.gueltig_bis > z.gueltig_bis)) return [{ stufe: z.stufe, jahr: z.jahr ?? neu.jahr, gueltig_bis: neu.gueltig_bis }];
    return [];
  });
}

/* JSON:API-Antworten (Person mit Qualifikationen, Seiten der Kursteilnahmen) → { qualifikationen, teilnahmen } */
export function ausApi(person, seiten) {
  const alle = [person, ...seiten].flatMap((d) => d.included || []);
  const nach = new Map(alle.map((o) => [o.type + ":" + o.id, o]));
  const hole = (ref) => (ref ? nach.get(ref.type + ":" + ref.id) : undefined);
  const viele = (o, name) => (o?.relationships?.[name]?.data || []).map(hole).filter(Boolean);
  const eins = (o, name) => hole(o?.relationships?.[name]?.data);

  const qualifikationen = viele(person.data, "qualifications").map((q) => ({
    label: eins(q, "qualification_kind")?.attributes.label || "",
    von: q.attributes.start_at,
    bis: q.attributes.finish_at,
  }));
  const teilnahmen = seiten.flatMap((d) => d.data).flatMap((t) => {
    const kurs = eins(t, "event");
    if (!kurs) return [];
    const ende = viele(kurs, "dates").map((d) => (d.attributes.finish_at || d.attributes.start_at || "").slice(0, 10)).sort().pop() || "";
    const teilnehmer = viele(t, "roles").some((r) => r.attributes.type.endsWith("::Participant"));
    return [{ name: kurs.attributes.name, rolle: teilnehmer ? "Participant" : "andere", ende, aktiv: !!t.attributes.active, qualifiziert: t.attributes.qualified, status: kurs.attributes.state }];
  });
  return { qualifikationen, teilnahmen };
}

/* Ein Durchlauf über alle verknüpften Personen. hole(url) liefert JSON; speichere(zeilen) schreibt. */
export async function abgleichen({ personen, vorhanden, hole, speichere, heute, schreiben }) {
  const neu = [];
  let fehler = 0;
  for (const p of personen) {
    try {
      const id = Number(p.cevidb_id);
      const person = await hole(`${BASIS}/people/${id}?include=qualifications.qualification_kind`);
      const seiten = [];
      let url = `${BASIS}/event_participations?filter[participant_id]=${id}&include=event.dates,roles&page[size]=100`;
      while (url && seiten.length < 10) {
        const seite = await hole(url);
        seiten.push(seite);
        const weiter = seite.links?.next;
        url = weiter && weiter.startsWith(BASIS + "/") && seite.data.length ? weiter : null; // der Schlüssel geht nur an die cevi.db
      }
      const bisher = vorhanden.filter((z) => z.user_id === p.user_id);
      for (const z of aenderungen(bisher, kurseAus(ausApi(person, seiten), heute))) neu.push({ user_id: p.user_id, ...z });
    } catch {
      fehler++;
    }
  }
  if (schreiben && neu.length) await speichere(neu);
  return { personen: personen.length, fehler, aenderungen: neu.length, geschrieben: !!(schreiben && neu.length) };
}
