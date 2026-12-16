"use strict";
/* Vermelho como a Lua — servidor de salas online (sem dependências).
   Serve o index.html e mantém as salas via WebSocket. */
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  if (req.url === "/healthz") { res.end("ok"); return; }
  fs.readFile(path.join(__dirname, "index.html"), (e, d) => {
    if (e) { res.writeHead(500); res.end("index.html não encontrado"); return; }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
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
  socket.on("data", d => { c.buf = Buffer.concat([c.buf, d]); parse(c); });
  socket.on("close", () => drop(c));
  socket.on("error", () => drop(c));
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
    else if (op === 1) { try { onMsg(c, JSON.parse(p.toString())); } catch (e) { /* mensagem inválida */ } }
  }
}
setInterval(() => clients.forEach(c => { if (!c.socket.destroyed) c.socket.write(frame(9, Buffer.alloc(0))); }), 25000);

/* ---------- Papéis (mesmas regras do Modo Teste) ---------- */
const KINDS = ["Cidade", "Máfia", "Neutro"], MAXM = 6, MAXN = 4;
/* [id, nome, mínimo de jogadores para entrar no sorteio automático] */
const POOL = {
  Cidade: [["medico", "Médico", 1], ["prefeito", "Prefeito", 1], ["detetive", "Detetive", 1], ["acompanhante", "Acompanhante", 1], ["veterano", "Veterano", 9],
    ["medium", "Médium", 10], ["carcereiro", "Carcereiro", 10], ["vigia", "Vigia", 11], ["arauto", "Arauto", 11], ["juiz", "Juiz", 12], ["espiao", "Espião", 12]],
  "Máfia": [["chefe", "Chefão da Máfia", 1], ["mafioso", "Mafioso", 1], ["chantagista", "Chantagista", 1], ["investigador", "Investigador", 11], ["incriminador", "Incriminador", 12], ["encapuzado", "Encapuzado", 13]],
  Neutro: [["coringa", "Coringa", 9], ["serial", "Serial-Killer", 10], ["lobisomem", "Lobisomem", 12], ["incendiario", "Incendiário", 14]]
};
const ALWAYS = ["medico", "chefe", "mafioso"]; /* entram primeiro sempre que houver vaga na lealdade */
const NAME = { cidadao: "Cidadão" }, LEAL = { cidadao: "Cidade" };
KINDS.forEach(k => POOL[k].forEach(([id, nome]) => { NAME[id] = nome; LEAL[id] = k; }));
const leal = id => LEAL[id], isMafia = id => LEAL[id] === "Máfia";
const rnd = a => a[Math.floor(Math.random() * a.length)];
const shuf = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function counts(r) {
  const n = r.players.length; let m, u;
  if (r.cfg) { m = Math.max(1, Math.min(MAXM, r.cfg.maf, n - 1)); u = Math.max(0, Math.min(MAXN, r.cfg.neu, n - 1 - m)); }
  else { m = n >= 9 ? 3 : n >= 6 ? 2 : 1; u = n >= 8 ? 1 : 0; }
  return { Cidade: n - m - u, "Máfia": m, Neutro: u };
}
function deal(r) {
  const n = r.players.length, c = counts(r), deck = [];
  for (const k of KINDS) {
    const fixed = POOL[k].filter(x => ALWAYS.includes(x[0])), rest = POOL[k].filter(x => !ALWAYS.includes(x[0]));
    /* primeiro os fixos, depois sorteia entre os liberados; se faltar, segue a ordem de liberação */
    const order = fixed.concat(shuf(rest.filter(x => x[2] <= n)), rest.filter(x => x[2] > n).sort((a, b) => a[2] - b[2]));
    for (let i = 0; i < c[k]; i++) deck.push(order[i] ? order[i][0] : "cidadao");
  }
  shuf(deck);
  r.players.forEach((p, i) => { p.role = deck[i]; });
}

/* ---------- Partida ---------- */
const NIGHT = +process.env.NIGHT_MS || 60000, SECRET = +process.env.SECRET_MS || 15000, PER_ALIVE = +process.env.DAY_PER_PLAYER_MS || 30000;
const INTRO = +process.env.INTRO_MS || 5000, DEFENSE = +process.env.DEFENSE_MS || 30000, VOTING = +process.env.VOTING_MS || 30000, SETUP = +process.env.SETUP_MS || 120000;
const LOTS = 16, CHARS = 20;
const TRIAL = ["defense", "voting"], DAYTIME = ["day", "defense", "voting"];
const SPY = { Cidade: POOL.Cidade.map(x => x[1]).concat("Cidadão"), "Máfia": POOL["Máfia"].map(x => x[1]), Neutro: POOL.Neutro.map(x => x[1]) };
const CAUSA = { mafia: "assassinato pela Máfia", serial: "facadas de um Serial-Killer", lobo: "ataque de um Lobisomem", fogo: "queimaduras de um incêndio", vet: "tiro de um Veterano em alerta", emb: "emboscada na porta de casa", exec: "execução pelo Carcereiro", enf: "enforcamento pela Cidade" };
const KILLERS = ["serial", "lobisomem", "incendiario"];
/* habilidades que exigem sair de casa (bloqueadas pelo Lockdown) */
const LEAVE = new Set(["medico", "detetive", "acompanhante", "chantagista", "incriminador", "espiao", "investigador", "chefe", "serial", "lobisomem", "incendiario", "encapuzado", "arauto"]);
const HAS_ACT = new Set(["vigia", "medico", "detetive", "acompanhante", "espiao", "serial", "medium", "lobisomem", "incendiario", "arauto"]);
const MAFIA_ACT = ["chantagista", "incriminador", "investigador", "encapuzado"];
const live = g => g.ps.filter(p => p.alive), idx = (g, p) => g.ps.indexOf(p);
const rl = (g, id) => g.ps.find(p => p.alive && p.role === id);
const chief = g => rl(g, "chefe") || rl(g, "mafioso") || rl(g, "chantagista") || rl(g, "investigador") || rl(g, "encapuzado") || rl(g, "incriminador");
const fullMoon = g => g.night % 4 === 0;
const jailed = (g, p) => g.phase === "night" && g.jailNow === idx(g, p);
/* qual habilidade noturna o jogador tem agora ("chefe" = quem comanda o ataque da Máfia) */
function keyOf(g, p) {
  if (!p.alive) return null;
  if (isMafia(p.role)) return chief(g) === p ? "chefe" : MAFIA_ACT.includes(p.role) ? p.role : null;
  if (p.role === "lobisomem" && !fullMoon(g)) return null;
  return HAS_ACT.has(p.role) ? p.role : null;
}
function canTarget(k, t, me) {
  if (k === "medium" || k === "arauto") return !t.alive;
  if (!t.alive) return false;
  if (k === "lobisomem") return true;
  if (k === "chefe" || MAFIA_ACT.includes(k) && k !== "encapuzado") return !isMafia(t.role);
  return t !== me;
}
function targets(g, p) {
  if (g.phase !== "night") return [];
  const k = keyOf(g, p); if (!k || jailed(g, p)) return [];
  return g.ps.map((t, i) => canTarget(k, t, p) && (!g.lock || !LEAVE.has(k) || (k === "lobisomem" && t === p)) ? i : -1).filter(i => i >= 0);
}
const lockWindow = g => g.phase === "night" && g.until - Date.now() >= NIGHT / 2;
function spyRep(t, fr) {
  const real = NAME[t.role];
  return shuf(KINDS.map(l => l === leal(t.role) && !fr ? real : rnd(SPY[l].filter(x => x !== real)))).join(", ");
}
function view(g, p) {
  const i = idx(g, p), night = g.phase === "night", day = g.phase === "day", dy = DAYTIME.includes(g.phase), a = g.acts[i] || {}, mine = p.role;
  const inJail = jailed(g, p), jailer = mine === "carcereiro" && p.alive, up = p.alive && !g.win;
  /* a Máfia vê os alvos escolhidos pelos parceiros */
  const mates = night && p.alive && isMafia(mine) ? g.ps.filter(q => q !== p && q.alive && isMafia(q.role)).map(q => {
    const s = g.acts[idx(g, q)]; return s && s.k === keyOf(g, q) && s.t >= 0 && g.ps[s.t] ? { p: idx(g, q), t: s.t } : null; }).filter(Boolean) : [];
  return { type: "g", phase: g.phase, left: Math.max(0, g.until - Date.now()), night: g.night, win: g.win, me: i, role: mine,
    kind: night && !inJail ? keyOf(g, p) : null, tg: targets(g, p), pick: night && a.t >= 0 ? a.t : null, vote: g.votes[i] || null,
    noms: g.noms, def: g.def, tried: [...g.tried], trials: g.trials, vres: g.vres, cond: g.cond, dn: [...g.dn], ready: [...g.ready],
    ps: g.ps.map(q => ({ n: q.name, a: q.alive, m: !!q.revealed, s: q.slot, c: q.ch,
      r: (g.win || q === p || q.revealed || p.known.has(q) || (isMafia(mine) && isMafia(q.role))) ? q.role : null })),
    pub: g.pub, priv: p.priv.slice(-20), mates,
    died: g.phase === "secret" && p.died, now: g.phase === "secret" ? p.now : [],
    lock: night && g.lock, jailed: inJail, silent: dy && g.silent === p,
    jailChat: night && p.alive && g.jailNow != null && (inJail || jailer),
    canJudge: up && TRIAL.includes(g.phase) && mine === "juiz" && !p.usedJudge && g.def !== i,
    canReveal: up && dy && mine === "prefeito" && !p.revealed,
    canRecall: up && dy && mine === "prefeito" && p.revealed && !p.usedRec,
    canLock: up && mine === "prefeito" && p.revealed && !p.usedLock && !inJail && lockWindow(g),
    jail: jailer ? g.jail : null, jailNow: jailer && night ? g.jailNow : null, noExec: !!p.noExec, usedLock: p.usedLock, usedRec: p.usedRec, usedJudge: p.usedJudge, jailFail: jailer ? g.jailFail : null,
    canExec: up && night && jailer && g.jailNow != null && !p.noExec, exec: !!a.exec,
    alerts: mine === "veterano" ? p.alerts : null, alert: !!a.alert,
    match: a.k === "incendiario" && a.t === -1, wet: mine === "incendiario" ? [...g.wet] : [] };
}
const pushG = r => r.g.ps.forEach(p => { if (p.room === r) send(p, view(r.g, p)); });
const announce = (r, ic, title, sub) => r.g.ps.forEach(p => { if (p.room === r) send(p, { type: "ann", ic, title, sub }); });
function setTimer(r, ms) { const g = r.g; clearTimeout(g.timer); g.until = Date.now() + ms; g.timer = setTimeout(() => advance(r), ms); }
/* anoitecer: animação de 5s antes da noite de 60s */
function startDusk(r) {
  const g = r.g; g.night++; g.phase = "dusk"; g.acts = {}; g.votes = {}; g.noms = {}; g.def = null; g.lock = false; g.silent = null; g.pub = [];
  const jr = rl(g, "carcereiro"), jp = g.jail != null ? g.ps[g.jail] : null; g.jailNow = null; g.jailFail = null;
  if (jr && jp && jp.alive && jp !== jr) { if (jp.role === "veterano") g.jailFail = jp.name; else g.jailNow = g.jail; }
  g.jail = null;
  setTimer(r, INTRO); pushG(r);
}
function beginNight(r) {
  const g = r.g; g.phase = "night";
  setTimer(r, NIGHT); pushG(r);
  /* fecha a janela do Lockdown na tela do Prefeito */
  const n = g.night, t = setTimeout(() => { if (r.g === g && g.phase === "night" && g.night === n) pushG(r); }, NIGHT / 2 + 50); if (t.unref) t.unref();
}
function beginDay(r) {
  const g = r.g; g.phase = "day"; g.votes = {}; g.noms = {}; g.def = null; g.trials = 0; g.tried = new Set(); g.dn = new Set();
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
  const fj = g.forced != null ? g.ps[g.forced] : null, cond = !!fj || (gu + ino > 0 && gu > (gu + ino) / 2);
  if (cond) { d.alive = false; d.cause = "enf"; }
  g.vres = fj ? "⚖️ O Juiz " + fj.name + " usou sua autoridade e condenou " + d.name + " sem votação. " + d.name + " foi enforcado."
    : (cond ? d.name + " foi condenado e enforcado." : d.name + " foi considerado inocente. O dia continua.") + " Culpado: " + gu + " · Inocente: " + ino + " · Abstenções: " + abs;
  g.forced = null; g.cond = cond; g.pub.push(g.vres); g.phase = "verdict"; setTimer(r, INTRO); pushG(r);
}
function afterVerdict(r) {
  const g = r.g;
  if (!g.cond) return resumeDay(r);
  if (g.ps[g.def].role === "coringa") return void finish(r, "Coringa");
  if (!checkWin(r)) startDusk(r);
}
function checkDn(r) { const g = r.g; if (g.phase === "day" && live(g).every(p => g.dn.has(idx(g, p)))) startDusk(r); else pushG(r); }
function checkReady(r) { const g = r.g; if (g.phase === "setup" && live(g).every(p => g.ready.has(idx(g, p)))) startDusk(r); else pushG(r); }
function endSetup(r) {
  const g = r.g, free = shuf(Array.from({ length: LOTS }, (_, i) => i).filter(i => !g.ps.some(p => p.slot === i)));
  g.ps.forEach(p => { if (p.slot == null) p.slot = free.pop(); });
  startDusk(r);
}
function finish(r, w) { const g = r.g; g.win = w; g.phase = "end"; clearTimeout(g.timer); pushG(r); return true; }
function winner(g) {
  const a = live(g), m = a.filter(p => isMafia(p.role)).length, k = a.find(p => KILLERS.includes(p.role));
  if (k) return a.length === 1 ? NAME[k.role] : null;
  return m === 0 ? "Cidade" : m >= a.length - m ? "Máfia" : null;
}
function checkWin(r) { const w = winner(r.g); return w ? finish(r, w) : false; }
function resolveNight(r) {
  const g = r.g, ps = g.ps, A = {}, pub = [], why = new Map();
  ps.forEach(p => { p.now = []; p.died = false; });
  /* só valem escolhas de quem ainda tem a mesma habilidade */
  Object.entries(g.acts).forEach(([i, a]) => { const p = ps[i], k = keyOf(g, p); if (k && a.k === k && a.t !== undefined) A[k] = a.t; });
  const say = (p, t) => { if (p) { p.now.push(t); p.priv.push("Noite " + g.night + ": " + t); } };
  const mark = (x, c) => { if (x && !why.has(x)) why.set(x, c); };
  const jN = g.jailNow != null && ps[g.jailNow].alive ? ps[g.jailNow] : null, lbi = ps.indexOf(rl(g, "lobisomem"));
  if (g.lock) for (const k of LEAVE) { if (A[k] === undefined) continue; if (k === "lobisomem" && A[k] === lbi) continue; if (k === "incendiario" && A[k] === -1) continue; delete A[k]; }
  if (jN) { const kj = keyOf(g, jN); if (kj) delete A[kj]; }
  const T = k => A[k] === undefined ? null : ps[A[k]] || null;
  const R = id => rl(g, id), K = p => keyOf(g, p);
  const bl = T("acompanhante"), isB = p => !!p && p.role !== "veterano" && (p === bl || p === jN);
  const ch = chief(g), ex = R("mafioso") || ch, med = R("medico"), det = R("detetive"), cht = R("chantagista"), ict = R("incriminador"), esp = R("espiao");
  const inv = R("investigador"), mdm = R("medium"), arq = R("arauto"), enc = R("encapuzado"), sk = R("serial"), acc = R("acompanhante"), lb = R("lobisomem"), ar = R("incendiario"), vg = R("vigia"), jlr = R("carcereiro"), vet = R("veterano");
  const vetAct = vet && g.acts[idx(g, vet)], vetOn = vet && vet.alerts > 0 && vetAct && vetAct.alert ? vet : null;
  if (vetOn) vet.alerts--;
  const framed = t => !!(ict && K(ict) === "incriminador" && !isB(ict) && T("incriminador") === t);
  const immune = x => x.role === "chefe" || x.role === "serial" || (x.role === "lobisomem" && fullMoon(g));
  if (bl) { say(acc, "Você distraiu " + bl.name + " esta noite."); if (bl.role !== "veterano") say(bl, "Você foi distraído: sua habilidade não funcionou esta noite."); }
  if (jN) say(jN, "Você foi preso pelo Carcereiro e não pôde sair de casa esta noite.");
  if (g.lock) pub.push("🔒 O Prefeito decretou Lockdown: ninguém saiu de casa esta noite.");
  if (cht && K(cht) === "chantagista" && !isB(cht) && T("chantagista")) {
    g.silent = T("chantagista"); pub.push("✉️ " + g.silent.name + " foi chantageado e não poderá falar hoje.");
  }
  const att = ch && !isB(ch) && !isB(ex) ? T("chefe") : null;
  const cura = med && !isB(med) ? T("medico") : null;
  const healed = x => cura === x && !x.revealed;
  let dead = null;
  if (att) {
    if (cura === att) say(med, "Seu alvo foi atacado esta noite!");
    if (healed(att) && !immune(att)) say(att, "Você foi atacado esta noite, mas foi curado!");
    if (!immune(att) && att !== vetOn && !healed(att)) dead = att;
  }
  if (det && !isB(det) && T("detetive")) { const t = T("detetive"); say(det, t.name + ((leal(t.role) === "Cidade" || t.role === "chefe") && !framed(t) ? " é leal à Cidade." : " não é leal à Cidade.")); }
  if (esp && !isB(esp) && T("espiao")) { const t = T("espiao"); say(esp, "Relatório sobre " + t.name + ": " + spyRep(t, framed(t))); }
  if (inv && K(inv) === "investigador" && !isB(inv) && T("investigador")) { const t = T("investigador"); say(inv, t.name + " é " + NAME[t.role] + "."); }
  if (mdm && K(mdm) === "medium" && !isB(mdm) && T("medium")) { const t = T("medium"); say(mdm, t.name + " era " + NAME[t.role] + "."); mdm.known.add(t); }
  if (arq && K(arq) === "arauto" && !isB(arq) && T("arauto")) { const t = T("arauto"); say(arq, "Causa da morte de " + t.name + ": " + (CAUSA[t.cause] || "desconhecida") + "."); }
  const skT = sk && !isB(sk) ? T("serial") : null;
  let dead2 = null, dead3 = null;
  if (skT) { if (cura === skT) say(med, "Seu alvo foi atacado esta noite!"); if (!immune(skT) && skT !== vetOn && !healed(skT)) dead2 = skT; }
  if (acc && bl && bl.role === "serial") { dead3 = acc; say(acc, "Seu alvo era um Serial-Killer. Você foi morto."); }
  const lbT = lb && fullMoon(g) && !isB(lb) ? T("lobisomem") : null;
  let lbDead = [];
  if (lbT) {
    const act = { medico: med, detetive: det, acompanhante: acc, chantagista: cht, incriminador: ict, espiao: esp, investigador: inv, serial: sk, encapuzado: enc };
    const visitors = x => { const v = []; for (const k in act) { const a = act[k]; if (a && a !== lb && a !== x && T(k) === x) v.push(a); } if (att === x && ex && ex !== x && ex !== lb && !v.includes(ex)) v.push(ex); return v; };
    lbDead = lbT === lb ? visitors(lb) : [lbT, ...visitors(lbT)];
    if (lbT !== lb && cura === lbT) say(med, "Seu alvo foi atacado esta noite!");
  }
  let fire = [];
  if (ar && A.incendiario !== undefined && !isB(ar)) {
    if (A.incendiario === -1) {
      fire = [...g.wet].map(i => ps[i]).filter(q => q && q.alive && q !== ar && !immune(q) && q !== vetOn && !healed(q));
      g.wet.clear(); say(ar, "Você acendeu o fósforo: as casas molhadas pegaram fogo.");
    } else { const t = ps[A.incendiario]; if (t) { g.wet.add(A.incendiario); say(ar, "Você jogou gasolina na casa de " + t.name + "."); } }
  }
  let encDead = [];
  if (enc && K(enc) === "encapuzado" && !isB(enc) && T("encapuzado")) {
    const et = T("encapuzado"), a2 = { medico: med, detetive: det, acompanhante: acc, chantagista: cht, incriminador: ict, espiao: esp, investigador: inv, serial: sk, incendiario: ar, lobisomem: lb, arauto: arq }, vs = [];
    for (const k in a2) { const a = a2[k]; if (a && a !== et && a !== enc && !isB(a) && K(a) === k && T(k) === et) vs.push(a); }
    if (att === et && ex && ex !== et && ex !== enc && !isB(ex) && !vs.includes(ex)) vs.push(ex);
    const big = vs.find(x => x.role === "serial" || (x.role === "lobisomem" && fullMoon(g)));
    encDead = vs.filter(x => !immune(x) && x !== vetOn && !healed(x));
    encDead.forEach(x => mark(x, "emb"));
    if (big) { encDead.push(enc); mark(enc, big.role === "serial" ? "serial" : "lobo"); say(enc, "Alguém muito perigoso visitou o seu alvo: você morreu na emboscada."); }
    else say(enc, encDead.length ? "Sua emboscada na casa de " + et.name + " matou: " + encDead.map(x => x.name).join(", ") + "." : "Ninguém visitou " + et.name + " durante a noite.");
  }
  let exeD = null;
  if (jlr) {
    if (g.jailFail) say(jlr, "Você não conseguiu prender " + g.jailFail + ".");
    if (jN) {
      say(jlr, "Você prendeu " + jN.name + " esta noite.");
      const ja = g.acts[idx(g, jlr)];
      if (!isB(jlr) && !jlr.noExec && ja && ja.exec) {
        exeD = jN; mark(jN, "exec"); const lc = leal(jN.role) === "Cidade"; if (lc) jlr.noExec = true;
        say(jlr, "Você executou " + jN.name + "." + (lc ? " Ele era leal à Cidade: você não poderá executar ninguém novamente." : ""));
      }
    }
  }
  let vetDead = [];
  if (vetOn) {
    const vact = { medico: med, detetive: det, acompanhante: acc, chantagista: cht, incriminador: ict, espiao: esp, investigador: inv, serial: sk, incendiario: ar, lobisomem: lb, encapuzado: enc }, vis = [];
    for (const k in vact) { const a = vact[k]; if (a && a !== vetOn && T(k) === vetOn) vis.push(a); }
    if (att === vetOn && ex && ex !== vetOn && !vis.includes(ex)) vis.push(ex);
    vetDead = vis.filter(x => !immune(x));
    const surv = vis.length - vetDead.length, rest = " Restam " + vet.alerts + " alertas.";
    say(vet, !vis.length ? "Você ficou em alerta, mas ninguém entrou na sua casa." + rest
      : !surv ? "Você ficou em alerta e atirou em quem entrou na sua casa." + rest
      : vetDead.length ? "Você ficou em alerta e atirou em quem entrou na sua casa, mas " + (surv > 1 ? surv + " pessoas sobreviveram ao tiro." : "uma pessoa sobreviveu ao tiro.") + rest
      : "Você ficou em alerta: alguém entrou na sua casa e você atirou, mas " + (surv > 1 ? "as " + surv + " pessoas sobreviveram ao tiro." : "a pessoa sobreviveu ao tiro.") + rest);
  }
  if (vg && K(vg) === "vigia" && !isB(vg) && T("vigia")) {
    const t = T("vigia"), vv = { medico: med, detetive: det, acompanhante: acc, chantagista: cht, incriminador: ict, espiao: esp, investigador: inv, serial: sk, incendiario: ar, lobisomem: lb, medium: mdm, encapuzado: enc }, names = [];
    for (const k in vv) { const a = vv[k]; if (a && a !== t && T(k) === t) names.push(a.name); }
    if (att === t && ex && ex !== t && !names.includes(ex.name)) names.push(ex.name);
    const k0 = K(t), tt = k0 && k0 !== "chefe" && k0 !== "vigia" ? T(k0) : null, left = (t === ex && !!att && att !== t) || (!!tt && tt !== t);
    say(vg, t.name + (left ? " saiu de casa esta noite." : " ficou em casa esta noite.") + (names.length ? " Visitantes: " + names.join(", ") + "." : " Ninguém visitou a casa."));
  }
  mark(dead, "mafia"); mark(dead2, "serial"); mark(dead3, "serial"); lbDead.forEach(x => mark(x, "lobo")); fire.forEach(x => mark(x, "fogo")); vetDead.forEach(x => mark(x, "vet"));
  const ds = [...new Set([dead, dead2, dead3, ...lbDead, ...fire, ...vetDead, ...encDead, exeD].filter(Boolean))];
  ds.forEach(d => { d.alive = false; d.died = true; d.cause = why.get(d); pub.unshift("☠️ " + d.name + " morreu durante a noite."); });
  if (!ds.length) pub.unshift("🌅 Ninguém morreu esta noite.");
  g.pub = pub;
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
    case "defense": return beginVoting(r);
    case "voting": return verdict(r);
    case "verdict": return afterVerdict(r);
  }
}
function startGame(r) {
  const chars = shuf(Array.from({ length: CHARS }, (_, i) => i));
  r.g = { ps: r.players.slice(), phase: "setup", night: 0, acts: {}, votes: {}, noms: {}, pub: [], win: null, until: 0, timer: null,
    def: null, tried: new Set(), trials: 0, dn: new Set(), ready: new Set(), vres: "", cond: false, forced: null, dayLeft: 0,
    lock: false, silent: null, jail: null, jailNow: null, jailFail: null, wet: new Set() };
  r.g.ps.forEach((p, i) => Object.assign(p, { slot: null, ch: chars[i], alive: true, priv: [], now: [], died: false, alerts: 3, revealed: false, usedLock: false, usedRec: false, usedJudge: false, noExec: false, cause: null, known: new Set() }));
  setTimer(r, SETUP); pushG(r);
}

/* ---------- Salas ---------- */
const rooms = new Map(), LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const newCode = () => { let c; do { c = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join(""); } while (rooms.has(c)); return c; };
const pub = (r, c) => ({ type: "room", you: c.id, code: r.code, host: r.host.id, started: r.started, custom: !!r.cfg, mx: { maf: MAXM, neu: MAXN }, counts: counts(r), players: r.players.map(p => ({ id: p.id, name: p.name })) });
const bcast = r => r.players.forEach(p => send(p, pub(r, p)));
const err = (c, msg) => send(c, { type: "err", msg });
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
  if (!r.players.length) { if (g) clearTimeout(g.timer); rooms.delete(r.code); return; }
  if (r.host === c) r.host = r.players[0];
  bcast(r);
  if (g && r.started && !g.win) {
    if (g.phase === "setup") return checkReady(r);
    if (checkWin(r)) return;
    if (TRIAL.includes(g.phase) && !g.ps[g.def].alive) return resumeDay(r);
    pushG(r);
  }
}
function drop(c) { clients.delete(c); leave(c); }

function onMsg(c, m) {
  const r = c.room, isHost = r && r.host === c;
  switch (m.type) {
    case "create": {
      if (r) return;
      const nr = { code: newCode(), host: c, players: [c], cfg: null, started: false };
      rooms.set(nr.code, nr); c.room = nr; c.name = uniqueName(m.name, nr); bcast(nr); break;
    }
    case "join": {
      if (r) return;
      const t = rooms.get(String(m.code || "").toUpperCase());
      if (!t) return err(c, "Sala não encontrada. Confira o código.");
      if (t.started) return err(c, "A partida desta sala já começou.");
      if (t.players.length >= 16) return err(c, "A sala está cheia (máximo de 16).");
      t.players.push(c); c.room = t; c.name = uniqueName(m.name, t); bcast(t); break;
    }
    case "cfg":
      if (!isHost || r.started) return;
      r.cfg = m.auto ? null : { maf: Number(m.maf) || 1, neu: Number(m.neu) || 0 };
      bcast(r); break;
    case "start": {
      if (!isHost || r.started) return;
      if (r.players.length < 4) return err(c, "São necessários pelo menos 4 jogadores.");
      r.started = true; deal(r);
      const maf = r.players.filter(p => isMafia(p.role));
      r.players.forEach(p => send(p, { type: "role", role: p.role, team: isMafia(p.role) ? maf.filter(x => x !== p).map(x => x.name) : [] }));
      bcast(r); startGame(r); break;
    }
    case "again":
      if (!isHost || !r.started || !r.g || !r.g.win) return;
      r.started = false; r.g = null; r.players.forEach(p => { p.role = null; }); bcast(r); break;
    case "act": {
      const g = r && r.g; if (!g || g.phase !== "night" || !c.alive) return;
      const i = idx(g, c), a = g.acts[i] || {}, k = keyOf(g, c);
      if (m.what === "alert") { if (c.role !== "veterano" || c.alerts < 1) return; a.alert = !a.alert; }
      else if (m.what === "exec") { if (c.role !== "carcereiro" || g.jailNow == null || c.noExec) return; a.exec = !a.exec; }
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
      if (voters(g).every(p => g.votes[idx(g, p)])) verdict(r); else pushG(r);
      break;
    }
    case "judge": {
      const g = r && r.g; if (!g || !TRIAL.includes(g.phase) || !c.alive || c.role !== "juiz" || c.usedJudge || idx(g, c) === g.def) return;
      c.usedJudge = true; g.forced = idx(g, c); verdict(r); break;
    }
    case "dn": {
      const g = r && r.g; if (!g || g.phase !== "day" || !c.alive) return;
      g.dn.add(idx(g, c)); checkDn(r); break;
    }
    case "jail": {
      const g = r && r.g; if (!g || g.phase !== "day" || !c.alive || c.role !== "carcereiro") return;
      const t = g.ps[m.target]; if (!t || !t.alive || t === c) return;
      g.jail = g.jail === m.target ? null : m.target; send(c, view(g, c)); break;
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
      const out = (to, ch, n) => to.forEach(p => { if (p && p.room === r) send(p, { type: "chat", ch, n, t }); });
      if (DAYTIME.includes(g.phase) || g.phase === "verdict" || g.phase === "setup") { if (g.silent !== c) out(g.ps, "pub", c.name); }
      else if (g.phase === "night") {
        const jr = rl(g, "carcereiro");
        if (jailed(g, c)) out([c, jr], "jail", c.name);
        else if (m.ch === "jail" && c === jr && g.jailNow != null) out([c, g.ps[g.jailNow]], "jail", "Carcereiro");
        else if (isMafia(c.role)) out(g.ps.filter(p => isMafia(p.role) && p.alive && !jailed(g, p)), "maf", c.name);
      }
      break;
    }
    case "leave": leave(c); break;
  }
}

server.listen(PORT, () => console.log("Vermelho como a Lua rodando na porta " + PORT));
