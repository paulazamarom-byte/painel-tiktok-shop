// Lê o Google Agenda da dona do painel (endereço secreto no formato iCal, guardado no perfil dela)
// e devolve os compromissos de um intervalo de até 45 dias. O navegador não consegue ler o Google
// direto (bloqueio de CORS), por isso esta função existe.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import ICAL from "npm:ical.js@2.1.0";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// Só endereços do próprio Google Agenda (evita usar a função para buscar outros sites)
const permitido = (u: string) => {
  try {
    const x = new URL(u);
    return x.protocol === "https:" && x.hostname === "calendar.google.com" && x.pathname.startsWith("/calendar/ical/");
  } catch { return false; }
};

const motivo = (st: number) => st === 429 ? "o Google está limitando os acessos do servidor agora (erro 429)" : st === 404 ? "o Google não encontrou esta agenda (erro 404): use o endereço secreto" : `o Google recusou (erro ${st})`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const auth = req.headers.get("Authorization") || "";
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await sb.auth.getUser();
    if (!u?.user) return resposta({ erro: "Entre no painel de novo." }, 401);

    const corpo = await req.json().catch(() => ({}));
    const ini = new Date(corpo.ini), fim = new Date(corpo.fim);
    if (isNaN(+ini) || isNaN(+fim) || fim <= ini || +fim - +ini > 45 * 864e5) return resposta({ erro: "Intervalo de datas inválido." }, 400);

    const { data: perfil } = await sb.from("perfis").select("agenda_ics").eq("user_id", u.user.id).maybeSingle();
    const links = String(perfil?.agenda_ics || "").split(/\s+/).filter(Boolean).slice(0, 10);   // mesma ordem do painel (a cor de cada agenda depende dela)
    if (!links.length) return resposta({ eventos: [], semLink: true });

    const eventos: Record<string, unknown>[] = [], erros: string[] = [], agendas: Record<string, unknown>[] = [];
    for (const [n, link] of links.entries()) {
      if (!permitido(link)) { erros.push(`O link ${n + 1} não é um endereço do Google Agenda.`); agendas.push({ n, ok: false, erro: "não é um link do Google Agenda" }); continue; }
      try {
      const r = await fetch(link);
      if (!r.ok) { erros.push(`O Google não abriu o link ${n + 1} (erro ${r.status}). Confira se copiou o "Endereço secreto no formato iCal".`); agendas.push({ n, ok: false, erro: motivo(r.status), status: r.status }); continue; }
      const cal = new ICAL.Component(ICAL.parse(await r.text()));
      const nomeAgenda = String(cal.getFirstPropertyValue("x-wr-calname") || "").slice(0, 80);
      agendas.push({ n, ok: true, nome: nomeAgenda });
      cal.getAllSubcomponents("vtimezone").forEach((tz) => { try { ICAL.TimezoneService.register(tz); } catch { /* fuso já registrado */ } });
      const todos = cal.getAllSubcomponents("vevent");
      const excecoes = todos.filter((v) => v.hasProperty("recurrence-id"));
      const add = (item: any, s: any, e: any) => {
        if (String(item.component.getFirstPropertyValue("status") || "").toUpperCase() === "CANCELLED") return;
        const diaTodo = !!s.isDate, ji = s.toJSDate(), jf = (e || s).toJSDate();
        const folga = diaTodo ? 864e5 : 0;   // dia inteiro vem sem fuso: o painel confere o dia certo
        if (+jf + folga <= +ini || +ji - folga >= +fim) return;
        eventos.push({
          titulo: String(item.summary || "(sem título)").slice(0, 200),
          local: String(item.location || "").slice(0, 200),
          inicio: diaTodo ? s.toString().slice(0, 10) : ji.toISOString(),
          fim: diaTodo ? (e || s).toString().slice(0, 10) : jf.toISOString(),
          dia_todo: diaTodo, agenda: nomeAgenda, n,
        });
      };
      for (const v of todos.filter((x) => !x.hasProperty("recurrence-id"))) {
        const ev = new ICAL.Event(v);
        excecoes.filter((x) => x.getFirstPropertyValue("uid") === ev.uid).forEach((x) => { try { ev.relateException(x); } catch { /* exceção solta */ } });
        if (!ev.isRecurring()) { add(ev, ev.startDate, ev.endDate); continue; }
        const it = ev.iterator();
        for (let k = 0, prox; k < 20000 && (prox = it.next()); k++) {
          if (prox.toJSDate() >= fim) break;
          const d = ev.getOccurrenceDetails(prox);
          if (d.endDate.toJSDate() < ini) continue;
          add(d.item, d.startDate, d.endDate);
        }
      }
      } catch { agendas.push({ n, ok: false, erro: "não consegui ler esta agenda" }); }   // uma agenda com problema não derruba as outras
    }
    eventos.sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)));
    return resposta({ eventos: eventos.slice(0, 1500), erros, agendas });
  } catch (e) {
    return resposta({ erro: "Não consegui ler o Google Agenda agora: " + String((e as Error)?.message || e).slice(0, 200) }, 500);
  }
});
