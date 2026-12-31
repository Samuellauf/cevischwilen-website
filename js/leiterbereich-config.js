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
  // Eltern einladen: Adresse der Website. Der Link zum Formular liegt bewusst nicht hier, sondern in
  // Supabase (Tabelle «einstellungen», nur für eingeloggte Leitende lesbar, siehe supabase/einstellungen.sql).
  seite: "https://cevischwilen.ch",
  // Infoformular «Neu dabei?»: Name der Supabase Edge Function (supabase/functions/info-mail).
  // Leer = das Formular öffnet stattdessen das E-Mail-Programm.
  infoFunktion: "info-mail",
  // «Eltern einladen» im Leiterbereich: Edge Function, die die E-Mail mit dem PDF verschickt
  einladungFunktion: "einladung",
  whatsapp: "https://chat.whatsapp.com/JTQDPzQR4R84HKKHf14DCH"
};
