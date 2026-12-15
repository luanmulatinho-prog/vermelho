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

/* ---------- Papéis ---------- */
const KINDS = ["Cidade", "Máfia", "Neutro"];
const POOL = { /* [id, nº mínimo de jogadores no modo automático] */
  Cidade: [["medico", 1], ["prefeito", 1], ["detetive", 1], ["acompanhante", 1], ["veterano", 9], ["medium", 10], ["carcereiro", 10], ["vigia", 11], ["arauto", 11]],
  "Máfia": [["chefe", 1], ["mafioso", 1], ["chantagista", 1], ["investigador", 11], ["encapuzado", 13]],
  Neutro: [["coringa", 9], ["serial", 10], ["lobisomem", 12], ["incendiario", 14]]
};
const isMafia = id => POOL["Máfia"].some(x => x[0] === id);
function counts(r) {
  const n = r.players.length;
  if (r.cfg) {
    const m = Math.max(1, Math.min(5, r.cfg.maf, n - 1)), u = Math.max(0, Math.min(4, r.cfg.neu, n - 1 - m));
    return { Cidade: n - m - u, "Máfia": m, Neutro: u };
  }
  if (n < 8) { const m = n >= 6 ? 2 : 1; return { Cidade: n - m, "Máfia": m, Neutro: 0 }; }
  const un = k => POOL[k].filter(x => x[1] <= n).length, m = un("Máfia"), u = un("Neutro");
  return { Cidade: n - m - u, "Máfia": m, Neutro: u };
}
function deal(r) {
  const c = counts(r), deck = [];
  for (const k of KINDS) for (let i = 0; i < c[k]; i++) deck.push(POOL[k][i] ? POOL[k][i][0] : "cidadao");
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  r.players.forEach((p, i) => { p.role = deck[i]; });
}

/* ---------- Salas ---------- */
const rooms = new Map(), LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const newCode = () => { let c; do { c = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join(""); } while (rooms.has(c)); return c; };
const pub = (r, c) => ({ type: "room", you: c.id, code: r.code, host: r.host.id, started: r.started, custom: !!r.cfg, counts: counts(r), players: r.players.map(p => ({ id: p.id, name: p.name })) });
const bcast = r => r.players.forEach(p => send(p, pub(r, p)));
const err = (c, msg) => send(c, { type: "err", msg });
function uniqueName(raw, r) {
  const base = String(raw || "").trim().slice(0, 16) || "Jogador"; let n = base, i = 2;
  while (r.players.some(p => p.name === n)) n = base + " " + i++;
  return n;
}
function leave(c) {
  const r = c.room; if (!r) return;
  r.players = r.players.filter(p => p !== c); c.room = null;
  if (!r.players.length) { rooms.delete(r.code); return; }
  if (r.host === c) r.host = r.players[0];
  bcast(r);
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
      bcast(r); break;
    }
    case "again":
      if (!isHost || !r.started) return;
      r.started = false; r.players.forEach(p => { p.role = null; }); bcast(r); break;
    case "leave": leave(c); break;
  }
}

server.listen(PORT, () => console.log("Vermelho como a Lua rodando na porta " + PORT));
