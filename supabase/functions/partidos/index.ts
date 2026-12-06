// MiTribuna: busca partidos en API-Football.
// Se pega en Supabase > Edge Functions > nueva función llamada "partidos".
// Necesita el secreto APIFOOTBALL_KEY (Edge Functions > Secrets).
//
//   { fecha: "2026-11-29" }  -> lista de partidos de ese día
//   { id: 123456 }           -> un partido con sus goles

const KEY = Deno.env.get("APIFOOTBALL_KEY") ?? "";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function api(path: string) {
  const r = await fetch("https://v3.football.api-sports.io/" + path, { headers: { "x-apisports-key": KEY } });
  const j = await r.json();
  const errs = j?.errors && (Array.isArray(j.errors) ? j.errors.length : Object.keys(j.errors).length);
  if (errs) throw new Error(typeof j.errors === "object" ? Object.values(j.errors).join(" ") : String(j.errors));
  return j.response ?? [];
}

// deno-lint-ignore no-explicit-any
const resumen = (f: any) => ({
  id: f.fixture.id,
  fecha: String(f.fixture.date).slice(0, 10),
  hora: String(f.fixture.date).slice(11, 16),
  estado: f.fixture.status?.short ?? "",
  local: f.teams.home.name,
  visitante: f.teams.away.name,
  gl: f.goals.home,
  gv: f.goals.away,
  estadio: f.fixture.venue?.name ?? "",
  ciudad: f.fixture.venue?.city ?? "",
  torneo: f.league.name,
  pais_liga: f.league.country,
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (!KEY) return json({ error: "Falta el secreto APIFOOTBALL_KEY en Supabase." }, 500);
  try {
    const { fecha, id } = await req.json();
    if (id) {
      const [f] = await api("fixtures?id=" + encodeURIComponent(String(id)) + "&timezone=America/Argentina/Buenos_Aires");
      if (!f) return json({ error: "No encontré ese partido." }, 404);
      // deno-lint-ignore no-explicit-any
      const goles = (f.events ?? []).filter((e: any) => e.type === "Goal" && e.detail !== "Missed Penalty").map((e: any) => ({
        equipo: e.team?.id === f.teams.home.id ? "L" : "V",
        jugador: e.player?.name ?? "",
        minuto: `${e.time?.elapsed ?? ""}${e.time?.extra ? "+" + e.time.extra : ""}`,
        tipo: e.detail,
      }));
      return json({ partido: resumen(f), goles });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha))) return json({ error: "Fecha inválida." }, 400);
    const lista = await api("fixtures?date=" + fecha + "&timezone=America/Argentina/Buenos_Aires");
    return json({ partidos: lista.map(resumen) });
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 502);
  }
});
