/* =============================================================
   PÁGINA DE LIVES (extra da Zamaro, fora do modelo do curso)
   - Importa a planilha "Creator Live Performance" do TikTok (uma linha por live)
   - Compara vendas de LIVE x Vídeo x Vitrine (do extrato de pedidos de afiliado)
   - Avalia cada live (vendas por hora contra a sua média) e mostra horário, dia e duração que mais vendem
   ============================================================= */
(() => {
  "use strict";
  const CFG = window.PAINEL_CONFIG || {};
  const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
  const $ = (s) => document.querySelector(s);
  const el = $("#conteudo");
  const S = { user: null, lives: [], pedidos: [], periodo: "", ordem: "data", aberta: null, semTabela: false };

  /* ---------- Formatação ---------- */
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fBRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const real = (v) => fBRL.format(+v || 0);
  const num = (v, d = 0) => (+v || 0).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const pct = (v, d = 1) => `${num(v, d)}%`;
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const nomeMes = (k) => `${MESES[+k.slice(5, 7) - 1]} de ${k.slice(0, 4)}`;
  const horas = (min) => { min = Math.round(+min || 0); const h = Math.floor(min / 60), m = min % 60; return h ? `${h}h${String(m).padStart(2, "0")}` : `${m}min`; };
  const dataHora = (iso) => { if (!iso) return "—"; const d = new Date(iso); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${SEMANA[d.getDay()].slice(0, 3).toLowerCase()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  function toast(msg, ruim) { const t = $("#toast"); t.textContent = msg; t.className = "toast on" + (ruim ? " ruim" : ""); clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = "toast"), 3800); }
  const selo = (atual, antes) => { if (!antes) return ""; const v = (atual - antes) / antes * 100; return `<span class="selo ${v >= 0 ? "sobe" : "desce"}">${v >= 0 ? "▲" : "▼"} ${pct(Math.abs(v), 0)} vs. mês anterior</span>`; };

  /* ---------- Canal de cada pedido ---------- */
  const canal = (t) => (/live/i.test(t || "") ? "live" : /v[ií]deo|video/i.test(t || "") ? "video" : "outro");
  const NOME_CANAL = { live: "LIVE", video: "Vídeo", outro: "Vitrine e outros" };
  const pedidoValido = (s) => s === "Liquidado" || s === "Pendente";

  /* ---------- Colunas da planilha do TikTok (pelo título em inglês, como vem no arquivo) ---------- */
  const COLUNAS = {
    "Room ID": ["room_id", "txt"], "Room Title": ["titulo", "txt"], "Start Time": ["inicio", "data"], "End Time": ["fim", "data"], "Duration": ["duracao", "txt"],
    "Attributed GMV": ["gmv", "num"], "Attributed items sold": ["itens", "num"], "Attributed orders": ["pedidos", "num"], "Attributed SKU orders": ["pedidos_sku", "num"],
    "Customers": ["clientes", "num"], "AOV": ["aov", "num"], "Views": ["views", "num"], "Impressions": ["impressoes", "num"], "Impressions Per Hour": ["impressoes_hora", "num"],
    "GMV per hour": ["gmv_hora", "num"], "Show GPM": ["show_gpm", "num"], "Watch GPM": ["watch_gpm", "num"], "Avg. viewing duration per view": ["tempo_view", "num"],
    "Avg. viewing duration": ["tempo_medio", "num"], "Tap through rate": ["tap_through", "num"], "LIVE CTR": ["live_ctr", "num"], "Product Impressions": ["prod_impressoes", "num"],
    "Product clicks": ["prod_cliques", "num"], "CTR": ["ctr", "num"], "CTOR": ["ctor", "num"], "CTOR (SKU orders)": ["ctor_sku", "num"], "SKU order rate": ["taxa_pedido_sku", "num"],
    "New followers": ["seguidores", "num"], "Follow rate": ["taxa_follow", "num"], "Comments": ["comentarios", "num"], "Comment rate": ["taxa_comentario", "num"],
    "Shares": ["compartilhamentos", "num"], "Share rate": ["taxa_share", "num"], "Likes": ["curtidas", "num"], "Like rate": ["taxa_like", "num"]
  };
  // O que aparece no detalhe de cada live: [chave, nome, formato]
  const DETALHE = [
    ["gmv", "Vendas (GMV)", "real"], ["gmv_hora", "Vendas por hora", "real"], ["pedidos", "Pedidos", "num"], ["itens", "Itens vendidos", "num"], ["clientes", "Clientes", "num"],
    ["aov", "Ticket médio", "real"], ["views", "Visualizações", "num"], ["impressoes", "Impressões (vezes que a live apareceu)", "num"], ["impressoes_hora", "Impressões por hora", "num"],
    ["tap_through", "Taxa de entrada (quem viu e entrou)", "pct"], ["tempo_medio", "Tempo médio assistindo", "seg"], ["watch_gpm", "GPM (vendas a cada mil impressões)", "real"],
    ["live_ctr", "CTR da live", "pct"], ["prod_impressoes", "Produto mostrado (impressões)", "num"], ["prod_cliques", "Cliques no produto", "num"], ["ctr", "CTR do produto", "pct"],
    ["ctor", "Conversão do clique em pedido", "pct"], ["seguidores", "Novos seguidores", "num"], ["taxa_follow", "Taxa de seguir", "pct"], ["comentarios", "Comentários", "num"],
    ["compartilhamentos", "Compartilhamentos", "num"], ["curtidas", "Curtidas", "num"]
  ];
  const fmt = (v, f) => (v == null || v === "" ? "—" : f === "real" ? real(v) : f === "pct" ? pct(v, 2) : f === "seg" ? `${num(v, 0)} s` : num(v, 0));

  function lerNumero(v) {
    if (typeof v === "number") return v;
    const s = String(v == null ? "" : v).trim(); if (!s || s === "-" || s === "--") return null;
    const n = parseFloat(s.replace(/[^0-9.,-]/g, "").replace(/,/g, ""));   // o TikTok manda "R$ 3,329.03" e "8.94%"
    return Number.isFinite(n) ? n : null;
  }
  function lerData(v) {
    if (v instanceof Date) { const p = (n) => String(n).padStart(2, "0"); return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}T${p(v.getHours())}:${p(v.getMinutes())}:${p(v.getSeconds())}`; }
    const m = String(v || "").trim().match(/^(\d{4})[-/](\d{2})[-/](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
    return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || "00"}` : null;
  }
  const minutosDoTexto = (t) => { const m = String(t || "").match(/(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?/i); return m && (m[1] || m[2]) ? (+m[1] || 0) * 60 + (+m[2] || 0) : null; };

  let leitor = null;
  function carregarLeitor() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!leitor) leitor = new Promise((ok, falha) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"; s.onload = () => ok(window.XLSX); s.onerror = () => { leitor = null; falha(new Error("Não consegui abrir o leitor de planilhas. Confira a internet e tente de novo.")); }; document.head.appendChild(s); });
    return leitor;
  }

  // Lê o arquivo e devolve as lives prontas para salvar
  async function lerPlanilha(arq) {
    const XLSX = await carregarLeitor();
    const ehCsv = /\.csv$/i.test(arq.name);
    const wb = ehCsv ? XLSX.read((await arq.text()).replace(/^﻿/, ""), { type: "string", raw: true }) : XLSX.read(await arq.arrayBuffer(), { type: "array", cellDates: true });
    const linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "", raw: true });
    const iCab = linhas.findIndex((l) => l.some((c) => String(c).trim() === "Room ID"));
    if (iCab < 0) throw new Error('Não achei a coluna "Room ID". Confira se é a planilha de desempenho das lives (Creator LIVE Performance).');
    const cab = linhas[iCab].map((c) => String(c).trim());
    const lives = [];
    for (const l of linhas.slice(iCab + 1)) {
      const d = {};
      cab.forEach((t, i) => { const def = COLUNAS[t]; if (!def) return; const [k, tipo] = def; const v = l[i]; d[k] = tipo === "num" ? lerNumero(v) : tipo === "data" ? lerData(v) : String(v == null ? "" : v).trim(); });
      if (!d.room_id || !/^\d+$/.test(d.room_id)) continue;
      const dur = d.inicio && d.fim ? Math.round((new Date(d.fim) - new Date(d.inicio)) / 60000) : minutosDoTexto(d.duracao);
      const { room_id, titulo, inicio, fim, duracao, ...resto } = d;
      lives.push({ room_id, titulo: titulo || null, inicio, fim, duracao_min: dur, gmv: d.gmv || 0, pedidos: Math.round(d.pedidos || 0), dados: resto });
    }
    if (!lives.length) throw new Error("A planilha não tem nenhuma live. Confira o período escolhido no TikTok.");
    return lives;
  }

  /* ---------- Banco ---------- */
  async function carregar() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { telaEntrar(); return; }
    S.user = session.user;
    const [rl, ped] = await Promise.all([
      sb.from("lives").select("room_id,titulo,inicio,fim,duracao_min,gmv,pedidos,dados,obs").order("inicio", { ascending: false }).limit(5000),
      todosPedidos()
    ]);
    if (rl.error) { S.semTabela = /lives|schema cache|does not exist/i.test(rl.error.message || ""); if (!S.semTabela) toast("Não consegui ler as lives: " + rl.error.message, true); S.lives = []; }
    else { S.semTabela = false; S.lives = rl.data || []; }
    S.pedidos = ped;
    if (!S.periodo) { const m = new Date().toISOString().slice(0, 7); S.periodo = mesesComDados().includes(m) ? m : "tudo"; }
    render();
  }
  async function todosPedidos() {
    const out = []; const passo = 1000;
    for (let de = 0; de < 200000; de += passo) {
      const { data, error } = await sb.from("pedidos").select("pedido_id,status,tipo_conteudo,conteudo_id,gmv,comissao_est,data").order("data").range(de, de + passo - 1);
      if (error) { toast("Não consegui ler os pedidos: " + error.message, true); break; }
      out.push(...data); if (data.length < passo) break;
    }
    return out.filter((p) => pedidoValido(p.status)).map((p) => ({ id: p.pedido_id, canal: canal(p.tipo_conteudo), conteudo: p.conteudo_id || "", g: +p.gmv || 0, c: +p.comissao_est || 0, mes: String(p.data).slice(0, 7) }));
  }
  async function importar(arq) {
    const caixa = $("#importStatus"); caixa.textContent = "Lendo a planilha...";
    try {
      const lives = await lerPlanilha(arq);
      const ja = new Set(S.lives.map((l) => l.room_id));
      const linhas = lives.map((l) => ({ ...l, user_id: S.user.id, importado_em: new Date().toISOString() }));   // sem "obs": a sua anotação continua
      for (let i = 0; i < linhas.length; i += 500) {
        const { error } = await sb.from("lives").upsert(linhas.slice(i, i + 500), { onConflict: "user_id,room_id" });
        if (error) throw new Error(error.message);
      }
      const novas = lives.filter((l) => !ja.has(l.room_id)).length;
      toast(`${lives.length} lives lidas: ${novas} novas, ${lives.length - novas} atualizadas.`);
      S.periodo = ""; await carregar();
    } catch (e) { caixa.textContent = ""; toast(e.message || String(e), true); }
  }
  async function salvarObs(room, texto) {
    const { error } = await sb.from("lives").update({ obs: texto.slice(0, 1000) || null }).eq("room_id", room).eq("user_id", S.user.id);
    if (error) return toast("Não salvou a anotação: " + error.message, true);
    const l = S.lives.find((x) => x.room_id === room); if (l) l.obs = texto; toast("Anotação salva.");
  }

  /* ---------- Contas ---------- */
  const mesDaLive = (l) => String(l.inicio || "").slice(0, 7);
  function mesesComDados() { const s = new Set(); S.lives.forEach((l) => l.inicio && s.add(mesDaLive(l))); S.pedidos.forEach((p) => p.mes && s.add(p.mes)); return [...s].sort().reverse(); }
  const noPeriodo = (mes, per) => per === "tudo" || mes === per;
  const mesAnterior = (k) => { const [a, m] = k.split("-").map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`; };
  const v = (l, k) => (k === "gmv" ? +l.gmv || 0 : k === "pedidos" ? +l.pedidos || 0 : +(l.dados || {})[k] || 0);
  function somaLives(ls) {
    const t = { n: ls.length, min: 0, gmv: 0, pedidos: 0, views: 0, seg: 0, imp: 0, cliq: 0 };
    ls.forEach((l) => { t.min += +l.duracao_min || 0; t.gmv += v(l, "gmv"); t.pedidos += v(l, "pedidos"); t.views += v(l, "views"); t.seg += v(l, "seguidores"); t.imp += v(l, "impressoes"); t.cliq += v(l, "prod_cliques"); });
    t.porHora = t.min ? t.gmv / (t.min / 60) : 0; return t;
  }
  function somaCanais(per) {
    const t = { live: { g: 0, c: 0, ped: new Set() }, video: { g: 0, c: 0, ped: new Set() }, outro: { g: 0, c: 0, ped: new Set() } };
    S.pedidos.forEach((p) => { if (!noPeriodo(p.mes, per)) return; const x = t[p.canal]; x.g += p.g; x.c += p.c; x.ped.add(p.id); });
    return t;
  }
  function comissaoPorLive() { const m = {}; S.pedidos.forEach((p) => { if (p.canal === "live" && p.conteudo) m[p.conteudo] = (m[p.conteudo] || 0) + p.c; }); return m; }

  // Avaliação: vendas por hora da live contra a média das suas lives no período
  function avaliar(l, media) {
    const ph = l.duracao_min ? v(l, "gmv") / (l.duracao_min / 60) : 0;
    if (!v(l, "gmv")) return ['<span class="selo desce">Sem venda</span>', ph];
    if (!media) return ["", ph];
    const r = ph / media;
    return [r >= 1.2 ? '<span class="selo sobe">Acima da média</span>' : r <= 0.8 ? '<span class="selo alerta">Abaixo da média</span>' : '<span class="selo">Na média</span>', ph];
  }
  function agrupar(ls, chave, ordemNomes) {
    const g = {};
    ls.forEach((l) => { const k = chave(l); if (k == null) return; const x = g[k] || (g[k] = { n: 0, min: 0, gmv: 0, pedidos: 0 }); x.n++; x.min += +l.duracao_min || 0; x.gmv += v(l, "gmv"); x.pedidos += v(l, "pedidos"); });
    const linhas = ordemNomes.filter((k) => g[k]).map((k) => ({ nome: k, ...g[k], ph: g[k].min ? g[k].gmv / (g[k].min / 60) : 0 }));
    const candidatos = linhas.filter((x) => x.n >= 2); const melhor = (candidatos.length ? candidatos : linhas).reduce((a, b) => (b.ph > (a ? a.ph : -1) ? b : a), null);
    return { linhas, melhor: melhor && linhas.length > 1 ? melhor.nome : null };
  }
  const turno = (l) => { if (!l.inicio) return null; const h = new Date(l.inicio).getHours(); return h < 5 ? "Madrugada (0h–5h)" : h < 12 ? "Manhã (5h–12h)" : h < 18 ? "Tarde (12h–18h)" : "Noite (18h–24h)"; };
  const faixaDur = (l) => { const m = +l.duracao_min || 0; return m < 60 ? "Até 1 hora" : m < 120 ? "1 a 2 horas" : m < 180 ? "2 a 3 horas" : "3 horas ou mais"; };
  const diaSem = (l) => (l.inicio ? SEMANA[new Date(l.inicio).getDay()] : null);

  /* ---------- Telas ---------- */
  const voltar = `<div class="lives-voltar"><a class="btn sec pequeno" href="./">← Voltar ao painel</a></div>`;
  function telaEntrar() {
    el.innerHTML = `${voltar}<div class="cabeca"><div><h1>Lives</h1><p>Entre no painel primeiro.</p></div></div>
      <div class="card"><p class="vazio">Você ainda não entrou neste aparelho. Volte ao painel, entre com o seu e-mail e a sua senha e depois toque em <b>Lives</b> no menu.</p><a class="btn" href="./">Ir para o painel</a></div>`;
  }
  function cartaoImportar() {
    return `<div class="card"><div class="card-topo"><h2>Importar lives</h2><span class="sub">planilha "Creator LIVE Performance" do TikTok (.xlsx ou .csv)</span></div>
      <label class="solta" id="solta" for="arquivo"><strong>Solte a planilha aqui</strong><p>ou clique para escolher. Pode importar de novo o mesmo período: live repetida não duplica, só atualiza os números (a sua anotação continua).</p><span class="btn">Escolher arquivo</span><input id="arquivo" type="file" accept=".xlsx,.xls,.csv" hidden></label>
      <p class="frase" id="importStatus"></p></div>`;
  }
  function render() {
    if (S.semTabela) {
      el.innerHTML = `${voltar}<div class="cabeca"><div><h1>Lives</h1><p>Falta um passo no banco.</p></div></div>
        <div class="aviso"><span><b>Falta criar a tabela das lives no banco.</b> No Supabase, abra SQL Editor &gt; New query, cole o conteúdo do arquivo <b>lives.sql</b> e clique em Run. Depois recarregue esta página.</span></div>`;
      return;
    }
    const per = S.periodo, meses = mesesComDados();
    const ls = S.lives.filter((l) => noPeriodo(mesDaLive(l), per));
    const t = somaLives(ls), ant = per !== "tudo" ? somaLives(S.lives.filter((l) => mesDaLive(l) === mesAnterior(per))) : null;
    const rotPer = per === "tudo" ? "todo o período" : nomeMes(per);

    const filtro = `<div class="lives-filtro"><label class="lbl" for="selPer" style="margin:0">Período</label><select class="inp" id="selPer"><option value="tudo"${per === "tudo" ? " selected" : ""}>Todo o período</option>${meses.map((m) => `<option value="${m}"${m === per ? " selected" : ""}>${nomeMes(m)}</option>`).join("")}</select></div>`;
    const cab = `<div class="cabeca"><div><h1>Lives</h1><p>Desempenho das suas lives e quanto das suas vendas vem de LIVE e de vídeo. Período: ${esc(rotPer)}.</p></div>${filtro}</div>`;

    // 1. Live x Vídeo x Vitrine (extrato de pedidos de afiliado)
    const cn = somaCanais(per), totG = cn.live.g + cn.video.g + cn.outro.g, totC = cn.live.c + cn.video.c + cn.outro.c;
    const cls = { live: "c-live", video: "c-video", outro: "c-outro" };
    const CANAIS = `<div class="card"><div class="card-topo"><h2>LIVE x Vídeo</h2><span class="sub">pedidos de afiliado (aba Importar do painel) · ${esc(rotPer)}</span></div>
      ${totG ? `<div class="canal-barra" aria-hidden="true">${["live", "video", "outro"].map((k) => `<span class="${cls[k]}" style="width:${cn[k].g / totG * 100}%"></span>`).join("")}</div>
      <div class="tabela-caixa"><table><thead><tr><th>Canal</th><th class="num">Vendas</th><th class="num">% das vendas</th><th class="num">Comissão</th><th class="num">% da comissão</th><th class="num">Pedidos</th></tr></thead><tbody>
      ${["live", "video", "outro"].map((k) => `<tr><td><span class="canal-ponto ${cls[k]}"></span>${NOME_CANAL[k]}</td><td class="num">${real(cn[k].g)}</td><td class="num"><b>${pct(cn[k].g / totG * 100)}</b></td><td class="num">${real(cn[k].c)}</td><td class="num">${pct(totC ? cn[k].c / totC * 100 : 0)}</td><td class="num">${num(cn[k].ped.size)}</td></tr>`).join("")}
      <tr><td><b>Total</b></td><td class="num"><b>${real(totG)}</b></td><td class="num">100%</td><td class="num"><b>${real(totC)}</b></td><td class="num">100%</td><td class="num"><b>${num(cn.live.ped.size + cn.video.ped.size + cn.outro.ped.size)}</b></td></tr></tbody></table></div>
      <p class="frase">Só pedidos pagos ou a receber (Liquidado e Pendente), igual ao resto do painel. Os números da planilha de lives (abaixo) podem ser maiores: lá entra tudo o que a live vendeu, aqui só os pedidos de afiliado.</p>`
      : `<p class="vazio">Ainda não tem pedidos neste período. Importe o extrato de pedidos na aba <b>Importar</b> do painel.</p>`}</div>`;

    if (!S.lives.length) { el.innerHTML = `${voltar}${cab}${CANAIS}${cartaoImportar()}`; ligar(); return; }

    // 2. Números das lives no período
    const KPIS = `<div class="grade g4 kpis">
      <div class="card kpi escuro"><p class="rot">Vendas nas lives</p><div class="val">${real(t.gmv)}</div>${ant ? selo(t.gmv, ant.gmv) : ""}<small>${num(t.pedidos)} pedidos · ticket médio ${real(t.pedidos ? t.gmv / t.pedidos : 0)}</small></div>
      <div class="card kpi"><p class="rot">Lives feitas</p><div class="val">${num(t.n)}</div>${ant ? selo(t.n, ant.n) : ""}<small>${horas(t.min)} ao vivo · média de ${horas(t.n ? t.min / t.n : 0)} por live</small></div>
      <div class="card kpi"><p class="rot">Vendas por hora de live</p><div class="val">${real(t.porHora)}</div>${ant ? selo(t.porHora, ant.porHora) : ""}<small>o número para comparar uma live com a outra</small></div>
      <div class="card kpi"><p class="rot">Novos seguidores</p><div class="val">${num(t.seg)}</div>${ant ? selo(t.seg, ant.seg) : ""}<small>${num(t.views)} visualizações nas lives</small></div></div>`;
    const FUNIL = `<div class="card"><div class="card-topo"><h2>Caminho até a venda</h2><span class="sub">soma das lives · ${esc(rotPer)}</span></div><div class="funil">
      <div><small>A live apareceu</small><b>${num(t.imp)}</b><em>impressões</em></div>
      <div><small>Entraram</small><b>${num(t.views)}</b><em>${t.imp ? pct(t.views / t.imp * 100) + " de quem viu" : "&nbsp;"}</em></div>
      <div><small>Clicaram no produto</small><b>${num(t.cliq)}</b><em>${t.views ? pct(t.cliq / t.views * 100) + " de quem entrou" : "&nbsp;"}</em></div>
      <div><small>Pedidos</small><b>${num(t.pedidos)}</b><em>${t.cliq ? pct(t.pedidos / t.cliq * 100) + " de quem clicou" : "&nbsp;"}</em></div></div></div>`;

    // 3. Ranking de lives com avaliação
    const media = t.porHora, comLive = comissaoPorLive(), temCom = ls.some((l) => comLive[l.room_id]);
    const ORDENS = { data: ["Mais recentes", (a, b) => String(b.inicio).localeCompare(String(a.inicio))], gmv: ["Mais vendas", (a, b) => v(b, "gmv") - v(a, "gmv")],
      ph: ["Mais vendas por hora", (a, b) => (b.duracao_min ? v(b, "gmv") / b.duracao_min : 0) - (a.duracao_min ? v(a, "gmv") / a.duracao_min : 0)],
      views: ["Mais visualizações", (a, b) => v(b, "views") - v(a, "views")], seg: ["Mais seguidores", (a, b) => v(b, "seguidores") - v(a, "seguidores")] };
    const ordenadas = ls.slice().sort(ORDENS[S.ordem][1]);
    const nCols = temCom ? 11 : 10;
    const linhas = ordenadas.map((l) => {
      const [nota, ph] = avaliar(l, media), aberta = S.aberta === l.room_id;
      const lin = `<tr class="live-linha${aberta ? " live-aberta" : ""}" data-room="${esc(l.room_id)}" tabindex="0"><td>${esc(dataHora(l.inicio))}</td><td>${esc(l.titulo || "Sem título")}${l.obs ? ' <span title="tem anotação">📝</span>' : ""}</td><td class="num">${horas(l.duracao_min)}</td>
        <td class="num"><b>${real(v(l, "gmv"))}</b></td>${temCom ? `<td class="num">${comLive[l.room_id] ? real(comLive[l.room_id]) : "—"}</td>` : ""}<td class="num">${num(v(l, "pedidos"))}</td><td class="num">${real(ph)}</td>
        <td class="num">${num(v(l, "views"))}</td><td class="num">${pct(v(l, "ctr"), 1)}</td><td class="num">${num(v(l, "seguidores"))}</td><td>${nota}</td></tr>`;
      if (!aberta) return lin;
      const d = { ...(l.dados || {}), gmv: l.gmv, pedidos: l.pedidos };
      return lin + `<tr class="live-detalhe"><td colspan="${nCols}"><div class="live-metricas">${DETALHE.map(([k, n, f]) => `<div><small>${esc(n)}</small><b>${fmt(d[k], f)}</b></div>`).join("")}</div>
        <label class="lbl" for="obs-${esc(l.room_id)}">Sua anotação sobre esta live (produtos, o que funcionou, o que mudar)</label>
        <textarea class="inp live-obs" id="obs-${esc(l.room_id)}" data-obs="${esc(l.room_id)}" maxlength="1000" placeholder="Ex.: lancei a linha infantil, o kit com desconto vendeu mais depois das 10h">${esc(l.obs || "")}</textarea>
        <p class="frase">Salva sozinha quando você sai do campo.</p></td></tr>`;
    }).join("");
    const RANK = `<div class="card"><div class="card-topo"><h2>Suas lives</h2><span class="sub">${num(ls.length)} no período · toque numa live para ver tudo</span><span class="espaco"></span>
      <select class="inp" id="selOrdem" style="width:auto">${Object.entries(ORDENS).map(([k, [n]]) => `<option value="${k}"${k === S.ordem ? " selected" : ""}>${n}</option>`).join("")}</select></div>
      ${ls.length ? `<div class="tabela-caixa"><table><thead><tr><th>Início</th><th>Título</th><th class="num">Duração</th><th class="num">Vendas</th>${temCom ? '<th class="num">Comissão</th>' : ""}<th class="num">Pedidos</th><th class="num">Vendas/hora</th><th class="num">Views</th><th class="num">CTR produto</th><th class="num">Seguidores</th><th>Avaliação</th></tr></thead><tbody>${linhas}</tbody></table></div>
      <p class="frase">Avaliação: vendas por hora da live comparadas com a sua média no período (${real(media)} por hora). Acima da média = 20% ou mais acima; abaixo = 20% ou mais abaixo.${temCom ? " Comissão: dos pedidos de afiliado ligados a esta live." : ""}</p>` : `<p class="vazio">Nenhuma live neste período.</p>`}</div>`;

    // 4. Quando a live vende mais
    const tabelaGrupo = (titulo, g) => `<div class="card"><div class="card-topo"><h2>${titulo}</h2></div>${g.linhas.length ? `<div class="tabela-caixa"><table><thead><tr><th></th><th class="num">Lives</th><th class="num">Horas</th><th class="num">Vendas</th><th class="num">Vendas/hora</th></tr></thead><tbody>
      ${g.linhas.map((x) => `<tr${x.nome === g.melhor ? ' class="melhor"' : ""}><td>${esc(x.nome)}${x.nome === g.melhor ? ' <span class="selo sobe">melhor</span>' : ""}</td><td class="num">${num(x.n)}</td><td class="num">${horas(x.min)}</td><td class="num">${real(x.gmv)}</td><td class="num">${real(x.ph)}</td></tr>`).join("")}</tbody></table></div>` : '<p class="vazio">Sem lives.</p>'}</div>`;
    const QUANDO = ls.length >= 3 ? `<div class="secao-titulo"><h2>Quando a sua live vende mais</h2></div>
      <div class="grade g3">${tabelaGrupo("Horário de início", agrupar(ls, turno, ["Madrugada (0h–5h)", "Manhã (5h–12h)", "Tarde (12h–18h)", "Noite (18h–24h)"]))}
      ${tabelaGrupo("Dia da semana", agrupar(ls, diaSem, ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"]))}
      ${tabelaGrupo("Duração da live", agrupar(ls, faixaDur, ["Até 1 hora", "1 a 2 horas", "2 a 3 horas", "3 horas ou mais"]))}</div>
      <p class="frase">"Melhor" = mais vendas por hora entre os grupos com pelo menos 2 lives. Quanto mais lives você importar, mais confiável fica.</p>` : "";

    el.innerHTML = `${voltar}${cab}${KPIS}${CANAIS}${FUNIL}${RANK}${QUANDO}${cartaoImportar()}`;
    ligar();
  }

  function ligar() {
    const per = $("#selPer"); if (per) per.onchange = () => { S.periodo = per.value; S.aberta = null; render(); };
    const ord = $("#selOrdem"); if (ord) ord.onchange = () => { S.ordem = ord.value; render(); };
    const inp = $("#arquivo"), solta = $("#solta");
    if (inp) inp.onchange = () => { if (inp.files[0]) importar(inp.files[0]); };
    if (solta) {
      solta.ondragover = (e) => { e.preventDefault(); solta.classList.add("sobre"); };
      solta.ondragleave = () => solta.classList.remove("sobre");
      solta.ondrop = (e) => { e.preventDefault(); solta.classList.remove("sobre"); const f = e.dataTransfer.files[0]; if (f) importar(f); };
    }
    el.querySelectorAll("tr.live-linha").forEach((tr) => {
      const abrir = () => { S.aberta = S.aberta === tr.dataset.room ? null : tr.dataset.room; render(); };
      tr.onclick = abrir; tr.onkeydown = (e) => { if (e.key === "Enter") abrir(); };
    });
    el.querySelectorAll("textarea[data-obs]").forEach((ta) => {
      ta.onclick = (e) => e.stopPropagation();
      ta.onblur = () => { const l = S.lives.find((x) => x.room_id === ta.dataset.obs); if ((l && l.obs || "") !== ta.value) salvarObs(ta.dataset.obs, ta.value.trim()); };
    });
  }

  sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") telaEntrar(); });
  carregar().catch((e) => { el.innerHTML = `${voltar}<div class="card"><p class="vazio">Não consegui abrir a página: ${esc(e.message || e)}</p></div>`; });
  window.__lives = { lerPlanilha, S, render };   // só para teste
})();
