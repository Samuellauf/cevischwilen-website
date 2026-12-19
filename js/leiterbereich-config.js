/* Verbindung zum Leiterbereich (Supabase).
   Beide Werte stehen im Supabase-Dashboard unter Project Settings → API.
   Sie sind öffentlich gedacht: Geschützt sind die Daten durch Login und Zugriffsregeln
   (supabase/schema.sql), nicht durch Geheimhaltung dieser Werte.
   NIE hier eintragen: den «service_role»- bzw. «secret»-Schlüssel. */
window.LEITERBEREICH = {
  url: "https://cntarkkcvanzbrkxerfw.supabase.co",
  anonKey: "sb_publishable_jaCtr6qi56HO5iSlAdlSvw_HCfWsej8",
  // Interne Pseudo-Adresse für den Login mit Vorname.Ceviname (es gibt keine Postfächer dazu)
  emailDomain: "leiter.cevischwilen.ch",
  // Eltern einladen: Adresse der Website und Anmeldeformular für die Angaben zum Kind (Google Forms)
  seite: "https://cevischwilen.ch",
  elternFormular: "https://forms.gle/rAoHMC4zE2j1EhZ17",
  whatsapp: "https://chat.whatsapp.com/JTQDPzQR4R84HKKHf14DCH"
};
