"use strict";
/* Vermelho como a Lua — regras usadas pelo servidor (salas online) e pelo Modo Teste. */
(function (root) {
  const FACCOES = ["Cidade", "Máfia", "Neutro"];
  /* id: [nome, facção, categoria, limite] */
  const PAPEIS = {
    medico: ["Médico", "Cidade", "protecao", 3], guarda: ["Guarda-Costas", "Cidade", "protecao", 1],
    detetive: ["Detetive", "Cidade", "investigacao", 1], espiao: ["Espião", "Cidade", "investigacao", 1], medium: ["Médium", "Cidade", "investigacao", 2],
    vigia: ["Vigia", "Cidade", "investigacao", 2], arauto: ["Arauto", "Cidade", "investigacao", 2],
    coronador: ["Coronador", "Cidade", "investigacao", 1], vidente: ["Vidente", "Cidade", "investigacao", 1],
    prefeito: ["Prefeito", "Cidade", "suporte", 1], acompanhante: ["Acompanhante", "Cidade", "suporte", 2], juiz: ["Juiz", "Cidade", "suporte", 1],
    veterano: ["Veterano", "Cidade", "ataque", 1], carcereiro: ["Carcereiro", "Cidade", "ataque", 1], xerife: ["Xerife", "Cidade", "ataque", 1],
    chefe: ["Chefão da Máfia", "Máfia", "chefe", 1], mafioso: ["Mafioso", "Máfia", "mafioso", 1], investigador: ["Investigador", "Máfia", "apoio", 1],
    chantagista: ["Chantagista", "Máfia", "apoio", 1], incriminador: ["Incriminador", "Máfia", "apoio", 1], encapuzado: ["Encapuzado", "Máfia", "encapuzado", 1],
    coringa: ["Coringa", "Neutro", "neutro", 1], serial: ["Serial-Killer", "Neutro", "neutro", 1], lobisomem: ["Lobisomem", "Neutro", "neutro", 1], incendiario: ["Incendiário", "Neutro", "neutro", 1], xerifec: ["Xerife Corrupto", "Neutro", "neutro", 1],
    pistoleiro: ["Pistoleiro", "Neutro", "neutro", 1], amaldicoado: ["Amaldiçoado", "Neutro", "neutro", 1]
  };
  const IDS = Object.keys(PAPEIS);
  const nome = id => PAPEIS[id][0], faccao = id => PAPEIS[id][1], categoria = id => PAPEIS[id][2], limite = id => PAPEIS[id][3];
  const ehMafia = id => !!PAPEIS[id] && faccao(id) === "Máfia";

  /* ordem das vagas de cada facção (null = qualquer) */
  const VAGAS = {
    Cidade: [["protecao"], ["investigacao"], ["suporte"], ["investigacao", "suporte"], null, null, null, null, null, null, null],
    "Máfia": [["chefe"], ["mafioso"], ["apoio"], ["apoio"], ["apoio"], ["encapuzado"]],
    Neutro: [null, null, null, null]
  };

  /* Modo Clássico: [Cidade, Máfia, Neutro] */
  const CLASSICO = {
    6: ["420"], 7: ["520", "421"], 8: ["530", "521", "422", "620"], 9: ["630", "531", "621", "522", "423", "720"],
    10: ["730", "640", "631", "532", "523", "424", "820"], 11: ["740", "641", "731", "632", "533", "623", "524", "830"],
    12: ["840", "750", "741", "642", "732", "633", "534", "930"]
  };
  const comp = s => ({ Cidade: parseInt(s[0], 36), "Máfia": +s[1], Neutro: +s[2] });
  const lista = a => a.map(([c, m, n]) => ({ Cidade: c, "Máfia": m, Neutro: n || 0 }));
  const COMPOSICOES = {};
  for (const n in CLASSICO) COMPOSICOES[n] = CLASSICO[n].map(comp);
  COMPOSICOES[13] = lista([[8, 5], [7, 5, 1], [8, 4, 1], [7, 4, 2], [6, 4, 3], [7, 3, 3], [6, 3, 4], [9, 4]]);
  COMPOSICOES[14] = lista([[8, 6], [8, 5, 1], [8, 4, 2], [7, 5, 2], [7, 4, 3], [6, 4, 4], [7, 3, 4], [9, 5]]);
  COMPOSICOES[15] = lista([[9, 6], [9, 5, 1], [8, 6, 1], [8, 5, 2], [8, 4, 3], [7, 5, 3], [7, 4, 4], [8, 3, 4], [10, 5]]);
  COMPOSICOES[16] = lista([[10, 6], [9, 6, 1], [10, 5, 1], [9, 5, 2], [10, 4, 2], [9, 4, 3], [8, 5, 3], [8, 4, 4], [7, 5, 4], [9, 3, 4], [11, 5]]);

  const rnd = a => a[Math.floor(Math.random() * a.length)];
  const shuf = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  /* ---------- Sorteio ---------- */
  const elegiveis = (fac, off) => IDS.filter(id => faccao(id) === fac && !(off || []).includes(id));
  const serve = (vaga, id) => !vaga || vaga.includes(categoria(id));
  /* vagas em que um papel pode entrar; se nenhum papel elegível serve numa vaga, ela vira "qualquer" */
  function vagasDe(fac, k, off) {
    const pool = elegiveis(fac, off);
    return Array.from({ length: k }, (_, i) => { const v = VAGAS[fac][i] || null; return pool.some(id => serve(v, id)) ? v : null; });
  }
  /* monta uma facção com k vagas; "desejo" é um papel que precisa entrar. null se não der */
  function montar(fac, k, off, desejo) {
    const vagas = vagasDe(fac, k, off), pool = elegiveis(fac, off), usado = {}, saida = new Array(k);
    const por = (i, id) => { saida[i] = id; usado[id] = (usado[id] || 0) + 1; };
    if (desejo) {
      const i = rnd(vagas.map((v, i) => serve(v, desejo) ? i : -1).filter(i => i >= 0));
      if (i === undefined || !pool.includes(desejo)) return null;
      por(i, desejo);
    }
    for (let i = 0; i < k; i++) {
      if (saida[i]) continue;
      const livre = pool.filter(id => (usado[id] || 0) < limite(id));
      let c = livre.filter(id => serve(vagas[i], id));
      if (!c.length) c = livre;
      if (!c.length) return null;
      por(i, rnd(c));
    }
    return saida;
  }
  const podeSer = (c, off, desejo) => {
    if (!desejo || !desejo.fac) return true;
    const k = c[desejo.fac];
    if (!k) return false;
    return !desejo.papel || (faccao(desejo.papel) === desejo.fac && !(off || []).includes(desejo.papel) && vagasDe(desejo.fac, k, off).some(v => serve(v, desejo.papel)));
  };
  /* composições possíveis: Clássico (lista) ou a escolhida pelo anfitrião */
  function composicoes(n, cfg) {
    if (cfg && cfg.modo === "custom") {
      const m = Math.max(1, Math.min(6, cfg.maf, n - 1)), u = Math.max(0, Math.min(4, cfg.neu, n - 1 - m));
      return [{ Cidade: n - m - u, "Máfia": m, Neutro: u }];
    }
    return COMPOSICOES[n] || [];
  }
  const offDe = cfg => cfg && cfg.modo === "custom" ? cfg.off || [] : [];
  /* motivo pelo qual não dá para sortear (ou null) */
  function problema(n, cfg) {
    if (cfg && cfg.modo === "caos") return n < 6 || n > 16 ? "O Modo Caos é para 6 a 16 jogadores." : null;
    const cs = composicoes(n, cfg), off = offDe(cfg);
    if (!cs.length) return "O Modo Clássico é para 6 a 16 jogadores.";
    for (const fac of FACCOES) {
      const max = elegiveis(fac, off).reduce((s, id) => s + limite(id), 0);
      if (cs[0][fac] > max) return "Os papéis de " + fac + " habilitados só preenchem " + max + " de " + cs[0][fac] + " vagas. Habilite mais papéis.";
    }
    return null;
  }
  /* opções da Estrela Cadente: { facção: [papéis possíveis] } (só facções possíveis) */
  function opcoes(n, cfg) {
    const cs = composicoes(n, cfg), off = offDe(cfg), r = {};
    for (const fac of FACCOES) {
      if (!cs.some(c => c[fac] > 0)) continue;
      const ids = elegiveis(fac, off).filter(papel => cs.some(c => podeSer(c, off, { fac, papel })));
      if (ids.length) r[fac] = ids;
    }
    return r;
  }
  /* sorteia os papéis de n jogadores; desejo = {i, fac, papel|null} */
  function sortear(n, cfg, desejo) {
    if (problema(n, cfg)) return null;
    if (cfg && cfg.modo === "caos") {
      /* todos os papéis com a mesma chance, só respeitando os limites; refaz se não houver quem enfrente a Cidade */
      const hostil = id => faccao(id) === "Máfia" || ["serial", "lobisomem", "incendiario", "pistoleiro", "xerifec"].includes(id);
      for (;;) {
        const deck = desejo && desejo.papel ? [desejo.papel] : [];
        while (deck.length < n) deck.push(rnd(IDS.filter(id => deck.filter(x => x === id).length < limite(id))));
        if (!deck.some(hostil)) continue;
        if (!desejo || !desejo.papel) return deck;
        const p = deck.shift(); shuf(deck); deck.splice(desejo.i, 0, p); return deck;
      }
    }
    const off = offDe(cfg), c = rnd(composicoes(n, cfg).filter(c => podeSer(c, off, desejo)));
    if (!c) return desejo ? sortear(n, cfg) : null;
    const deck = [];
    for (const fac of FACCOES) deck.push(...montar(fac, c[fac], off, desejo && desejo.fac === fac ? desejo.papel : null));
    shuf(deck);
    if (desejo && desejo.fac) {
      const j = rnd(deck.map((id, j) => faccao(id) === desejo.fac && (!desejo.papel || id === desejo.papel) ? j : -1).filter(j => j >= 0));
      [deck[desejo.i], deck[j]] = [deck[j], deck[desejo.i]];
    }
    return deck;
  }

  /* ---------- Noite ----------
     jogadores: [{name, role, alive, revealed, alerts, noExec, cause}] */
  const APOIO = ["chantagista", "incriminador", "investigador", "encapuzado"];
  const NOTURNOS = ["vigia", "medico", "detetive", "acompanhante", "espiao", "serial", "medium", "lobisomem", "incendiario", "arauto", "guarda", "juiz", "coronador", "vidente", "amaldicoado"];
  const SAEM = ["medico", "detetive", "acompanhante", "chantagista", "incriminador", "espiao", "investigador", "chefe", "serial", "lobisomem", "incendiario", "encapuzado", "arauto", "guarda", "juiz", "coronador", "pistoleiro", "amaldicoado", "faro"];
  const CAUSA = { duelo: "um duelo", pistoleiro: "tiro de um Pistoleiro", pistoleiroerro: "palpite errado de um Pistoleiro", maldicao: "Maldição", mafia: "assassinato pela Máfia", serial: "facadas de um Serial-Killer", lobo: "ataque de um Lobisomem", fogo: "queimaduras de um incêndio", vet: "tiro de um Veterano em alerta", emb: "emboscada na porta de casa", exec: "execução pelo Carcereiro", enf: "enforcamento pela Cidade", guarda: "morto por um Guarda-Costas", tiro: "tiro do Xerife", culpa: "remorso (suicídio por culpa)" };
  /* "estado" guarda em .uivadas as noites de Lua Cheia adiantadas pelo Lobisomem; o ciclo de 4 noites não muda */
  const luaCheia = (noite, estado) => noite % 4 === 0 || !!(estado && estado.uivadas && estado.uivadas.includes(noite));
  const UIVO = "Um Lobisomem uivou, adiantando a próxima Lua Cheia.";
  const podeUivar = p => !!p && p.alive && p.role === "lobisomem" && !p.usouUivo;
  /* uso único; quem chama confere podeUivar e faz a noite cair. "noite" é a última que passou */
  function uivar(estado, p, noite) { p.usouUivo = true; estado.uivadas = (estado.uivadas || []).concat(noite + 1); return UIVO; }
  const INSTITUCIONAIS = ["detetive", "prefeito", "xerife", "carcereiro"];
  const CHANCE_CULPA = 0.7, BALAS_XERIFE = 2;
  const vivo = (ps, id) => ps.findIndex(p => p.alive && p.role === id);
  function chefeAtual(ps) {
    for (const id of ["chefe", "mafioso", "chantagista", "investigador", "encapuzado", "incriminador"]) { const i = vivo(ps, id); if (i >= 0) return i; }
    return -1;
  }
  /* quem comanda o ataque: com o Chefão preso, o Mafioso escolhe o alvo */
  function comando(ps, preso) {
    const c = chefeAtual(ps), m = vivo(ps, "mafioso");
    return c >= 0 && preso === c && ps[c].role === "chefe" && m >= 0 ? m : c;
  }
  const metaDuelos = n => n <= 5 ? 1 : n <= 10 ? 2 : 3;
  /* ----- duelo: o desafio é feito de dia; o duelo acontece na noite seguinte ----- */
  const desafiaveis = (ps, i, noite) => { const p = ps[i];
    if (!p || !p.alive || p.role !== "pistoleiro" || p.desafio != null || p.semDuelo === noite) return [];
    return ps.map((_, t) => t).filter(t => t !== i && ps[t].alive && !(p.duelados || []).includes(t)); };
  function desafiar(ps, i, t, noite) { if (!desafiaveis(ps, i, noite).includes(t)) return false; ps[i].desafio = t; return true; }
  function iniciarDuelo(ps, noite, preso) {
    const p = ps.findIndex(q => q.alive && q.role === "pistoleiro" && q.desafio != null);
    if (p < 0) return null;
    const d = ps[p].desafio; ps[p].desafio = null;
    if (!ps[d].alive) return null;
    if (preso === p || preso === d) return { p, d, fim: true, avisos: [p, d].map(i => [i, "O duelo foi cancelado: um dos duelistas está preso."]) };
    const r = ps[d].role;
    if (r === "chefe" || r === "xerife" || (r === "lobisomem" && luaCheia(noite, ps))) return { p, d, fim: true, morreu: p, avisos: [[p, "Você desafiou a pessoa errada e morreu antes de o duelo começar."]] };
    ps[p].duelados = (ps[p].duelados || []).concat(d); /* só conta quando o duelo acontece */
    const duelo = { p, d, noite, atq: {}, avisos: [] };
    if (ehMafia(r)) ps.forEach((q, i) => { if (i !== d && q.alive && ehMafia(q.role)) duelo.avisos.push([i, ps[d].name + " foi desafiado para um duelo e não participa do chat esta noite."]); });
    return duelo;
  }
  /* o Pistoleiro tenta o papel do Desafiante; o Desafiante tenta a identidade do Pistoleiro */
  const opcoesAtaque = (ps, u, i) => i === u.p ? IDS.slice() : ps.map((_, t) => t).filter(t => t !== u.d && ps[t].alive);
  function atacar(ps, u, i, x) {
    if (u.fim || (i !== u.p && i !== u.d) || u.atq[i] !== undefined || !opcoesAtaque(ps, u, i).includes(x)) return false;
    u.atq[i] = x; return true;
  }
  const dueloBot = (ps, u, i) => atacar(ps, u, i, rnd(opcoesAtaque(ps, u, i)));
  /* devolve quem morre ({vitima, autor}) e as mensagens; marca a vitória e o castigo do Pistoleiro */
  function resolverDuelo(ps, u) {
    if (!u) return null;
    const out = { duelante: u.fim ? -1 : u.d, mortes: [], msgs: [], revela: [] };
    if (u.fim) { if (u.morreu !== undefined) out.mortes.push({ vitima: u.morreu, autor: -1 }); return out; }
    if (!ps[u.p].alive || !ps[u.d].alive) return out; /* um duelista já saiu: não há duelo */
    const { p, d } = u, say = (i, t) => out.msgs.push([i, t]);
    const hp = u.atq[p] === ps[d].role, hd = u.atq[d] === p;
    if (hp !== hd) {
      const vence = hp ? p : d, v = hp ? d : p;
      out.mortes.push({ vitima: v, autor: vence }); say(vence, "Você acertou o tiro e venceu o duelo."); say(v, "Você errou o tiro e morreu no duelo.");
      if (hp) ps[p].mortes = (ps[p].mortes || 0) + 1;
    } else {
      ps[p].semDuelo = u.noite + 1;
      say(p, (hp ? "Ambos acertaram" : "Ambos erraram") + ": ninguém morreu e você não poderá desafiar na próxima noite.");
      say(d, (hp ? "Ambos acertaram: ninguém morreu. Agora você sabe que " + ps[p].name + " é o Pistoleiro." : "Ambos erraram: ninguém morreu."));
      if (hp) out.revela.push([d, p, "pistoleiro"]);
    }
    return out;
  }
  /* avisos dados no início da noite sobre a prisão: [[jogador, texto]] */
  function avisosPrisao(ps, preso, fuga) {
    if (fuga != null) return [[vivo(ps, "carcereiro"), "O prisioneiro transformou-se em um Lobisomem e fugiu."], [fuga, "O Carcereiro tentou prendê-lo, mas você o matou e fugiu."]];
    if (preso == null || !ps[preso] || !ehMafia(ps[preso].role)) return [];
    return ps.map((p, i) => i !== preso && p.alive && ehMafia(p.role) ? [i, ps[preso].name + " está preso pelo Carcereiro."] : null).filter(Boolean);
  }
  /* habilidade noturna de quem está em i ("chefe" = quem comanda o ataque da Máfia) */
  function habilidade(ps, noite, i, preso) {
    const p = ps[i];
    if (!p || !p.alive) return null;
    if (ehMafia(p.role)) return comando(ps, preso) === i ? "chefe" : APOIO.includes(p.role) ? p.role : null;
    if (p.role === "lobisomem" && !luaCheia(noite, ps)) return "faro";
    return NOTURNOS.includes(p.role) ? p.role : null;
  }
  function podeAlvo(k, ps, t, i) {
    const q = ps[t];
    if (!k || !q) return false;
    if (k === "vidente") return false;
    if (k === "medium") return !q.alive;
    if (!q.alive) return false;
    if (k === "amaldicoado") return t !== i && !q.revealed && !q.juizRev;
    if (k === "lobisomem") return true;
    if (k === "chefe" || k === "chantagista" || k === "incriminador" || k === "investigador") return !ehMafia(q.role);
    if (k === "espiao" && (ps[i].espiados || []).includes(t)) return false;
    if (k === "faro" && (ps[i].farejados || []).includes(t)) return false;
    return t !== i;
  }
  /* resultado do Detetive. Quem já matou outro jogador é Assassino, mesmo se incriminado */
  function suspeita(ps, t, autores, forjado, noite) {
    const r = ps[t].role, bem = "Cidadão de bem";
    if (r === "chefe" || (r === "lobisomem" && !luaCheia(noite, ps))) return bem;
    const matouOutro = (a, vitima) => vitima !== t && !!a && a.idx.includes(t);
    if (ps.some((v, i) => matouOutro(v.autor, i)) || [...autores].some(([i, a]) => matouOutro(a, i))) return "Assassino";
    return faccao(r) === "Cidade" && !forjado ? bem : "Suspeito";
  }
  /* papel que Arauto, Espião e Vidente enxergam */
  const mostrado = p => p.role === "chefe" && p.disfarce || p.role;
  const disfarces = () => IDS.filter(id => faccao(id) === "Cidade" && id !== "xerife" && id !== "espiao");
  function disfarcar(ps, i, papel) {
    const p = ps[i];
    if (!p || !p.alive || p.role !== "chefe" || p.disfarce || !disfarces().includes(papel)) return null;
    p.disfarce = papel; return "Seu disfarce agora é " + nome(papel) + ".";
  }
  function eliminar(ps, i) {
    const p = ps[i];
    if (!p || !p.alive || p.role !== "investigador" || p.elimHoje) return null;
    const vistos = p.eliminados || [], resta = IDS.filter(id => faccao(id) === "Cidade" && !vistos.includes(id) && !ps.some(q => q.role === id));
    if (!resta.length) return "Não há mais papéis da Cidade ausentes para descobrir.";
    const x = rnd(resta); p.eliminados = vistos.concat(x); p.elimHoje = true;
    return nome(x) + " não está nesta partida.";
  }
  const falsos = fac => IDS.filter(x => faccao(x) === fac && !["xerife", "xerifec", "espiao"].includes(x));
  /* monta os papéis do modo Deus. vals[i]: "" (aleatório), "fac:Facção" ou o id do papel */
  function montarDeus(vals) {
    const n = vals.length, deck = Array(n).fill(null), usado = {};
    const por = (i, id) => { deck[i] = id; usado[id] = (usado[id] || 0) + 1; };
    const comp = Object.assign({}, rnd(composicoes(n)) || { Cidade: n - (n >= 5 ? 2 : 1), "Máfia": 1, Neutro: n >= 5 ? 1 : 0 });
    for (let i = 0; i < n; i++) if (IDS.includes(vals[i])) {
      if ((usado[vals[i]] || 0) >= limite(vals[i])) return { erro: "Limite do papel " + nome(vals[i]) + " excedido." };
      por(i, vals[i]); comp[faccao(vals[i])]--;
    }
    const vagas = [];
    vals.forEach((v, i) => { const f = String(v || "").slice(4); if (!deck[i] && FACCOES.includes(f)) { vagas.push([i, f]); comp[f]--; } });
    shuf(vals.map((_, i) => i).filter(i => !deck[i] && !vagas.some(v => v[0] === i))).forEach(i => {
      const f = comp["Máfia"] > 0 ? "Máfia" : rnd(FACCOES.flatMap(x => Array(Math.max(0, comp[x] || 0)).fill(x))) || "Cidade";
      vagas.push([i, f]); comp[f]--;
    });
    for (const [i, f] of vagas) {
      const livre = IDS.filter(id => faccao(id) === f && (usado[id] || 0) < limite(id));
      if (!livre.length) return { erro: "Não há papéis suficientes de " + f + "." };
      por(i, f === "Máfia" && !usado.chefe ? "chefe" : rnd(livre));
    }
    if (!deck.some(id => faccao(id) !== "Cidade")) return { erro: "Escolha ao menos um papel da Máfia ou Neutro." };
    return { deck };
  }
  function relatorio(id, forjado, disfarce) {
    if ((id === "xerife" || id === "xerifec") && !forjado) return shuf([nome("xerife"), nome("xerifec")]).join(", ");
    return shuf(FACCOES.map(f => {
      if (id === "chefe") return nome(f === "Cidade" && disfarce ? disfarce : rnd(falsos(f).filter(x => x !== id)));
      return nome(f === faccao(id) && !forjado ? id : rnd(falsos(f).filter(x => x !== id)));
    })).join(", ");
  }

  /* s = {ps, noite, escolhas:{i:alvo} (-1 = fósforo), alerta:Set, executar:Set, lock, preso, falhaPrisao, gasolina:Set} */
  function resolverNoite(s) {
    const { ps, noite } = s, msgs = ps.map(() => []), aviso = [], causa = new Map(), aprendeu = [], calados = [];
    const say = (i, t) => { if (i >= 0) msgs[i].push(t); };
    const todos = id => ps.map((p, i) => p.alive && p.role === id ? i : -1).filter(i => i >= 0);
    const um = id => vivo(ps, id);
    const preso = s.preso != null && ps[s.preso] && ps[s.preso].alive ? s.preso : -1;
    const K = ps.map((_, i) => habilidade(ps, noite, i, preso));
    /* escolhas válidas: Lockdown e prisão cancelam */
    const barrado = []; /* quem escolheu o prisioneiro */
    const tentou = [];
    const duelo = s.duelo || null, duelante = duelo && duelo.duelante !== undefined && !duelo.morreuAntes ? duelo.duelante : -1;
    const A = ps.map((_, i) => {
      const t = s.escolhas[i], k = K[i];
      if (t === undefined || t === null || !k || i === preso || i === duelante) return null;
      if (t === -1) return k === "incendiario" ? -1 : null;
      if (!podeAlvo(k, ps, t, i)) return null;
      if (s.lock && SAEM.includes(k) && !(k === "lobisomem" && t === i)) return null;
      if (t === preso && k !== "encapuzado") { barrado.push(i); if ((k !== "arauto" && k !== "pistoleiro") || PAPEIS[(s.palpites || {})[i]]) tentou.push(i); return null; }
      return t;
    });
    /* revista do Xerife Corrupto: até 3 casas; Lockdown e prisão cancelam */
    const R3 = ps.map((_, i) => {
      const t = s.escolhas[i];
      if (K[i] !== "xerifec" || i === preso || !Array.isArray(t) || s.lock) return null;
      const u = [...new Set(t)].filter(x => podeAlvo("xerifec", ps, x, i)).slice(0, 3);
      if (!u.length) return null;
      if (u.includes(preso)) { barrado.push(i); tentou.push(i); return null; }
      return u;
    });
    const bloqueados = new Set();
    const palpites = s.palpites || {}, palp = i => PAPEIS[palpites[i]] ? palpites[i] : null;
    ps.forEach((_, i) => { if (A[i] !== null && (K[i] === "arauto" || K[i] === "pistoleiro") && (!palp(i) || (K[i] === "arauto" && palp(i) === "chefe"))) A[i] = null; });
    const cmd = comando(ps, preso), alvoMafia = cmd >= 0 && K[cmd] === "chefe" ? A[cmd] : null;
    const loboCheio = i => ps[i].role === "lobisomem" && luaCheia(noite, ps);
    todos("acompanhante").forEach(a => {
      const t = A[a];
      if (t === null || ps[t].role === "acompanhante" || loboCheio(t)) return;
      if (alvoMafia === a && (t === cmd || ps[t].role === "mafioso")) return; /* não impede o ataque contra ela mesma */
      bloqueados.add(t);
    });
    if (duelante >= 0) bloqueados.add(duelante);
    const blq = i => i >= 0 && ps[i].role !== "veterano" && (bloqueados.has(i) || i === preso);
    const acao = i => i >= 0 && A[i] !== null && !blq(i) ? A[i] : null;

    const ch = chefeAtual(ps), mf = um("mafioso"), ex = mf >= 0 && !blq(mf) ? mf : ch;
    const ict = um("incriminador"), lb = um("lobisomem"), sk = um("serial"), vet = um("veterano"), ar = um("incendiario"), enc = um("encapuzado"), jlr = um("carcereiro"), cht = um("chantagista"), esp = um("espiao"), det = um("detetive"), inv = um("investigador");
    const vetOn = vet >= 0 && vet !== preso && vet !== duelante && ps[vet].alerts > 0 && s.alerta.has(vet) ? vet : -1;
    const forjado = t => ict >= 0 && K[ict] === "incriminador" && !blq(ict) && A[ict] === t;
    const imune = i => ps[i].role === "chefe" || (ps[i].role === "lobisomem" && luaCheia(noite, ps));

    const dAcompLobo = [];
    todos("acompanhante").forEach(a => {
      const t = A[a];
      if (t === null) return;
      if (loboCheio(t)) { dAcompLobo.push(a); say(a, "Você tentou distrair um Lobisomem transformado e foi morto."); return; }
      say(a, "Você distraiu " + ps[t].name + " esta noite.");
      if (t !== duelante && bloqueados.has(t) && ps[t].role !== "veterano" && !msgs[t].some(m => m.startsWith("Você foi distraído"))) say(t, "Você foi distraído: sua habilidade não funcionou esta noite.");
    });
    if (preso >= 0) say(preso, "Você foi preso pelo Carcereiro e não pôde sair de casa esta noite.");
    /* se a ordem era do Chefão, o Mafioso que iria executá-la também é avisado */
    if (barrado.includes(cmd) && ex !== cmd && ex !== preso) barrado.push(ex);
    [...new Set(barrado)].forEach(i => say(i, "Seu alvo estava aprisionado."));
    if (s.lock) aviso.push("🔒 O Prefeito decretou Lockdown: ninguém saiu de casa esta noite.");
    if (cht >= 0 && K[cht] === "chantagista" && acao(cht) !== null) {
      const ct = A[cht];
      if (ps[ct].role === "arauto") { say(cht, "Seu alvo é imune à chantagem."); say(ct, "O Chantagista " + ps[cht].name + " tentou chantageá-lo, mas você é imune."); }
      else { calados.push(ct); aviso.push("✉️ " + ps[ct].name + " foi chantageado e não poderá falar hoje."); }
    }
    const autores = new Map(), guardaMatou = new Map(), feitos = new Map();
    const feito = (vitima, au) => { if (vitima < 0 || au < 0) return; if (!feitos.has(vitima)) feitos.set(vitima, new Set()); feitos.get(vitima).add(au); };

    const att = cmd >= 0 && !blq(cmd) && !blq(ex) && K[cmd] === "chefe" && A[cmd] !== null ? A[cmd] : -1;
    if (att >= 0 && ex === ch && mf >= 0 && mf !== ch && blq(mf)) say(ch, "O Mafioso não pôde agir: você executou o ataque com as próprias mãos.");
    const medicos = todos("medico").filter(m => acao(m) !== null);
    const curado = x => !ps[x].revealed && !ps[x].juizRev && !(ps[x].role === "xerife" && ps[x].usouBala) && medicos.some(m => A[m] === x);
    const avisaMedico = x => medicos.forEach(m => { if (A[m] === x && !msgs[m].includes("Seu alvo foi atacado esta noite!")) say(m, "Seu alvo foi atacado esta noite!"); });
    /* Guarda-Costas: morre no lugar do alvo e leva o atacante, se este não for imune */
    const guardas = todos("guarda").filter(g => acao(g) !== null), dG = [], dAtk = [];
    const guardaDe = x => guardas.find(g => A[g] === x);
    const intercepta = (g, alvo, c, atacantes) => {
      if (!dG.includes(g)) dG.push(g);
      causa.set(g, c);
      atacantes.forEach(a => feito(g, a));
      const caiu = atacantes.filter(a => a >= 0 && !imune(a) && a !== vetOn);
      caiu.forEach(a => { feito(a, g); if (!dAtk.includes(a)) dAtk.push(a); causa.set(a, "guarda"); guardaMatou.set(a, g); say(a, "O alvo estava protegido por um Guarda-Costas: você foi morto."); });
      say(g, "Seu alvo foi atacado! Você morreu no lugar dele" + (caiu.length ? " e levou o atacante junto." : "."));
      say(alvo, "Você foi atacado esta noite, mas um Guarda-Costas deu a vida para te proteger.");
    };
    let dMafia = -1;
    if (att >= 0) {
      avisaMedico(att);
      const gm = guardaDe(att);
      /* o Encapuzado no comando do ataque também não mata o Guarda-Costas */
      const encAtaca = ex >= 0 && ps[ex].role === "encapuzado";
      const gx = !encAtaca ? undefined : ps[att].role === "guarda" && !blq(att) ? att : gm;
      if (gx !== undefined) {
        dAtk.push(ex); causa.set(ex, "guarda"); guardaMatou.set(ex, gx); feito(ex, gx);
        say(ex, "Um Guarda-Costas estava no seu caminho: você morreu.");
        say(gx, "Você encontrou um Encapuzado e o matou.");
      } else if (encAtaca && ps[att].role === "guarda") say(ex, "Seu alvo era um Guarda-Costas: você não conseguiu matá-lo.");
      else if (gm !== undefined) intercepta(gm, att, "mafia", [ex]);
      else {
        if (curado(att) && !imune(att)) say(att, "Você foi atacado esta noite, mas foi curado!");
        if (!imune(att) && att !== vetOn && !curado(att)) dMafia = att;
      }
    }
    ps.forEach((_, i) => {
      if (!R3[i] || blq(i)) return;
      const lider = chefeAtual(ps);
      say(i, "Revista geral nas casas de " + R3[i].map(t => ps[t].name).join(", ") + ": " + (R3[i].includes(lider) ? "um deles é o Chefão da Máfia." : "nenhum deles é o Chefão da Máfia."));
    });
    todos("xerife").concat(todos("xerifec")).forEach(x => {
      const alvos = [...new Set(ps.map((p, i) => p.alive && ehMafia(p.role) && A[i] !== null && A[i] >= 0 ? A[i] : -1).filter(t => t >= 0))].map(t => ps[t].name);
      say(x, alvos.length ? "A Máfia escolheu esta noite: " + alvos.join(", ") + "." : "A Máfia não escolheu nenhum alvo esta noite.");
    });
    if (esp >= 0 && acao(esp) !== null) { const t = A[esp]; say(esp, "Relatório sobre " + ps[t].name + ": " + relatorio(ps[t].role, forjado(t), ps[t].disfarce)); }
    if (inv >= 0 && K[inv] === "investigador" && acao(inv) !== null) { const t = A[inv]; say(inv, ps[t].name + " é " + nome(ps[t].role) + "."); }
    /* faro do Lobisomem: acerta metade das vezes; no erro, mostra outro papel qualquer */
    if (lb >= 0 && K[lb] === "faro" && acao(lb) !== null) {
      const t = A[lb], certo = mostrado(ps[t]), sorte = s.sorte || Math.random;
      const outros = IDS.filter(x => x !== certo && x !== "lobisomem");
      say(lb, "Seu faro indica que " + ps[t].name + " é " + nome(sorte() < 0.5 ? certo : outros[Math.floor(sorte() * outros.length)]) + ".");
    }
    todos("medium").forEach(m => { const t = acao(m); if (t !== null) { say(m, ps[t].name + " era " + nome(ps[t].role) + "."); aprendeu.push([m, t]); } });
    todos("arauto").forEach(a => { const t = acao(a); if (t !== null) say(a, "Apuração: " + ps[t].name + ((mostrado(ps[t]) === palp(a)) !== forjado(t) ? " corresponde" : " não corresponde") + " ao papel " + nome(palp(a)) + "."); });
    const jz = um("juiz"); let imunidade = -1;
    if (jz >= 0 && acao(jz) !== null) { imunidade = A[jz]; say(jz, "Você concedeu imunidade a " + ps[imunidade].name + " para o julgamento de amanhã."); }
    todos("coronador").forEach(c => { const t = acao(c); if (t !== null) say(c, ps[t].name + ((ps[c].autoresSec || []).includes(t) || forjado(t) ? " é o autor da morte de um dos corpos que você dissecou." : " não é o autor de nenhuma das mortes que você dissecou.")); });
    const astros = {}, rand = s.rand || Math.random, inicio = s.papeisInicio && s.papeisInicio.length > 1 ? s.papeisInicio : ps.map(p => p.role);
    todos("vidente").forEach(v => {
      if (blq(v)) return;
      const a = Math.floor(rand() * inicio.length); let b = Math.floor(rand() * (inicio.length - 1)); if (b >= a) b++;
      astros[v] = [inicio[a], inicio[b]];
      say(v, "Os astros revelam dois papéis que estão na partida: " + (inicio[a] === inicio[b] ? nome(inicio[a]) + " x2" : nome(inicio[a]) + " e " + nome(inicio[b])) + ".");
    });

    let dSerial = -1; const dAcomp = [];
    const skT = sk >= 0 ? acao(sk) : null;
    if (skT !== null) {
      avisaMedico(skT);
      const gs = guardaDe(skT);
      if (gs !== undefined) intercepta(gs, skT, "serial", [sk]);
      else if (!imune(skT) && skT !== vetOn && !curado(skT)) dSerial = skT;
    }
    const pi = um("pistoleiro"), piT = pi >= 0 ? acao(pi) : null; let dPist = -1, dPistSelf = -1;
    if (piT !== null) {
      if (ps[piT].role !== palp(pi)) { dPistSelf = pi; causa.set(pi, "pistoleiroerro"); say(pi, "Seu palpite estava errado: você se matou no lugar de " + ps[piT].name + "."); }
      else {
        avisaMedico(piT);
        const gp = guardaDe(piT);
        if (gp !== undefined) intercepta(gp, piT, "pistoleiro", [pi]);
        else if (!imune(piT) && piT !== vetOn && !curado(piT)) { dPist = piT; say(pi, "Você acertou o papel de " + ps[piT].name + ": " + ps[piT].name + " morreu."); }
        else say(pi, "Você acertou o papel de " + ps[piT].name + ", mas ele sobreviveu.");
      }
    }
    todos("acompanhante").forEach(a => { if (sk >= 0 && A[a] === sk && a !== preso) { dAcomp.push(a); say(a, "Seu alvo era um Serial-Killer. Você foi morto."); } });

    /* quem foi até a casa x (entre as habilidades listadas) */
    const visitas = (x, ks, soLivres) => ps.map((_, i) => i).filter(i => i !== x && (A[i] === x || (R3[i] && R3[i].includes(x))) && ks.includes(K[i]) && !blq(i));
    const BASE = ["guarda", "medico", "detetive", "acompanhante", "chantagista", "incriminador", "espiao", "investigador", "serial", "encapuzado", "xerifec", "juiz", "coronador", "pistoleiro", "amaldicoado", "arauto", "faro"];
    const comMafia = (v, x, fora) => { if (att === x && ex >= 0 && ex !== x && ex !== fora && !v.includes(ex)) v.push(ex); return v; };

    let dLobo = [];
    const lbT = lb >= 0 && luaCheia(noite, ps) ? acao(lb) : null;
    if (lbT !== null) {
      const v = comMafia(visitas(lbT, BASE).filter(i => i !== lb), lbT, lb);
      dLobo = lbT === lb ? v : [lbT, ...v];
      if (lbT !== lb) { avisaMedico(lbT); const gl = guardaDe(lbT); if (gl !== undefined) say(gl, "O Lobisomem atacou o seu alvo: você morreu protegendo-o."); }
    }
    let dFogo = [];
    const arT = ar >= 0 && !blq(ar) ? A[ar] : null;
    if (arT === -1) {
      const queima = [...s.gasolina].filter(q => ps[q] && ps[q].alive && q !== ar && q !== preso);
      queima.forEach(q => { const gf = guardaDe(q); if (gf !== undefined && !dG.includes(gf)) { dG.push(gf); causa.set(gf, "fogo"); feito(gf, ar); say(gf, "O fogo atingiu o seu alvo: você morreu protegendo-o."); } });
      dFogo = queima.filter(q => !imune(q) && q !== vetOn && !curado(q));
      s.gasolina.clear(); say(ar, "Você acendeu o fósforo: as casas molhadas pegaram fogo.");
    } else if (arT !== null) { s.gasolina.add(arT); say(ar, "Você jogou gasolina na casa de " + ps[arT].name + "."); say(arT, "Sua casa foi banhada em gasolina por um Incendiário."); }

    let dEmb = [];
    const cacador = enc >= 0 && !dAtk.includes(enc) ? todos("guarda").find(g => acao(g) === enc) : undefined;
    if (cacador !== undefined) {
      dEmb = [enc]; causa.set(enc, "guarda"); guardaMatou.set(enc, cacador); feito(enc, cacador);
      say(enc, "Um Guarda-Costas veio até você: você morreu.");
      say(cacador, "Seu alvo era um Encapuzado: você o matou.");
    }
    if (cacador === undefined && enc >= 0 && K[enc] === "encapuzado" && acao(enc) !== null) {
      const et = A[enc], emCasa = ps[et].role === "guarda" && !blq(et); /* foi à casa do próprio Guarda-Costas */
      /* na casa de um preso, o Guarda-Costas que tentou visitar também encontra o Encapuzado */
      const ge = emCasa ? et : guardaDe(et) !== undefined ? guardaDe(et) : et === preso ? tentou.find(i => K[i] === "guarda" && !blq(i)) : undefined;
      if (ge !== undefined) {
        dEmb = [enc]; causa.set(enc, "guarda"); guardaMatou.set(enc, ge); feito(enc, ge);
        say(enc, emCasa ? "Você foi à casa de um Guarda-Costas: você morreu." : "O seu alvo estava protegido por um Guarda-Costas: você morreu na emboscada.");
        say(ge, emCasa ? "Um Encapuzado foi até a sua casa. Você o matou." : "Um Encapuzado esperava na casa do seu alvo. Você o matou.");
      } else {
      const v = visitas(et, BASE.concat("incendiario", "lobisomem", "arauto"), true).filter(i => i !== enc);
      if (att === et && ex >= 0 && ex !== et && ex !== enc && !blq(ex) && !v.includes(ex)) v.push(ex);
      if (et === preso) {
        const kinds = BASE.concat("incendiario", "lobisomem", "arauto");
        tentou.forEach(i => { if (i !== enc && !blq(i) && kinds.includes(K[i]) && !v.includes(i)) v.push(i); });
        if (cmd >= 0 && K[cmd] === "chefe" && s.escolhas[cmd] === preso && tentou.includes(cmd) && ex !== enc && ex !== preso && !blq(ex) && !v.includes(ex)) v.push(ex);
      }
      const grande = v.find(x => ps[x].role === "serial" || (ps[x].role === "lobisomem" && luaCheia(noite, ps)));
      dEmb = v.filter(x => ps[x].role !== "guarda" && !imune(x) && x !== vetOn && !curado(x));
      dEmb.forEach(x => { causa.set(x, "emb"); feito(x, enc); });
      v.filter(x => ps[x].role === "serial" || (ps[x].role === "lobisomem" && luaCheia(noite, ps))).forEach(x => feito(enc, x));
      if (grande !== undefined) { dEmb.push(enc); causa.set(enc, ps[grande].role === "serial" ? "serial" : "lobo"); say(enc, "Alguém muito perigoso visitou o seu alvo: você morreu na emboscada."); }
      else say(enc, dEmb.length ? "Sua emboscada na casa de " + ps[et].name + " matou: " + dEmb.map(x => ps[x].name).join(", ") + "." : "Ninguém visitou " + ps[et].name + " durante a noite.");
      }
    }
    let dExec = -1; const semExec = [];
    if (jlr >= 0) {
      if (s.falhaPrisao) say(jlr, "Você não conseguiu prender " + s.falhaPrisao + ".");
      if (preso >= 0) {
        say(jlr, "Você prendeu " + ps[preso].name + " esta noite.");
        if (!blq(jlr) && !ps[jlr].noExec && s.executar.has(jlr)) {
          if (ps[preso].role === "chefe" || ps[preso].elixir === noite) {
            say(jlr, "Você tentou executar " + ps[preso].name + ", mas ele sobreviveu.");
            say(preso, "O Carcereiro tentou executá-lo, mas você sobreviveu.");
          } else {
          dExec = preso; causa.set(preso, "exec"); const lc = faccao(ps[preso].role) === "Cidade"; if (lc) semExec.push(jlr);
          say(jlr, "Você executou " + ps[preso].name + "." + (lc ? " Ele era leal à Cidade: você não poderá executar ninguém novamente." : ""));
          }
        }
      }
    }
    let dVet = []; const usouAlerta = [];
    if (vetOn >= 0) {
      usouAlerta.push(vetOn);
      const v = comMafia(visitas(vetOn, BASE.concat("incendiario", "lobisomem")), vetOn, vetOn);
      dVet = v.filter(x => !imune(x));
      const sobra = v.length - dVet.length, resta = " Restam " + (ps[vetOn].alerts - 1) + " alertas.";
      say(vetOn, !v.length ? "Você ficou em alerta, mas ninguém entrou na sua casa." + resta
        : !sobra ? "Você ficou em alerta e atirou em quem entrou na sua casa." + resta
        : dVet.length ? "Você ficou em alerta e atirou em quem entrou na sua casa, mas " + (sobra > 1 ? sobra + " pessoas sobreviveram ao tiro." : "uma pessoa sobreviveu ao tiro.") + resta
        : "Você ficou em alerta: alguém entrou na sua casa e você atirou, mas " + (sobra > 1 ? "as " + sobra + " pessoas sobreviveram ao tiro." : "a pessoa sobreviveu ao tiro.") + resta);
    }
    todos("vigia").forEach(vg => {
      const t = acao(vg);
      if (t === null) return;
      const v = comMafia(visitas(t, BASE.concat("incendiario", "lobisomem", "medium"), true).filter(i => i !== vg), t, t);
      const k0 = K[t], tt = k0 && k0 !== "chefe" && k0 !== "vigia" ? A[t] : null, saiu = !blq(t) && ((t === ex && att >= 0 && att !== t) || (tt !== null && tt >= 0 && tt !== t) || (k0 === "xerifec" && R3[t] !== null));
      say(vg, ps[t].name + (saiu ? " saiu de casa esta noite." : " ficou em casa esta noite.") + (v.length ? " Visitantes: " + v.map(i => ps[i].name).join(", ") + "." : " Ninguém visitou a casa."));
    });

    const culpa = [], dCulpa = [], rolar = s.rolar || Math.random;
    todos("xerife").concat(todos("xerifec")).forEach(x => {
      if (!ps[x].culpa) return;
      culpa.push(x);
      if (rolar() < CHANCE_CULPA) { dCulpa.push(x); causa.set(x, "culpa"); say(x, ps[x].role === "xerife" ? "A culpa foi grande demais: você tirou a própria vida." : "O erro do seu tiro lhe custou a vida."); }
    });
    const marca = (x, c) => { if (x >= 0 && !causa.has(x)) causa.set(x, c); };
    marca(dMafia, "mafia"); marca(dSerial, "serial"); dAcomp.forEach(x => marca(x, "serial")); dLobo.forEach(x => marca(x, "lobo")); dFogo.forEach(x => marca(x, "fogo")); dVet.forEach(x => marca(x, "vet"));
    marca(dPist, "pistoleiro");
    const dDuelo = [];
    if (duelo) { duelo.msgs.forEach(([i, t]) => say(i, t)); duelo.mortes.forEach(m => { dDuelo.push(m.vitima); marca(m.vitima, "duelo"); feito(m.vitima, m.autor); }); }
    const dFuga = s.fuga != null && jlr >= 0 && lb >= 0 ? [jlr] : [];
    dAcompLobo.concat(dFuga).forEach(x => marca(x, "lobo"));
    /* Elixir da Vida: imortal nesta noite; o Médico e quem atacou são avisados */
    const imortal = i => i >= 0 && ps[i].elixir === noite;
    ps.forEach((p, x) => {
      if (!p.alive || !imortal(x)) return;
      const de = [];
      [[dMafia, ex], [dSerial, sk], [dPist, pi]].forEach(([v, au]) => { if (v === x) de.push(au); });
      [[dAcomp, sk], [dAcompLobo, lb], [dFuga, lb], [dLobo, lb], [dFogo, ar], [dVet, vetOn], [dEmb, enc]].forEach(([vs, au]) => { if (vs.includes(x)) de.push(au); });
      if (preso === x && jlr >= 0 && s.executar.has(jlr) && !blq(jlr) && !ps[jlr].noExec) de.push(jlr);
      if (duelo) duelo.mortes.forEach(m => { if (m.vitima === x) de.push(m.autor); });
      if (!de.length) return;
      say(x, "Você foi atacado esta noite, mas o Elixir da Vida o manteve vivo!");
      [...new Set(de)].filter(a => a >= 0 && a !== x).forEach(a => say(a, "O seu alvo sobreviveu ao ataque: " + ps[x].name + " está imortal esta noite."));
    });
    if (imortal(dPist)) dPist = -1;

    const base = [...new Set([dMafia, dSerial, dPist, dPistSelf, ...dAcomp, ...dAcompLobo, ...dFuga, ...dLobo, ...dFogo, ...dVet, ...dDuelo, ...dEmb, ...dG, ...dAtk, ...dCulpa, dExec].filter(i => i >= 0 && !imortal(i)))];
    /* Amaldiçoado: troca de papel com um alvo leal à Cidade; Neutro ou Máfia morre junto */
    const am = um("amaldicoado"), amT = am >= 0 && K[am] === "amaldicoado" ? acao(am) : null, trocas = [], recebeu = [], dMald = [];
    if (amT !== null && !base.includes(am) && !base.includes(amT)) {
      if (faccao(ps[amT].role) !== "Cidade") {
        dMald.push(amT, am); causa.set(amT, "maldicao"); causa.set(am, "maldicao");
        say(am, "A maldição voltou contra você: " + ps[amT].name + " não era leal à Cidade e vocês dois morreram.");
        say(amT, "Você foi amaldiçoado e morreu.");
      } else {
        trocas.push([am, amT]); recebeu.push(amT);
        say(am, "Você passou a maldição a " + ps[amT].name + " e assumiu o papel dele: " + nome(ps[amT].role) + ".");
        say(amT, "Você foi amaldiçoado! Seu papel agora é Amaldiçoado.");
        if ((ps[amT].maldicoes || 0) >= 1) { dMald.push(amT); causa.set(amT, "maldicao"); say(amT, "Era a segunda vez que você recebia a maldição: ela te matou."); }
      }
    }
    const mortos = [...new Set([...base, ...dMald])];
    mortos.forEach(i => aviso.unshift("☠️ " + ps[i].name + " morreu durante a noite."));
    if (ps.uivadas && ps.uivadas.includes(noite)) aviso.unshift("🐺 " + UIVO);
    /* autores das mortes (para o Coronador e o Detetive): todos os atacantes */
    [[dMafia, ex], [dSerial, sk], [dPist, pi], [dPistSelf, pi], [dExec, jlr]].forEach(([v, au]) => feito(v, au));
    [[dAcomp, sk], [dAcompLobo, lb], [dFuga, lb], [dLobo, lb], [dFogo, ar], [dVet, vetOn]].forEach(([vs, au]) => vs.forEach(v => feito(v, au)));
    const quem = { mafia: ex, serial: sk, lobo: lb, fogo: ar, vet: vetOn, exec: jlr, pistoleiro: pi, pistoleiroerro: pi, maldicao: am };
    mortos.forEach(i => {
      const c = causa.get(i); let au = -1;
      if (c === "guarda") au = guardaMatou.has(i) ? guardaMatou.get(i) : -1;
      else if (c === "emb") au = enc;
      else if (c === "culpa") au = i;
      else if (c === "maldicao") au = am;
      else au = quem[c] !== undefined ? quem[c] : -1;
      const todosAu = [...new Set((au >= 0 ? [au] : []).concat([...(feitos.get(i) || [])]))];
      if (todosAu.length) autores.set(i, { papel: ps[todosAu[0]].role, papeis: todosAu.map(x => ps[x].role), idx: todosAu });
    });
    if (det >= 0 && acao(det) !== null) { const t = A[det]; say(det, ps[t].name + ": " + suspeita(ps, t, autores, forjado(t), noite) + "."); }
    const matou = dPist >= 0 ? [[pi, dPist]] : [];
    return { farejados: lb >= 0 && K[lb] === "faro" && acao(lb) !== null ? [[lb, A[lb]]] : [], espiados: esp >= 0 && acao(esp) !== null ? [[esp, A[esp]]] : [], mortos, causa, msgs, aviso, calados, aprendeu, usouAlerta, semExec, culpa, autores, matou, trocas, recebeu, astros, imunidade, juizImune: imunidade >= 0 ? jz : -1 };
  }

  /* ---------- Vitória ---------- */
  const NOITES_EM_PAZ = 4;
  /* ainda há como a Cidade eliminar alguém da Máfia? */
  function cidadeTemMeios(vivos) {
    const m = vivos.filter(p => ehMafia(p.role)).length, b = vivos.length - m;
    const julgamento = 3 * b > vivos.length; /* dá para levar um mafioso a julgamento */
    return vivos.some(p =>
      (p.role === "veterano" && p.alerts > 0 && vivos.some(q => ehMafia(q.role) && q.role !== "chefe")) ||
      (p.role === "carcereiro" && !p.noExec && vivos.some(q => ehMafia(q.role) && q.role !== "chefe")) ||
      (p.role === "xerife" && p.balas > 0 && m > 0) ||
      (p.role === "juiz" && !p.usedJudge && julgamento) ||
      (p.role === "prefeito" && julgamento && b + 2 > m));
  }
  function vencedor(ps, noitesEmPaz) {
    const a = ps.filter(p => p.alive), m = a.filter(p => ehMafia(p.role)).length;
    if (!a.length) return "Cidade";
    if (a.some(p => p.role === "xerifec" && (p.mortes || 0) >= metaDuelos(ps.length))) return nome("xerifec");
    if (a.some(p => p.role === "pistoleiro" && (p.mortes || 0) >= metaDuelos(ps.length))) return nome("pistoleiro");
    const tem = id => a.some(p => p.role === id);
    if (a.length === 2 && tem("chefe")) {
      if (tem("serial")) return "Serial-Killer";
      if (tem("incendiario")) return nome("incendiario");
    }
    const k = a.find(p => ["serial", "lobisomem", "incendiario", "pistoleiro"].includes(p.role));
    if (k && a.length === 1) return nome(k.role);
    if (!k && m === 0) return "Cidade";
    if (noitesEmPaz >= NOITES_EM_PAZ) return "Cidade";
    if (!k && m >= a.length - m && !cidadeTemMeios(a) && !a.some(p => p.role === "xerifec")) return "Máfia";
    return null;
  }
  /* tiro de dia. O Corrupto precisa acertar o papel (um tiro por dia). Não altera nada */
  const podeAtirar = p => !!p && p.alive && (p.role === "xerife" ? p.balas > 0 : p.role === "xerifec" && !p.tirouHoje);
  function tiro(ps, i, t, palpite) {
    const p = ps[i], q = ps[t];
    if (!podeAtirar(p) || !q || i === t || !q.alive) return null;
    if (p.role === "xerifec") { if (!IDS.includes(palpite)) return null; if (q.role !== palpite) return { errou: true }; }
    return { texto: "O Xerife " + p.name + " assassinou " + q.name + ", seu papel era " + nome(q.role) + ".", culpa: p.role === "xerife" && faccao(q.role) === "Cidade" };
  }
  /* aplica o que o tiro muda em quem atirou */
  function marcarTiro(p, papel, x) {
    if (papel === "xerife") { p.balas--; p.usouBala = true; if (x.culpa) p.culpa = true; }
    else { p.tirouHoje = true; if (x.errou) p.culpa = true; else p.mortes = (p.mortes || 0) + 1; }
  }
  /* Coronador: disseca um corpo. Devolve {texto, idx} ou null */
  function dissecar(ps, i, t) {
    const p = ps[i], q = ps[t];
    if (!p || !q || p.role !== "coronador" || !p.alive || q.alive || (p.diss || []).includes(t)) return null;
    const au = q.autor;
    return { texto: "Corpo de " + q.name + ": " + (!au ? "a causa da morte é desconhecida." : au.papel === "enforcamento" ? "morto por enforcamento." : "morto por " + (au.papeis || [au.papel]).map(x => nome(x === "xerifec" ? "xerife" : x)).join(" e ") + "."), idx: au ? au.idx.slice() : [] };
  }
  /* Vidente: "ler a mão" de alguém. Devolve o texto ou null */
  function lerMao(ps, i, t) {
    const p = ps[i], q = ps[t];
    if (!p || !q || p.role !== "vidente" || !p.alive || !q.alive || i === t || !p.astros || p.leu) return null;
    return q.name + (p.astros.includes(mostrado(q)) ? " está entre os papéis que os astros mostraram." : " não está entre os papéis que os astros mostraram.");
  }
  const CAMPOS = ["role", "desafio", "duelados", "semDuelo", "tirouHoje", "alerts", "usouBala", "balas", "culpa", "mChefe", "mInst", "usedJudge", "usedLock", "usedRec", "noExec", "elixir", "mortes", "usouTiroteio", "astros", "leu", "dissHoje", "espiados", "eliminados", "elimHoje", "disfarce", "usouUivo", "farejados"];
  function trocar(a, b) { CAMPOS.forEach(c => { const x = a[c]; a[c] = b[c]; b[c] = x; }); [a, b].forEach(p => { p.diss = []; p.autoresSec = []; }); }
  /* aplica nos jogadores reais os efeitos novos de uma noite */
  function aplicarNoite(ps, res) {
    (res.espiados || []).forEach(([i, t]) => { ps[i].espiados = (ps[i].espiados || []).concat(t); });
    (res.farejados || []).forEach(([i, t]) => { ps[i].farejados = (ps[i].farejados || []).concat(t); });
    res.autores.forEach((a, i) => { ps[i].autor = a; });
    res.matou.forEach(([p]) => { ps[p].mortes = (ps[p].mortes || 0) + 1; });
    res.recebeu.forEach(i => { ps[i].maldicoes = (ps[i].maldicoes || 0) + 1; });
    Object.keys(res.astros).forEach(i => { ps[i].astros = [...new Set((ps[i].astros || []).concat(res.astros[i]))]; ps[i].leu = false; });
    res.trocas.forEach(([a, b]) => trocar(ps[a], ps[b]));
  }
  const avisoPaz = n => n === 1 ? ["🌅 Ninguém morreu esta noite 1/" + NOITES_EM_PAZ, "Se ninguém morrer por " + NOITES_EM_PAZ + " noites seguidas, vitória da Cidade!"]
  : n > 1 ? ["🌅 Ninguém morreu esta noite."].concat(n < NOITES_EM_PAZ ? "🕊️ Já são " + n + " noites seguidas sem mortes. Com " + NOITES_EM_PAZ + ", a Cidade vence." : []) : [];

  const api = { FACCOES, PAPEIS, IDS, VAGAS, COMPOSICOES, nome, faccao, categoria, limite, ehMafia, elegiveis, composicoes, problema, opcoes, sortear,
    disfarces, disfarcar, eliminar, montarDeus, habilidade, comando, metaDuelos, BALAS_XERIFE, desafiaveis, desafiar, iniciarDuelo, opcoesAtaque, atacar, dueloBot, resolverDuelo, podeAtirar, marcarTiro, avisosPrisao, podeAlvo, chefeAtual, luaCheia, podeUivar, uivar, UIVO, resolverNoite, vencedor, cidadeTemMeios, avisoPaz, tiro, dissecar, lerMao, aplicarNoite, trocar, SAEM, APOIO, CAUSA, NOITES_EM_PAZ };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.REGRAS = api;
})(this);
