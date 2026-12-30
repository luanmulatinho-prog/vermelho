"use strict";
/* Vermelho como a Lua — servidor de salas online (sem dependências).
   Serve o index.html e mantém as salas via WebSocket. */
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const R = require("./regras.js");
const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  const casa = /^\/casas\/(\d{1,2})\.webp$/.exec(req.url.split("?")[0]);
  if (casa) return void fs.readFile(path.join(__dirname, "casas", casa[1] + ".webp"), (e, d) => { res.writeHead(e ? 404 : 200, { "Content-Type": "image/webp", "Cache-Control": e ? "no-store" : "public, max-age=86400" }); res.end(e ? "" : d); });
  if (req.url === "/healthz") { res.end("ok"); return; }
  const js = req.url.split("?")[0] === "/regras.js";
  fs.readFile(path.join(__dirname, js ? "regras.js" : "index.html"), (e, d) => {
    if (e) { res.writeHead(500); res.end("arquivo do jogo não encontrado"); return; }
    res.writeHead(200, { "Content-Type": (js ? "text/javascript" : "text/html") + "; charset=utf-8", "Cache-Control": "no-cache" });
    res.end(d);
  });
});

/* ---------- WebSocket mínimo (RFC 6455, só texto) ---------- */
const clients = new Set();
function frame(op, data) {
  const n = data.length; let h;
  if (n < 126) h = Buffer.from([128 | op, n]);
  else if (n < 65536) { h = Buffer.alloc(4); h[0] = 128 | op; h[1] = 126; h.writeUInt16BE(n, 2); }
  else { h = Buffer.alloc(10); h[0] = 128 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([h, data]);
}
const send = (c, o) => { if (!c.socket.destroyed) c.socket.write(frame(1, Buffer.from(JSON.stringify(o)))); };

server.on("upgrade", (req, socket) => {
  const key = req.headers["sec-websocket-key"];
  if (!key) { socket.destroy(); return; }
  const acc = crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + acc + "\r\n\r\n");
  const c = { socket, buf: Buffer.alloc(0), id: crypto.randomBytes(4).toString("hex"), room: null, name: "" };
  clients.add(c);
  socket.on("data", d => { c.ok = true; c.buf = Buffer.concat([c.buf, d]); parse(c); });
  socket.on("close", () => drop(c, socket));
  socket.on("error", () => drop(c, socket));
});
function parse(c) {
  for (;;) {
    const b = c.buf; if (b.length < 2) return;
    const op = b[0] & 15; let len = b[1] & 127, off = 2;
    if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
    if (!(b[1] & 128) || len > 65536) { c.socket.destroy(); return; }
    if (b.length < off + 4 + len) return;
    const mask = b.subarray(off, off + 4), p = Buffer.from(b.subarray(off + 4, off + 4 + len));
    for (let i = 0; i < len; i++) p[i] ^= mask[i & 3];
    c.buf = b.subarray(off + 4 + len);
    if (op === 8) { c.socket.end(); return; }
    if (op === 9) c.socket.write(frame(10, p));
    else if (op === 1) { try { onMsg(c.jogador || c, JSON.parse(p.toString()), c); } catch (e) { /* mensagem inválida */ } }
  }
}
/* quem não responde ao sinal anterior é dado como caído */
setInterval(() => clients.forEach(c => {
  if (c.socket.destroyed) return;
  c.faltas = c.ok === false ? (c.faltas || 0) + 1 : 0;
  if (c.faltas >= 3) return void c.socket.destroy();
  c.ok = false; c.socket.write(frame(9, Buffer.alloc(0)));
}), +process.env.PING_MS || 15000);

const shuf = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- Partida ---------- */
const NIGHT = +process.env.NIGHT_MS || 60000, SECRET = +process.env.SECRET_MS || 15000, PER_ALIVE = +process.env.DAY_PER_PLAYER_MS || 30000;
const INTRO = +process.env.INTRO_MS || 5000, DEFENSE = +process.env.DEFENSE_MS || 30000, VOTING = +process.env.VOTING_MS || 30000, SETUP = +process.env.SETUP_MS || 120000;
const LOTS = 16, CHARS = 20, SHOT = +process.env.SHOT_MS || 10000;
const TRIAL = ["defense", "voting"], DAYTIME = ["day", "defense", "voting"];
const WISH = +process.env.WISH_MS || 45000;
const isMafia = R.ehMafia;
const live = g => g.ps.filter(p => p.alive), idx = (g, p) => g.ps.indexOf(p);
const rl = (g, id) => g.ps.find(p => p.alive && p.role === id);
const jailed = (g, p) => g.phase === "night" && g.jailNow === idx(g, p);
const keyOf = (g, p) => R.habilidade(g.ps, g.night, idx(g, p), g.jailNow);
function targets(g, p) {
  if (g.phase !== "night") return [];
  const k = keyOf(g, p), i = idx(g, p); if (!k || jailed(g, p)) return [];
  return g.ps.map((_, t) => R.podeAlvo(k, g.ps, t, i) && (!g.lock || !R.SAEM.includes(k) || (k === "lobisomem" && t === i)) ? t : -1).filter(t => t >= 0);
}
const lockWindow = g => g.phase === "night" && g.until - Date.now() >= NIGHT / 2;
function vistaDuelo(g, i) {
  const u = g.duelo; if (!u || u.fim || (i !== u.p && i !== u.d)) return null;
  const sou = i === u.p ? "p" : "d";
  return { sou, atacou: u.atq[i] !== undefined, escolha: u.atq[i] ?? null, ate: u.ate, opcoes: R.opcoesAtaque(g.ps, u, i) };
}
function view(g, p) {
  const i = idx(g, p), night = g.phase === "night", day = g.phase === "day", dy = DAYTIME.includes(g.phase), a = g.acts[i] || {}, mine = p.role;
  const inJail = jailed(g, p), jailer = mine === "carcereiro" && p.alive, up = p.alive && !g.win;
  /* a Máfia vê os alvos escolhidos pelos parceiros */
  const mates = night && p.alive && isMafia(mine) ? g.ps.filter(q => q !== p && q.alive && isMafia(q.role)).map(q => {
    const s = g.acts[idx(g, q)]; return s && s.k === keyOf(g, q) && s.t >= 0 && g.ps[s.t] ? { p: idx(g, q), t: s.t } : null; }).filter(Boolean) : [];
  return { type: "g", phase: g.phase, left: Math.max(0, g.until - Date.now()), night: g.night, win: g.win, me: i, role: mine,
    kind: night && !inJail ? keyOf(g, p) : null, tg: targets(g, p), pick: night && a.t >= 0 ? a.t : null, picks: night && !inJail && a.ts ? a.ts : [], vote: g.votes[i] || null,
    noms: g.noms, def: g.def, tried: [...g.tried], trials: g.trials, vres: g.vres, cond: g.cond, dn: [...g.dn], ready: [...g.ready],
    ps: g.ps.map(q => ({ mk: q.marca || p.vistos.get(q) || null, n: q.name, a: q.alive, m: !!q.revealed, jz: !!q.juizRev, s: q.slot, c: q.ch, k: q.house || 0,
      r: (g.win || q === p) ? q.role : q.marca || p.vistos.get(q) || (q.revealed ? "prefeito" : q.juizRev ? "juiz" : p.known.has(q) || (isMafia(mine) && isMafia(q.role)) ? q.role : null) })),
    pub: g.pub, priv: p.priv.slice(-20), mates,
    whisper: up && SPEAK(g) && !g.silent.has(p) ? Math.max(0, 3 - (p.susDia === g.night ? p.sus : 0)) : 0,
    letter: up && g.phase === "night" && !inJail,
    died: g.phase === "secret" && p.died, now: g.phase === "secret" ? p.now : [],
    lock: night && g.lock, jailed: inJail, silent: dy && g.silent.has(p),
    jailChat: night && p.alive && g.jailNow != null && (inJail || jailer),
    canJudge: up && TRIAL.includes(g.phase) && mine === "juiz" && !p.usedJudge && g.def !== i,
    canReveal: up && dy && mine === "prefeito" && !p.revealed,
    canRecall: up && dy && mine === "prefeito" && p.revealed && !p.usedRec,
    canLock: up && mine === "prefeito" && p.revealed && !p.usedLock && !inJail && lockWindow(g),
    jail: jailer ? g.jail : null, jailNow: night && (jailer || (isMafia(mine) && g.ps[g.jailNow] && isMafia(g.ps[g.jailNow].role))) ? g.jailNow : null, noExec: !!p.noExec, elixir: p.elixir || 0, psico: p.psico === g.night, usedLock: p.usedLock, usedRec: p.usedRec, usedJudge: p.usedJudge, jailFail: jailer ? g.jailFail : null,
    canExec: up && night && jailer && g.jailNow != null && !p.noExec, exec: !!a.exec,
    canShoot: up && g.phase === "day" && R.podeAtirar(p), balas: mine === "xerife" ? p.balas : null,
    desafiaveis: g.phase === "day" ? R.desafiaveis(g.ps, idx(g, p), g.night + 1) : [], desafio: mine === "pistoleiro" ? p.desafio ?? null : null,
    duelo: g.phase === "night" ? vistaDuelo(g, idx(g, p)) : null,
    alerts: mine === "veterano" ? p.alerts : null, alert: !!a.alert,
    pr: night && (k0 => k0 === "arauto" || k0 === "pistoleiro")(keyOf(g, p)) ? a.r || null : null,
    canRead: up && g.phase === "day" && mine === "vidente" && !!p.astros && !p.leu, astros: mine === "vidente" ? p.astros || null : null,
    disfarce: mine === "chefe" ? p.disfarce || null : null, elimHoje: !!p.elimHoje,
    canDissect: up && g.phase === "day" && mine === "coronador" && !p.dissHoje, dissected: mine === "coronador" ? p.diss || [] : [],
    canGun: up && g.phase === "day" && (mine === "pistoleiro" || mine === "mafioso") && !p.usouTiroteio, kills: mine === "pistoleiro" ? p.mortes || 0 : null,
    uivadas: g.ps.uivadas || [], canHowl: up && g.phase === "day" && R.podeUivar(p),
    match: a.k === "incendiario" && a.t === -1, wet: mine === "incendiario" ? [...g.wet] : [] };
}
const SPEAK = g => DAYTIME.includes(g.phase) || g.phase === "verdict";
function godView(r) {
  const g = r.g, d = r.deus; if (!g || !d || d.room !== r) return;
  send(d, { type: "god", phase: g.phase, night: g.night, win: g.win, host: r.host === d,
    players: g.ps.map(p => ({ n: p.name, alive: p.alive, papel: R.PAPEIS[p.role][0], disfarce: p.role === "chefe" && p.disfarce ? R.PAPEIS[p.disfarce][0] : null })),
    rel: ["night", "dusk", "setup"].includes(g.phase) ? null : g.relatorio, chat: g.log.slice(-100), pub: g.pub });
}
const NOMEAR = +process.env.NOMEAR_MS || 15000;
/* guarda quem comandava; se a Máfia ficar sem comando, o morto tem 15s para nomear o novo Mafioso */
function sucessao(r) {
  const g = r.g; if (!g || g.win || g.nomeando || ["setup", "end"].includes(g.phase)) return;
  const op = R.herdeiros(g.ps);
  if (!op.length) { const c = R.chefeAtual(g.ps); if (c >= 0) { g.lider = c; g.mf = g.ps.findIndex(p => p.alive && p.role === "mafioso"); } return; }
  if (R.vencedor(g.ps, g.paz)) return;
  const quem = g.mf >= 0 && !g.ps[g.mf].alive ? g.ps[g.mf] : g.ps[g.lider];
  const n = g.nomeando = { quem, timer: setTimeout(() => nomear(r, null), quem && quem.room === r && !quem.off ? NOMEAR : 0) };
  if (quem && quem.room === r) send(quem, { type: "nomear", left: NOMEAR, opts: op.map(i => ({ i, n: g.ps[i].name })) });
}
function nomear(r, i) {
  const g = r.g, n = g && g.nomeando; if (!n) return;
  clearTimeout(n.timer); g.nomeando = null;
  if (g.win) return;
  const op = R.herdeiros(g.ps); if (!op.length) return;
  const k = op.includes(i) ? i : op[Math.floor(Math.random() * op.length)], novo = g.ps[k];
  novo.role = "mafioso"; delete g.acts[k]; g.mf = k; g.lider = k;
  g.ps.forEach(p => { if (p.alive && isMafia(p.role)) { const t = p === novo ? "Você é o novo Mafioso." : novo.name + " é o novo Mafioso."; p.priv.push("Noite " + g.night + ": " + t); if (p.room === r) sendInfo(p, "🗡️", "Máfia", t); } });
  pushG(r);
}
const pushG = r => { sucessao(r); r.g.ps.forEach(p => { if (p.room === r) send(p, view(r.g, p)); }); godView(r); };
const sendInfo = (c, ic, title, text) => send(c, { type: "info", ic, title, text });
const announce = (r, ic, title, sub, ms) => r.g.ps.forEach(p => { if (p.room === r) send(p, { type: "ann", ic, title, sub, ms }); });
function setTimer(r, ms) { const g = r.g; clearTimeout(g.timer); if (g.paused) { g.paused.left = ms; return; } g.until = Date.now() + ms; g.timer = setTimeout(() => advance(r), ms); }
/* anoitecer: animação de 5s antes da noite de 60s */
function startDusk(r) {
  const g = r.g; g.night++; g.phase = "dusk"; g.acts = {}; g.cartas = {}; g.votes = {}; g.noms = {}; g.def = null; g.lock = false; g.silent = new Set(); g.pub = [];
  const jr = rl(g, "carcereiro"), jp = g.jail != null ? g.ps[g.jail] : null; g.jailNow = null; g.jailFail = null; g.fuga = null;
  if (jr && jp && jp.alive && jp !== jr) { if (jp.role === "lobisomem" && R.luaCheia(g.night, g.ps)) g.fuga = g.jail; else g.jailNow = g.jail; }
  g.jail = null;
  g.duelo = R.iniciarDuelo(g.ps, g.night, g.jailNow);
  setTimer(r, INTRO); pushG(r);
}
function beginNight(r) {
  const g = r.g; g.phase = "night";
  R.avisosPrisao(g.ps, g.jailNow, g.fuga).forEach(([i, t]) => { const p = g.ps[i]; if (!p) return; p.priv.push("Noite " + g.night + ": " + t); if (p.room === r) sendInfo(p, "⛓️", "Prisão", t); });
  const u = g.duelo;
  if (u) {
    u.avisos.forEach(([i, t]) => { const p = g.ps[i]; p.priv.push("Noite " + g.night + ": " + t); if (p.room === r) sendInfo(p, "⚔️", "Duelo", t); });
    u.ate = Date.now() + NIGHT;
  }
  setTimer(r, NIGHT); pushG(r);
  /* fecha a janela do Lockdown na tela do Prefeito */
  const n = g.night, t = setTimeout(() => { if (r.g === g && g.phase === "night" && g.night === n) pushG(r); }, NIGHT / 2 + 50); if (t.unref) t.unref();
}
function beginDay(r) {
  const g = r.g; g.phase = "day"; g.votes = {}; g.noms = {}; g.def = null; g.trials = 0; g.tried = new Set(); g.dn = new Set();
  g.ps.forEach(p => { p.dissHoje = false; p.elimHoje = false; p.tirouHoje = false; });
  g.duelo = null;
  setTimer(r, PER_ALIVE * live(g).length); pushG(r);
}
function resumeDay(r) {
  const g = r.g; g.phase = "day"; g.def = null; g.noms = {}; g.votes = {}; g.dn = new Set();
  setTimer(r, g.dayLeft); pushG(r);
}
/* julgamento: mais de um terço dos vivos pede, até 3 por dia */
function checkTrial(r) {
  const g = r.g, cnt = {}, alive = live(g).length;
  for (const v in g.noms) if (g.ps[v].alive) cnt[g.noms[v]] = (cnt[g.noms[v]] || 0) + 1;
  if (g.trials < 3) for (const t in cnt) if (cnt[t] > alive / 3 && g.ps[t].alive && !g.tried.has(+t)) {
    g.dayLeft = Math.max(1000, g.until - Date.now()); g.trials++; g.tried.add(+t); g.def = +t; g.noms = {}; g.votes = {}; g.dn = new Set(); g.forced = null;
    g.phase = "defense"; setTimer(r, DEFENSE); pushG(r); return;
  }
  pushG(r);
}
const voters = g => live(g).filter(p => idx(g, p) !== g.def);
function beginVoting(r) { const g = r.g; g.phase = "voting"; g.votes = {}; setTimer(r, VOTING); pushG(r); }
function verdict(r) {
  const g = r.g, d = g.ps[g.def]; let gu = 0, ino = 0, abs = 0;
  for (const p of voters(g)) { const x = g.votes[idx(g, p)], w = p.revealed ? 3 : 1; if (x === "g") gu += w; else if (x === "i") ino += w; else abs += w; }
  const fj = g.forced != null ? g.ps[g.forced] : null, votada = gu + ino > 0 && gu > (gu + ino) / 2;
  const salvo = !fj && votada && g.imune && g.imune.t === g.def, cond = !!fj || (votada && !salvo);
  if (cond) { d.alive = false; d.cause = "enf"; d.autor = { papel: "enforcamento", idx: [] }; }
  const cont = " Culpado: " + gu + " · Inocente: " + ino + " · Abstenções: " + abs;
  if (salvo) { const jz = g.ps[g.imune.j]; jz.juizRev = true; g.imune = null; g.vres = "⚖️ " + d.name + " foi condenado pela Cidade, mas o Juiz " + jz.name + " lhe havia concedido imunidade: " + d.name + " foi inocentado. O Juiz agora é conhecido por todos." + cont; }
  else g.vres = fj ? "⚖️ O Juiz " + fj.name + " usou sua autoridade e condenou " + d.name + " sem votação. " + d.name + " foi enforcado."
    : (cond ? d.name + " foi condenado e enforcado." : d.name + " foi considerado inocente. O dia continua.") + cont;
  g.forced = null; g.cond = cond; g.pub.push(g.vres); g.phase = "verdict"; setTimer(r, INTRO); pushG(r);
}
function afterVerdict(r) {
  const g = r.g;
  if (!g.cond) return resumeDay(r);
  if (g.ps[g.def].role === "coringa") return void finish(r, "Coringa");
  if (!checkWin(r)) startDusk(r);
}
function checkDn(r) { const g = r.g; if (g.phase === "day" && live(g).every(p => p.off || g.dn.has(idx(g, p)))) startDusk(r); else pushG(r); }
function checkReady(r) { const g = r.g; if (g.phase === "setup" && live(g).every(p => p.off || g.ready.has(idx(g, p)))) startDusk(r); else pushG(r); }
function endSetup(r) {
  const g = r.g, free = shuf(Array.from({ length: LOTS }, (_, i) => i).filter(i => !g.ps.some(p => p.slot === i)));
  g.ps.forEach(p => { if (p.slot == null) p.slot = free.pop(); });
  startDusk(r);
}
function finish(r, w) { const g = r.g; g.win = w; g.phase = "end"; g.paused = null; clearTimeout(g.timer); pushG(r); sendQueda(r); return true; }
function checkWin(r) { const w = R.vencedor(r.g.ps, r.g.paz); return w ? finish(r, w) : false; }
function resolveNight(r) {
  const g = r.g, ps = g.ps, escolhas = {}, alerta = new Set(), executar = new Set();
  /* só valem escolhas de quem ainda tem a mesma habilidade */
  const palpites = {};
  Object.entries(g.acts).forEach(([i, a]) => {
    if (a.r && a.k === keyOf(g, ps[i])) palpites[i] = a.r;
    if (a.ts && a.k === keyOf(g, ps[i])) escolhas[i] = a.ts;
    else if (a.t !== undefined && a.k === keyOf(g, ps[i])) escolhas[i] = a.t;
    if (a.alert) alerta.add(+i);
    if (a.exec) executar.add(+i);
  });
  const acoes = Object.keys(g.acts).map(i => {
    const p = ps[i], a = g.acts[i], alvo = a.ts ? a.ts : a.t >= 0 ? [a.t] : [];
    const o = alvo.map(t => ps[t].name).join(", ") + (a.r ? " (palpite: " + R.PAPEIS[a.r][0] + ")" : "") + (a.t === -1 ? "acendeu o fósforo" : "") + (a.alert ? "ficou em alerta" : "") + (a.exec ? "executar o preso" : "");
    return o ? p.name + " (" + R.PAPEIS[p.role][0] + ") → " + o : null;
  }).filter(Boolean);
  if (g.jailNow != null) acoes.unshift("Preso: " + ps[g.jailNow].name);
  const papeis = ps.map(p => R.PAPEIS[p.role][0]);
  const duelo = R.resolverDuelo(ps, g.duelo);
  if (duelo) duelo.revela.forEach(([i, t, papel]) => ps[i].vistos.set(ps[t], papel));
  const res = R.resolverNoite({ duelo, ps, noite: g.night, escolhas, alerta, executar, lock: g.lock, preso: g.jailNow, fuga: g.fuga, falhaPrisao: g.jailFail, gasolina: g.wet, palpites, papeisInicio: g.inicio });
  /* cartas: chegam ao destinatário ou, se ele morrer nesta noite, ficam à vista de todos */
  const achadas = [], enviadas = [];
  Object.entries(g.cartas || {}).forEach(([i, c]) => {
    const de = ps[i], para = ps[c.to]; if (!de || !para) return;
    const sig = c.sig === "eu" ? de.name : c.sig === "anon" ? null : ps[c.sig].name;
    const assin = sig ? "assinada por " + sig : "anônima";
    enviadas.push("Carta de " + de.name + " para " + para.name + " (" + assin + "): “" + c.t + "”");
    if (res.mortos.includes(c.to)) achadas.push("💌 Carta encontrada com " + para.name + ", " + assin + ": “" + c.t + "”");
    else res.msgs[c.to].push("💌 Carta " + assin + ": “" + c.t + "”");
  });
  ps.forEach((p, i) => { p.now = res.msgs[i]; p.died = false; res.msgs[i].forEach(t => p.priv.push("Noite " + g.night + ": " + t)); });
  res.mortos.forEach(i => { ps[i].alive = false; ps[i].died = true; ps[i].cause = res.causa.get(i); });
  g.relatorio = acoes.concat(enviadas, res.msgs.flatMap((l, i) => l.map(t => ps[i].name + " (" + papeis[i] + ") recebeu: " + t)), res.mortos.map(i => "Morreu: " + ps[i].name));
  R.aplicarNoite(ps, res);
  g.imune = res.imunidade >= 0 ? { t: res.imunidade, j: res.juizImune } : null;
  ps.forEach(p => { p.leu = false; });
  res.usouAlerta.forEach(i => ps[i].alerts--);
  res.culpa.forEach(i => { ps[i].culpa = false; });
  res.semExec.forEach(i => { ps[i].noExec = true; });
  res.aprendeu.forEach(([i, t]) => ps[i].known.add(ps[t]));
  g.silent = new Set(res.calados.map(i => ps[i]));
  g.paz = res.mortos.length ? 0 : g.paz + 1;
  const paz = R.avisoPaz(g.paz);
  g.pub = paz.concat(res.aviso, achadas);
}
function advance(r) {
  const g = r.g; if (!g || g.win) return;
  switch (g.phase) {
    case "setup": return endSetup(r);
    case "dusk": return beginNight(r);
    case "night": resolveNight(r); g.phase = "secret"; setTimer(r, SECRET); return void pushG(r);
    case "secret": if (!checkWin(r)) { g.phase = "dawn"; setTimer(r, INTRO); pushG(r); } return;
    case "dawn": return beginDay(r);
    case "day": return startDusk(r);
    case "shot": if (!checkWin(r)) startDusk(r); return;
    case "defense": return beginVoting(r);
    case "voting": return verdict(r);
    case "verdict": return afterVerdict(r);
  }
}
function startGame(r) {
  const chars = shuf(Array.from({ length: CHARS }, (_, i) => i));
  const jogam = r.players.filter(p => p !== r.deus);
  r.g = { log: [], relatorio: [], ps: jogam, phase: "setup", night: 0, acts: {}, votes: {}, noms: {}, pub: [], win: null, until: 0, timer: null,
    def: null, tried: new Set(), trials: 0, dn: new Set(), ready: new Set(), vres: "", cond: false, forced: null, dayLeft: 0,
    lock: false, silent: new Set(), paz: 0, jail: null, jailNow: null, jailFail: null, wet: new Set(), imune: null, inicio: jogam.map(p => p.role) };
  r.g.ps.forEach((p, i) => Object.assign(p, { house: 0, sus: 0, susDia: null, slot: null, ch: chars[i], alive: true, priv: [], now: [], died: false, alerts: 3, notes: "", psico: 0, elixir: 0, revealed: false, usedLock: false, usedRec: false, usedJudge: false, noExec: false, cause: null, marca: null, vistos: new Map(), known: new Set(), usouBala: false, balas: p.role === "xerife" ? R.BALAS_XERIFE : 0, desafio: null, duelados: [], semDuelo: 0, tirouHoje: false, culpa: false, mChefe: false, mInst: false, usouUivo: false, farejados: [],
    disfarce: null, espiados: [], eliminados: [], elimHoje: false, maldicoes: 0, mortes: 0, usouTiroteio: false, juizRev: false, autor: null, dissHoje: false, diss: [], autoresSec: [], astros: null, leu: false }));
  setTimer(r, SETUP); if (ausentes(r.g).length) pause(r);
  pushG(r); sendQueda(r);
}

/* ---------- Salas ---------- */
const rooms = new Map(), LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const newCode = () => { let c; do { c = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join(""); } while (rooms.has(c)); return c; };
const newCfg = () => ({ modo: "classico", maf: 2, neu: 0, off: [], visivel: true, estrela: true, deus: null });
const minPlayers = r => r.cfg.modo === "custom" ? 4 : r.cfg.modo === "deus" ? 5 : 6;
const starOn = r => r.cfg.modo !== "caos" && (r.cfg.modo !== "custom" || r.cfg.estrela);
const deusDe = r => r.players.find(p => p.id === r.cfg.deus) || r.host;
const problema = r => r.cfg.modo === "deus" ? (r.players.length > 17 ? "Máximo de 16 jogadores além de Deus." : null) : R.problema(r.players.length, r.cfg);
/* no Clássico o sorteio é secreto; no Customizável o anfitrião decide se os outros veem */
function pub(r, c) {
  c.token = c.token || crypto.randomBytes(12).toString("hex");
  const o = { type: "room", token: c.token, you: c.id, code: r.code, host: r.host.id, started: r.started, modo: r.cfg.modo, min: minPlayers(r), players: r.players.map(p => ({ id: p.id, name: p.name, off: !!p.off })) };
  if (r.cfg.modo === "deus") o.deus = deusDe(r).id;
  const host = c === r.host, n = r.players.length;
  if (r.cfg.modo === "custom" && (host || r.cfg.visivel))
    o.custom = { counts: R.composicoes(Math.max(n, 4), r.cfg)[0], off: r.cfg.off, estrela: r.cfg.estrela, visivel: r.cfg.visivel };
  if (host) o.problem = n >= minPlayers(r) ? problema(r) : null;
  return o;
}
const bcast = r => r.players.forEach(p => send(p, pub(r, p)));
const err = (c, msg) => send(c, { type: "err", msg });
function stopWish(r) { if (r.wish) clearTimeout(r.wish.timer); r.wish = null; }
/* sorteia os papéis e começa a partida (com o pedido, se houve) */
function deal(r, wish) {
  stopWish(r);
  const deck = R.sortear(r.players.length, r.cfg, wish);
  r.players.forEach((p, i) => { p.role = deck[i]; });
  startGame(r);
}
/* oferece a estrela a um jogador aleatório que ainda não passou; evita quem fez o pedido na partida anterior */
function offerWish(r) {
  const w = r.wish, free = r.players.filter(p => !w.passed.has(p));
  if (!free.length) return deal(r);
  const others = free.filter(p => p.id !== r.lastWish), pool = others.length ? others : free;
  const p = pool[Math.floor(Math.random() * pool.length)];
  clearTimeout(w.timer); w.player = p; w.left = WISH; relogio(r);
  r.players.forEach(q => send(q, q === p ? { type: "wish", left: WISH, options: R.opcoes(r.players.length, r.cfg) } : { type: "waiting" }));
  sendQueda(r);
}
/* o tempo da escolha da estrela para enquanto quem escolhe está fora */
function relogio(r) {
  const w = r.wish || r.fluxo; if (!w || !w.player) return;
  clearTimeout(w.timer); if (w.ate) w.left = Math.max(0, w.ate - Date.now()); w.ate = 0;
  if (w.player.off || w.pronto) return;
  w.ate = Date.now() + w.left;
  w.timer = setTimeout(() => { if (r.wish === w) deal(r); else if (r.fluxo === w) godPapeis(r); }, w.left);
}
function godEstrela(r) { send(r.deus, { type: "godsetup", step: "estrela", players: r.players.filter(p => p !== r.deus).map(p => ({ id: p.id, name: p.name })) }); }
/* devolve a tela certa a quem volta antes da distribuição dos papéis */
function retoma(r, p) {
  const f = r.fluxo, w = r.wish; if (!f && !w) return;
  relogio(r);
  if (f && p === r.deus) return f.pronto ? godPapeis(r) : f.player ? send(p, { type: "godsetup", step: "espera" }) : godEstrela(r);
  const x = f || w;
  if (x.player === p && !x.pronto && !(f && f.wish)) send(p, { type: "wish", left: x.left, options: f ? f.options : R.opcoes(r.players.length, r.cfg) });
  else send(p, { type: "waiting" });
}
/* ---------- Modo Deus ---------- */
function godStart(r) {
  r.deus = deusDe(r); r.deus.alive = false;
  r.fluxo = { player: null, wish: null, timer: null };
  r.players.forEach(p => { if (p !== r.deus) send(p, { type: "waiting" }); });
  godEstrela(r); sendQueda(r);
}
function godPapeis(r, extra) {
  const f = r.fluxo; clearTimeout(f.timer);
  if (f.player && !f.wish) send(f.player, { type: "cancel" }), send(f.player, { type: "waiting" });
  f.pronto = true;
  send(r.deus, Object.assign({ type: "godsetup", step: "papeis", players: r.players.filter(p => p !== r.deus).map(p => ({ id: p.id, name: p.name, wish: p === f.player ? f.wish : null })) }, extra));
}
/* volta à sala quando não dá mais para começar */
function cancelStart(r, msg) { stopWish(r); if (r.fluxo) clearTimeout(r.fluxo.timer); r.fluxo = null; r.deus = null; r.started = false; bcast(r); r.players.forEach(p => { send(p, { type: "cancel" }); err(p, msg); }); }
function uniqueName(raw, r) {
  const base = String(raw || "").trim().slice(0, 16) || "Jogador"; let n = base, i = 2;
  while (r.players.some(p => p.name === n)) n = base + " " + i++;
  return n;
}
function leave(c) {
  const r = c.room; if (!r) return;
  const g = r.g;
  if (g && r.started && !g.win && g.ps.includes(c) && c.alive) { c.alive = false; g.pub.push("🚪 " + c.name + " saiu da partida."); }
  r.players = r.players.filter(p => p !== c); c.room = null;
  if (!r.players.length) { if (g) clearTimeout(g.timer); stopWish(r); rooms.delete(r.code); return; }
  if (r.host === c) r.host = r.players.find(p => !p.off) || r.players[0];
  if (c === r.deus) r.deus = null;
  bcast(r);
  const f = r.fluxo;
  if (f) {
    if (!r.deus || r.players.length < minPlayers(r)) return cancelStart(r, "Não há mais como começar: falta o Deus ou jogadores.");
    if (f.player === c) { f.player = f.wish = null; godPapeis(r); }
    else if (f.pronto) godPapeis(r); else if (!f.player) godEstrela(r);
    return sendQueda(r);
  }
  if (r.wish) {
    const n = r.players.length;
    if (n < minPlayers(r) || R.problema(n, r.cfg)) return cancelStart(r, "Alguém saiu e não há jogadores suficientes para começar.");
    if (r.wish.player === c) offerWish(r);
    return sendQueda(r);
  }
  if (g && r.started && !g.win) {
    if (g.phase === "setup") { if (g.paused) { if (ausentes(g).length) return sendQueda(r); resume(r); } sendQueda(r); return checkReady(r); }
    if (checkWin(r)) return;
    if (g.paused && !ausentes(g).length) resume(r);
    sendQueda(r); vigiaVazio(r);
    if (TRIAL.includes(g.phase) && !g.ps[g.def].alive) return resumeDay(r);
    pushG(r);
  } else sendQueda(r);
}
/* ---------- quedas e retorno ---------- */
const ausentes = g => g.win ? [] : g.ps.filter(p => p.off && p.alive);
function sendQueda(r) {
  const g = r.g;
  const fora = g ? ausentes(g) : r.players.filter(p => p.off);
  if (g && !fora.length) g.perguntar = false;
  const quem = fora.map(p => ({ id: p.id, name: p.name }));
  r.players.forEach(p => send(p, { type: "queda", pre: !g, nomes: quem.map(x => x.name), quem, paused: !!(g && g.paused), host: r.host === p, perguntar: !!(g && r.host === p && g.perguntar) }));
}
function vigiaVazio(r) {
  clearTimeout(r.vazio);
  if (r.players.every(p => p.off)) { r.vazio = setTimeout(() => { if (r.g) clearTimeout(r.g.timer); if (r.fluxo) clearTimeout(r.fluxo.timer); stopWish(r); rooms.delete(r.code); }, 600000); if (r.vazio.unref) r.vazio.unref(); }
}
function pause(r) { const g = r.g; if (g.paused) return; g.paused = { left: Math.max(0, g.until - Date.now()), at: Date.now() }; clearTimeout(g.timer); }
function resume(r) {
  const g = r.g; if (!g.paused) return;
  const { left, at } = g.paused; g.paused = null;
  if (g.duelo && g.duelo.ate) g.duelo.ate += Date.now() - at;
  setTimer(r, left); pushG(r);
}
/* sem os ausentes, a votação, o "cai a noite" ou o preparo podem já estar completos */
function recheck(r) {
  const g = r.g; if (g.win || g.paused) return;
  if (g.phase === "setup") checkReady(r);
  else if (g.phase === "day") checkDn(r);
  else if (g.phase === "voting" && voters(g).every(p => p.off || g.votes[idx(g, p)])) verdict(r);
}
function drop(conn, socket) {
  clients.delete(conn);
  const p = conn.jogador || conn, r = p.room;
  if (p.socket !== socket) return; /* conexão antiga de quem já voltou */
  if (!r) return;
  if (p.off) return;
  p.off = true;
  if (r.host === p) r.host = r.players.find(x => !x.off) || p;
  const g = r.g;
  if (g && !g.win) {
    if (g.ps.includes(p) && p.alive) {
      g.pub.push("📴 " + p.name + " caiu.");
      if (g.phase === "setup") pause(r); else g.perguntar = !g.paused;
    }
    if (r.players.every(x => x.off)) pause(r);
    pushG(r);
  } else { relogio(r); bcast(r); }
  sendQueda(r); vigiaVazio(r);
}
function volta(conn, m) {
  const r = rooms.get(String(m.code || "")), p = r && m.token && r.players.find(x => x.token === m.token);
  if (!p) return void send(conn, { type: "rejoin_fail" });
  if (p.socket !== conn.socket) { const velho = p.socket; p.socket = conn.socket; conn.jogador = p; velho.destroy(); }
  const estava = p.off; p.off = false; clearTimeout(r.vazio);
  if (r.host.off) r.host = p;
  bcast(r);
  const g = r.g; if (!g) { retoma(r, p); return sendQueda(r); }
  if (estava && g.ps.includes(p) && p.alive) g.pub.push("📶 " + p.name + " voltou.");
  if (g.paused && !ausentes(g).length) resume(r);
  if (r.deus === p) godView(r); else send(p, view(g, p));
  pushG(r); sendQueda(r);
}

function onMsg(c, m, conn) {
  if (m.type === "rejoin") { if (!(conn || c).room && !(conn || c).jogador) volta(conn || c, m); return; }
  const r = c.room, isHost = r && r.host === c;
  if (m.type === "queda") {
    if (!isHost || !r.g || r.g.win) return;
    r.g.perguntar = false;
    if (m.pausar && ausentes(r.g).length) pause(r); else { resume(r); recheck(r); }
    return sendQueda(r);
  }
  if (m.type === "kick") {
    const t = isHost && r.players.find(p => p.id === m.id && p !== c);
    if (t) { send(t, { type: "kicked" }); leave(t); }
    return;
  }
  if (m.type === "nomear" && r && r.g && r.g.nomeando && r.g.nomeando.quem === c) return nomear(r, m.i);
  if (r && r.g && r.g.paused && !["leave", "again"].includes(m.type)) return;
  /* Deus só observa */
  if (r && r.deus === c && !["leave", "again", "godstar", "goddeal"].includes(m.type)) return;
  switch (m.type) {
    case "create": {
      if (r) return;
      const nr = { code: newCode(), host: c, players: [c], cfg: newCfg(), started: false, wish: null, lastWish: null };
      rooms.set(nr.code, nr); c.room = nr; c.name = uniqueName(m.name, nr); bcast(nr); break;
    }
    case "join": {
      if (r) return;
      const t = rooms.get(String(m.code || "").toUpperCase());
      if (!t) return err(c, "Sala não encontrada. Confira o código.");
      const eu = m.token && t.players.find(p => p.token === m.token);
      if (eu) { send(eu, { type: "outro" }); return volta(conn, { code: t.code, token: m.token }); }
      if (t.started) return err(c, "A partida desta sala já começou.");
      if (t.players.length >= (t.cfg.modo === "deus" ? 17 : 16)) return err(c, "A sala está cheia (máximo de 16).");
      t.players.push(c); c.room = t; c.role = null; c.name = uniqueName(m.name, t); bcast(t); break;
    }
    case "cfg": {
      if (!isHost || r.started) return;
      const f = r.cfg, n = r.players.length;
      if (m.deus && r.players.some(p => p.id === m.deus)) f.deus = m.deus;
      else if (m.modo === "deus" || m.modo === "caos") f.modo = m.modo;
      else if (m.modo === "custom" && f.modo !== "custom") { f.modo = "custom"; f.maf = n >= 9 ? 3 : n >= 6 ? 2 : 1; f.neu = n >= 8 ? 1 : 0; }
      else if (m.modo === "classico") f.modo = "classico";
      else if (f.modo === "custom") {
        if (Number.isInteger(m.maf)) f.maf = Math.max(1, Math.min(6, m.maf));
        if (Number.isInteger(m.neu)) f.neu = Math.max(0, Math.min(4, m.neu));
        if (R.IDS.includes(m.role)) f.off = f.off.includes(m.role) ? f.off.filter(x => x !== m.role) : f.off.concat(m.role);
        if (typeof m.visivel === "boolean") f.visivel = m.visivel;
        if (typeof m.estrela === "boolean") f.estrela = m.estrela;
      }
      bcast(r); break;
    }
    case "start": {
      if (!isHost || r.started) return;
      if (r.players.length < minPlayers(r)) return err(c, "São necessários pelo menos " + minPlayers(r) + " jogadores.");
      if (r.players.some(p => p.off)) return err(c, "Há jogadores desconectados. Aguarde voltarem ou remova-os.");
      const why = problema(r); if (why) return err(c, why);
      r.started = true; bcast(r); r.deus = null;
      if (r.cfg.modo === "deus") return godStart(r);
      if (starOn(r)) { r.wish = { player: null, passed: new Set(), timer: null }; offerWish(r); } else deal(r);
      break;
    }
    case "godstar": {
      const f = r && r.fluxo; if (!f || c !== r.deus || f.player || f.pronto) return;
      const js = r.players.filter(p => p !== r.deus), p = m.who === "random" ? js[Math.floor(Math.random() * js.length)] : js.find(x => x.id === m.who);
      if (!p) return void godPapeis(r);
      f.player = p; f.left = WISH;
      const options = {}; R.IDS.forEach(id => { const fac = R.PAPEIS[id][1]; (options[fac] = options[fac] || []).push(id); });
      f.options = options; relogio(r); send(c, { type: "godsetup", step: "espera" }); send(p, { type: "wish", left: WISH, options });
      break;
    }
    case "goddeal": {
      const f = r && r.fluxo; if (!f || !f.pronto || c !== r.deus) return;
      const js = r.players.filter(p => p !== r.deus), roles = m.roles || {};
      const vals = js.map(p => p === f.player && f.wish ? f.wish : String(roles[p.id] || ""));
      const x = js.length >= 4 && js.length <= 16 ? R.montarDeus(vals) : { erro: "São necessários de 4 a 16 jogadores." };
      if (x.erro) return void godPapeis(r, { erro: x.erro, vals: js.map((p, i) => [p.id, vals[i]]) });
      js.forEach((p, i) => { p.role = x.deck[i]; }); r.fluxo = null; startGame(r); break;
    }
    case "wish": {
      const f = r && r.fluxo;
      if (f) {
        if (f.player !== c || f.pronto) return;
        if (!m.pass) { const o = f.options[m.fac]; if (!o || (m.papel && !o.includes(m.papel))) return; f.wish = m.papel || "fac:" + m.fac; }
        send(c, { type: "waiting" }); godPapeis(r); return;
      }
      if (!r || !r.wish || r.wish.player !== c) return;
      if (m.pass) { r.wish.passed.add(c); offerWish(r); return; }
      const options = R.opcoes(r.players.length, r.cfg), papel = m.papel || null;
      if (!options[m.fac] || (papel && !options[m.fac].includes(papel))) return;
      r.lastWish = c.id; deal(r, { i: r.players.indexOf(c), fac: m.fac, papel }); break;
    }
    case "again":
      if (!isHost || !r.started || !r.g || !r.g.win) return;
      r.started = false; r.g = null; r.deus = null; r.players.forEach(p => { p.role = null; }); bcast(r); sendQueda(r); break;
    case "act": {
      const g = r && r.g; if (!g || g.phase !== "night" || !c.alive) return;
      const i = idx(g, c), a = g.acts[i] || {}, k = keyOf(g, c);
      if (g.duelo && !g.duelo.fim && g.duelo.d === i) return;
      if (m.what === "alert") { if (c.role !== "veterano" || c.alerts < 1 || jailed(g, c)) return; a.alert = !a.alert; }
      else if (m.what === "exec") { if (c.role !== "carcereiro" || g.jailNow == null || c.noExec) return; a.exec = !a.exec; }
      else if (m.what === "role") { if ((k !== "arauto" && k !== "pistoleiro") || jailed(g, c) || !R.PAPEIS[m.role] || (k === "arauto" && m.role === "chefe")) return; a.k = k; a.r = m.role; }
      else if (m.what === "match") { if (k !== "incendiario" || jailed(g, c)) return; a.k = k; a.t = a.t === -1 ? undefined : -1; }
      else if (m.what === "lock") {
        if (c.role !== "prefeito" || !c.revealed || c.usedLock || jailed(g, c) || !lockWindow(g)) return;
        c.usedLock = true; g.lock = true;
        announce(r, "🔒", "LOCKDOWN", "O Prefeito trancou a cidade: ninguém pode sair de casa esta noite."); pushG(r); return;
      }
      else { if (!targets(g, c).includes(m.target)) return; a.k = k; a.t = m.target; }
      g.acts[i] = a;
      /* a Máfia acompanha os alvos dos parceiros */
      if (isMafia(c.role)) g.ps.forEach(p => { if (p.room === r && isMafia(p.role)) send(p, view(g, p)); }); else send(c, view(g, c));
      break;
    }
    case "house": {
      const g = r && r.g, s = m.slot; if (!g || g.phase !== "setup" || !Number.isInteger(s) || s < 0 || s >= LOTS || g.ps.some(p => p.slot === s)) return;
      c.slot = s; pushG(r); break;
    }
    case "char": {
      const g = r && r.g, k = m.ch; if (!g || g.phase !== "setup" || !Number.isInteger(k) || k < 0 || k >= CHARS || g.ps.some(p => p.ch === k)) return;
      c.ch = k; pushG(r); break;
    }
    case "ready": {
      const g = r && r.g; if (!g || g.phase !== "setup" || c.slot == null) return;
      g.ready.add(idx(g, c)); checkReady(r); break;
    }
    case "nom": {
      const g = r && r.g; if (!g || g.phase !== "day" || !c.alive || g.trials >= 3) return;
      const t = g.ps[m.target], i = idx(g, c); if (!t || !t.alive || t === c || g.tried.has(m.target)) return;
      if (g.noms[i] === m.target) delete g.noms[i]; else g.noms[i] = m.target;
      checkTrial(r); break;
    }
    case "vote": {
      const g = r && r.g, i = g ? idx(g, c) : -1; if (!g || g.phase !== "voting" || !c.alive || i === g.def || g.votes[i] || !["g", "i", "a"].includes(m.v)) return;
      g.votes[i] = m.v;
      if (voters(g).every(p => p.off || g.votes[idx(g, p)])) verdict(r); else pushG(r);
      break;
    }
    case "judge": {
      const g = r && r.g; if (!g || !TRIAL.includes(g.phase) || !c.alive || c.role !== "juiz" || c.usedJudge || idx(g, c) === g.def) return;
      c.usedJudge = true; c.juizRev = true; g.forced = idx(g, c); verdict(r); break;
    }
    case "dn": {
      const g = r && r.g; if (!g || g.phase !== "day" || !c.alive) return;
      g.dn.add(idx(g, c)); checkDn(r); break;
    }
    case "notas": {
      const g = r && r.g; if (g && !g.win && c.alive) c.notes = String(m.t || "").slice(0, 4000); break;
    }
    case "psico": {
      const g = r && r.g; if (!g || g.phase !== "day" || !c.alive || c.role !== "medium" || c.psico === g.night) return;
      const q = g.ps[m.target]; if (!q || q.alive) return;
      c.psico = g.night; send(c, { type: "psico", nome: q.name, t: q.notes || "" }); send(c, view(g, c)); break;
    }
    case "elixir": {
      const g = r && r.g; if (!g || g.phase !== "day" || !c.alive || c.role !== "medico" || c.elixir) return;
      c.elixir = g.night + 1; c.priv.push("Dia " + g.night + ": você tomou o Elixir da Vida."); send(c, view(g, c)); break;
    }
    case "jail": {
      const g = r && r.g; if (!g || g.phase !== "day" || !c.alive || c.role !== "carcereiro" || c.noExec) return;
      const t = g.ps[m.target]; if (!t || !t.alive || t === c) return;
      g.jail = g.jail === m.target ? null : m.target; send(c, view(g, c)); break;
    }
    case "shoot": {
      const g = r && r.g; if (!g || g.phase !== "day" || !c.alive) return;
      const i = idx(g, c), t = m.target, x = R.tiro(g.ps, i, t, m.role); if (!x) return;
      R.marcarTiro(c, c.role, x);
      if (!x.errou) c.marca = "xerife";
      if (x.errou) { const tx = "Você errou o papel: o tiro não aconteceu."; c.priv.push("Dia " + g.night + ": " + tx); sendInfo(c, "💨", "Tiro", tx); send(c, view(g, c)); godView(r); break; }
      const q = g.ps[t]; q.alive = false; q.cause = "tiro"; q.autor = { papel: c.role, idx: [i] }; g.paz = 0; g.pub.push("💥 " + x.texto);
      g.phase = "shot"; setTimer(r, SHOT); announce(r, "💥", "TIRO NA PRAÇA", x.texto, SHOT); pushG(r); break;
    }
    case "desafio": {
      const g = r && r.g; if (!g || g.phase !== "day" || !c.alive || !R.desafiar(g.ps, idx(g, c), m.target, g.night + 1)) return;
      const q = g.ps[m.target], tx = "O Pistoleiro desafiou você para um duelo esta noite.";
      q.priv.push("Dia " + g.night + ": " + tx); if (q.room === r) sendInfo(q, "⚔️", "Desafio", tx);
      g.log.push("[Duelo] " + c.name + " desafiou " + q.name + "."); send(c, view(g, c)); godView(r); break;
    }
    case "duelo": {
      const g = r && r.g, u = g && g.duelo; if (!u || g.phase !== "night" || !c.alive) return;
      const i = idx(g, c);
      if (!R.atacar(g.ps, u, i, m.x)) return;
      send(c, view(g, c)); break;
    }
    case "dissect": {
      const g = r && r.g; if (!g || g.phase !== "day" || !c.alive || c.role !== "coronador" || c.dissHoje) return;
      const i = idx(g, c), x = R.dissecar(g.ps, i, m.target); if (!x) return;
      c.dissHoje = true; (c.diss = c.diss || []).push(m.target); c.autoresSec = [...new Set((c.autoresSec || []).concat(x.idx))];
      c.priv.push("Dia " + g.night + ": " + x.texto); sendInfo(c, "🔪", "Dissecação", x.texto); send(c, view(g, c)); break;
    }
    case "disfarce": {
      const g = r && r.g; if (!g || g.phase !== "day" || !c.alive || !R.disfarcar(g.ps, idx(g, c), m.role)) return;
      send(c, view(g, c)); godView(r); break;
    }
    case "eliminar": {
      const g = r && r.g; if (!g || g.phase !== "day" || !c.alive) return;
      const x = R.eliminar(g.ps, idx(g, c)); if (!x) return;
      c.priv.push("Dia " + g.night + ": " + x); sendInfo(c, "🔎", "Eliminação", x); send(c, view(g, c)); break;
    }
    case "readhand": {
      const g = r && r.g; if (!g || g.phase !== "day" || !c.alive || c.role !== "vidente") return;
      const x = R.lerMao(g.ps, idx(g, c), m.target); if (!x) return;
      c.leu = true; c.priv.push("Dia " + g.night + ": " + x); sendInfo(c, "🖐️", "Ler a mão", x); send(c, view(g, c)); break;
    }
    case "gunfight": {
      const g = r && r.g; if (!g || g.phase !== "day" || !c.alive || (c.role !== "pistoleiro" && c.role !== "mafioso") || c.usouTiroteio) return;
      c.usouTiroteio = true; const t = "Começou um tiroteio, corram para suas casas!";
      g.ps.forEach(p => { if (p !== c && p.alive && (p.role === "xerife" || p.role === "xerifec")) { p.vistos.set(c, c.role); const tx = "Você reconheceu quem iniciou o tiroteio: " + c.name + " é o " + R.PAPEIS[c.role][0] + "."; p.priv.push("Dia " + g.night + ": " + tx); if (p.room === r) sendInfo(p, "🔎", "Tiroteio", tx); } });
      g.log.push("[Tiroteio] " + c.name + " iniciou um tiroteio.");
      g.pub.push("💥 " + t); announce(r, "💥", "TIROTEIO", t); startDusk(r); break;
    }
    case "howl": {
      const g = r && r.g; if (!g || g.phase !== "day" || !R.podeUivar(c)) return;
      const t = R.uivar(g.ps, c, g.night);
      g.log.push("[Uivo] " + c.name + " uivou."); startDusk(r);
      g.pub.push("🐺 " + t); announce(r, "🐺", "UIVO", t); pushG(r); break;
    }
    case "reveal": {
      const g = r && r.g; if (!g || !DAYTIME.includes(g.phase) || !c.alive || c.role !== "prefeito" || c.revealed) return;
      c.revealed = true; const t = c.name + " se declarou Prefeito da Cidade! O voto do Prefeito agora vale por 3.";
      g.pub.push("👑 " + t); announce(r, "👑", "PREFEITO DECLARADO", t); pushG(r); break;
    }
    case "recall": {
      const g = r && r.g; if (!g || !DAYTIME.includes(g.phase) || !c.alive || c.role !== "prefeito" || !c.revealed || c.usedRec) return;
      c.usedRec = true;
      announce(r, "🔔", "TOQUE DE RECOLHER", "Decretado por " + c.name + ": todos para casa, a noite cai agora!"); startDusk(r); break;
    }
    case "chat": {
      const g = r && r.g; if (!g || g.win || !c.alive) return;
      const t = String(m.t || "").slice(0, 140); if (!t) return;
      const out = (to, ch, n) => { to.forEach(p => { if (p && p.room === r) send(p, { type: "chat", ch, n, t }); }); g.log.push((ch === "maf" ? "[Máfia] " : ch === "jail" ? "[Prisão] " : "[Praça] ") + n + ": " + t); godView(r); };
      if (DAYTIME.includes(g.phase) || g.phase === "verdict" || g.phase === "setup") { if (!g.silent.has(c)) out(g.ps, "pub", c.name); }
      else if (g.phase === "night") {
        const jr = rl(g, "carcereiro");
        if (m.ch === "maf" && (jailed(g, c) || (g.duelo && !g.duelo.fim && g.duelo.d === idx(g, c)))) return;
        if (jailed(g, c)) out([c, jr], "jail", c.name);
        else if (m.ch === "jail" && c === jr && g.jailNow != null) out([c, g.ps[g.jailNow]], "jail", "Carcereiro");
        else if (isMafia(c.role)) out(g.ps.filter(p => isMafia(p.role) && p.alive && !jailed(g, p)), "maf", c.name);
      }
      break;
    }
    case "leave": leave(c); break;
    case "nomear": { const g = r && r.g; if (g && g.nomeando && g.nomeando.quem === c) nomear(r, m.i); break; }
    case "kind": {
      const g = r && r.g, k = m.k; if (!g || g.phase !== "setup" || !Number.isInteger(k) || k < 0 || k > 19) return;
      c.house = k; pushG(r); break;
    }
    case "whisper": {
      const g = r && r.g; if (!g || g.win || !c.alive || !SPEAK(g) || g.silent.has(c)) return;
      const q = g.ps[m.target], t = String(m.t || "").trim().slice(0, 140); if (!q || q === c || !q.alive || !t) return;
      if (c.susDia !== g.night) { c.susDia = g.night; c.sus = 0; }
      if (c.sus >= 3) return;
      c.sus++;
      if (q.room === r) send(q, { type: "chat", ch: "pub", w: true, n: c.name + " cochichou", t });
      send(c, { type: "chat", ch: "pub", w: true, n: "Você cochichou para " + q.name, t });
      g.log.push("[Cochicho] " + c.name + " → " + q.name + ": " + t); send(c, view(g, c)); godView(r); break;
    }
    case "letter": {
      const g = r && r.g; if (!g || g.win || !c.alive || g.phase !== "night" || jailed(g, c)) return;
      const q = g.ps[m.target], t = String(m.t || "").trim().slice(0, 300); if (!q || q === c || !q.alive || !t) return;
      let sig = m.sig === "eu" || m.sig === "anon" ? m.sig : +m.sig;
      if (typeof sig === "number" && (!g.ps[sig] || !g.ps[sig].alive || g.ps[sig] === q)) return;
      g.cartas[idx(g, c)] = { to: m.target, t, sig };
      sendInfo(c, "✉️", "Carta", "Sua carta para " + q.name + " será entregue ao amanhecer. Se escrever outra esta noite, ela substitui esta."); break;
    }
  }
}

server.listen(PORT, () => console.log("Vermelho como a Lua rodando na porta " + PORT));
