'use strict';

/**
 * Generador de los 4 diagramas UML de AndesFlow (casos de uso, clases, secuencia y despliegue).
 * Produce SVG puro y sin dependencias: `node docs/diagrams/build-diagrams.js`
 * Los diagramas reflejan las clases y el flujo reales del código en /src.
 */
const fs = require('node:fs');
const path = require('node:path');

const C = {
  ink: '#0B1220', text: '#1E293B', muted: '#64748B', line: '#94A3B8', soft: '#E2E8F0',
  accent: '#0891B2', accentSoft: '#ECFEFF', violet: '#7C3AED', violetSoft: '#F5F3FF',
  ok: '#047857', okSoft: '#ECFDF5', bad: '#B91C1C', badSoft: '#FEF2F2', panel: '#F8FAFC', white: '#FFFFFF',
};
const FONT = "'Segoe UI', Arial, sans-serif";
const MONO = "'Cascadia Mono', Consolas, 'Courier New', monospace";
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const DEFS = `<defs>
  <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="10" markerHeight="10" orient="auto" markerUnits="userSpaceOnUse"><path d="M1 1 L9 5 L1 9" fill="none" stroke="${C.text}" stroke-width="1.4"/></marker>
  <marker id="tri" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="12" markerHeight="12" orient="auto" markerUnits="userSpaceOnUse"><path d="M1 1 L11 6 L1 11 z" fill="${C.white}" stroke="${C.text}" stroke-width="1.3"/></marker>
  <marker id="dia" viewBox="0 0 18 10" refX="17" refY="5" markerWidth="18" markerHeight="10" orient="auto" markerUnits="userSpaceOnUse"><path d="M1 5 L9 0.8 L17 5 L9 9.2 z" fill="${C.text}"/></marker>
  <marker id="dia0" viewBox="0 0 18 10" refX="17" refY="5" markerWidth="18" markerHeight="10" orient="auto" markerUnits="userSpaceOnUse"><path d="M1 5 L9 0.8 L17 5 L9 9.2 z" fill="${C.white}" stroke="${C.text}" stroke-width="1.2"/></marker>
</defs>`;

const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="${FONT}" font-size="12.5" fill="${C.text}">\n<rect width="${w}" height="${h}" fill="${C.white}"/>\n${DEFS}\n${body}\n</svg>\n`;

const text = (x, y, t, { size = 12.5, weight = 400, fill = C.text, anchor = 'middle', family = FONT, italic = false, halo = false } = {}) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}" fill="${fill}" font-family="${family}"${italic ? ' font-style="italic"' : ''}${halo ? ` stroke="${C.white}" stroke-width="4" stroke-linejoin="round" paint-order="stroke"` : ''}>${esc(t)}</text>`;
const lines = (x, y, arr, gap, opts) => arr.map((t, i) => text(x, y + i * gap, t, opts)).join('\n');
const line = (x1, y1, x2, y2, { dash = false, color = C.text, width = 1.3, end = '', start = '' } = {}) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${width}"${dash ? ' stroke-dasharray="6 4"' : ''}${end ? ` marker-end="url(#${end})"` : ''}${start ? ` marker-start="url(#${start})"` : ''}/>`;
const poly = (pts, { dash = false, color = C.text, width = 1.3, end = '' } = {}) =>
  `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="${width}"${dash ? ' stroke-dasharray="6 4"' : ''}${end ? ` marker-end="url(#${end})"` : ''}/>`;
const rect = (x, y, w, h, { fill = C.white, stroke = C.line, r = 8, width = 1.3, dash = false } = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"${dash ? ' stroke-dasharray="6 4"' : ''}/>`;

function write(name, content) {
  const file = path.join(__dirname, name);
  fs.writeFileSync(file, content, 'utf8');
  console.log('generado', path.relative(process.cwd(), file));
}

/* ------------------------------------------------------------------ 1. Casos de uso */
function useCases() {
  const W = 800, H = 690;
  const ellipse = (cx, cy, label, { fill = C.accentSoft, stroke = C.accent } = {}) =>
    `<ellipse cx="${cx}" cy="${cy}" rx="112" ry="27" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/>\n${text(cx, cy + 4.5, label, { size: 12.5 })}`;
  const actor = (cx, cy, label) => `
  <circle cx="${cx}" cy="${cy - 26}" r="10" fill="${C.white}" stroke="${C.ink}" stroke-width="1.6"/>
  ${line(cx, cy - 16, cx, cy + 14, { color: C.ink, width: 1.6 })}
  ${line(cx - 18, cy - 6, cx + 18, cy - 6, { color: C.ink, width: 1.6 })}
  ${line(cx, cy + 14, cx - 15, cy + 38, { color: C.ink, width: 1.6 })}
  ${line(cx, cy + 14, cx + 15, cy + 38, { color: C.ink, width: 1.6 })}
  ${lines(cx, cy + 58, label, 15, { weight: 600, size: 12 })}`;

  const A = 345, B = 655; // columnas de casos de uso
  const uc = [
    { id: 'catalogo', x: A, y: 90, t: 'Consultar catálogo' },
    { id: 'pedido', x: A, y: 185, t: 'Crear pedido' },
    { id: 'estado', x: A, y: 285, t: 'Consultar estado de pedido' },
    { id: 'notif', x: A, y: 385, t: 'Recibir notificación' },
    { id: 'salud', x: A, y: 500, t: 'Monitorear salud de servicios' },
    { id: 'caos', x: A, y: 575, t: 'Inyectar fallos (caos)' },
    { id: 'eventos', x: A, y: 650, t: 'Revisar eventos y dead-letter' },
  ];
  const sec = [
    { id: 'reservar', x: B, y: 130, t: 'Reservar inventario' },
    { id: 'compensar', x: B, y: 200, t: 'Compensar reserva (Saga)' },
    { id: 'publicar', x: B, y: 270, t: 'Publicar evento order.created' },
  ];
  const by = Object.fromEntries([...uc, ...sec].map((u) => [u.id, u]));
  let body = rect(215, 22, 570, 662, { fill: C.panel, stroke: C.accent, r: 14, width: 1.6 });
  body += text(500, 48, 'Sistema AndesFlow (plataforma de pedidos)', { weight: 700, size: 14 });
  const cliente = { x: 78, y: 235 }, operador = { x: 78, y: 570 }, correo = { x: 735, y: 380 };

  uc.slice(0, 4).forEach((u) => (body += line(cliente.x + 24, cliente.y, u.x - 112, u.y, { color: C.muted })));
  uc.slice(4).forEach((u) => (body += line(operador.x + 24, operador.y, u.x - 112, u.y, { color: C.muted })));
  body += line(by.notif.x + 112, by.notif.y + 6, correo.x - 22, correo.y, { color: C.muted });

  // include / extend
  const rel = (from, to, label, extra = {}) => {
    const a = by[from], b = by[to];
    const x1 = a.x + 100, y1 = a.y - 5 + (to === 'reservar' ? -8 : to === 'compensar' ? 4 : 14);
    const x2 = b.x - 108, y2 = b.y + (to === 'reservar' ? 4 : 0);
    body += line(x1, y1, x2, y2, { dash: true, end: 'arr', color: extra.color || C.violet });
    body += text((x1 + x2) / 2, (y1 + y2) / 2 - 7, label, { size: 11, fill: extra.color || C.violet, italic: true, halo: true });
  };
  rel('pedido', 'reservar', '«include»');
  rel('pedido', 'compensar', '«extend»', { color: C.bad });
  rel('pedido', 'publicar', '«include»');
  body += text(B, 238, '[si una reserva falla]', { size: 10.5, fill: C.bad, italic: true });
  // el evento dispara la notificación
  body += poly([[B, 297], [B, 366], [A + 92, 366]], { dash: true, end: 'arr', color: C.violet });
  body += text(B + 4, 345, '«trigger»', { size: 11, fill: C.violet, italic: true, anchor: 'start', halo: true });

  [...uc, ...sec].forEach((u) => {
    const style = sec.includes(u) ? { fill: C.violetSoft, stroke: C.violet } : u.id === 'salud' || u.id === 'caos' || u.id === 'eventos' ? { fill: C.okSoft, stroke: C.ok } : {};
    body += ellipse(u.x, u.y, u.t, style);
  });
  body += actor(cliente.x, cliente.y, ['Cliente', '(consola web)']);
  body += actor(operador.x, operador.y, ['Operador', '(DevOps / soporte)']);
  body += actor(correo.x, correo.y, ['Servicio de', 'correo (externo)']);
  body += text(400, 12, '', {});
  write('01-casos-de-uso.svg', svg(W, H, body));
}

/* ------------------------------------------------------------------ 2. Clases */
function classes() {
  const W = 832, bw = 236, gap = 52, left = 10, top = 14, rowGap = 66;
  const LH = 17;
  const defs = [
    { id: 'pub', r: 0, c: 0, name: 'EventPublisher', attrs: ['-brokerUrl: string'], methods: ['+publish(topic, payload, id)'] },
    { id: 'svc', r: 0, c: 1, name: 'OrderService', attrs: ['-repository: OrderRepository', '-inventory: InventoryClient', '-publisher: EventPublisher'], methods: ['+createOrder(input, requestId)', '+list(): Order[]', '+get(id): Order'] },
    { id: 'inv', r: 0, c: 2, name: 'InventoryClient', attrs: ['-baseUrl: string', '-timeoutMs: number', '-retries: number', '+breaker: CircuitBreaker'], methods: ['+reserve(productId, qty, id)', '+release(productId, id)'] },
    { id: 'repo', r: 1, c: 0, stereo: '«abstract»', name: 'OrderRepository', attrs: [], methods: ['+save(order)', '+findById(id)', '+findAll()'] },
    { id: 'ord', r: 1, c: 1, name: 'Order', attrs: ['+id: string', '+customer: string', '+items: Item[]', '+total: number', '+status: CONFIRMED | REJECTED', '+reason: string'], methods: ['+create(input): Order  «static»', '+confirm(total)', '+reject(reason)'] },
    { id: 'cb', r: 1, c: 2, name: 'CircuitBreaker', attrs: ['-state: CLOSED|OPEN|HALF_OPEN', '-failures: number', '-failureThreshold: number', '-resetTimeoutMs: number'], methods: ['+exec(fn): Promise', '+snapshot()'] },
    { id: 'mem', r: 2, c: 0, name: 'InMemoryOrderRepository', attrs: ['-orders: Map<string, Order>'], methods: ['+save(order)', '+findById(id)', '+findAll()'] },
    { id: 'cache', r: 2, c: 1, name: 'TTLCache', attrs: ['-ttlMs: number', '-max: number', '-store: Map'], methods: ['+get(key)', '+peekStale(key)', '+set(key, value)', '+stats()'] },
    { id: 'gw', r: 2, c: 2, name: 'ApiGateway', attrs: ['-breakers: Map<string, CB>', '-cache: TTLCache', '-limiter: RateLimiter', '-upstreams: Record'], methods: ['+handle(request): Reply', '+callUpstream(service, ...)', '+status(): Status'] },
    { id: 'prod', r: 3, c: 0, name: 'Product', attrs: ['+id: string', '+name: string', '+price: number', '+stock: number'], methods: [] },
    { id: 'istock', r: 3, c: 1, name: 'InventoryService', attrs: ['-products: Map<string, Product>', '-reservations: Map'], methods: ['+list(): Product[]', '+reserve(productId, qty, id)', '+release(productId, id)'] },
    { id: 'rl', r: 3, c: 2, name: 'RateLimiter', attrs: ['-capacity: number', '-refillPerSec: number', '-buckets: Map'], methods: ['+take(key): Decision'] },
  ];
  defs.forEach((d) => {
    const headH = d.stereo ? 46 : 32;
    d.h = headH + (d.attrs.length ? d.attrs.length * LH + 10 : 10) + (d.methods.length ? d.methods.length * LH + 10 : 0);
    d.headH = headH;
    d.w = bw;
    d.x = left + d.c * (bw + gap);
  });
  const rowH = [0, 1, 2, 3].map((r) => Math.max(...defs.filter((d) => d.r === r).map((d) => d.h)));
  const rowY = [];
  rowH.reduce((y, h, r) => { rowY[r] = y; return y + h + rowGap; }, top);
  defs.forEach((d) => { d.y = rowY[d.r]; d.cx = d.x + bw / 2; d.cy = d.y + d.h / 2; });
  const H = rowY[3] + rowH[3] + 18;
  const k = Object.fromEntries(defs.map((d) => [d.id, d]));

  const box = (d, accent) => {
    let s = rect(d.x, d.y, d.w, d.h, { fill: C.white, stroke: accent, r: 7, width: 1.5 });
    s += `<path d="M${d.x} ${d.y + 7} a7 7 0 0 1 7 -7 h${d.w - 14} a7 7 0 0 1 7 7 v${d.headH - 7} h-${d.w} z" fill="${accent}" opacity="0.10"/>`;
    if (d.stereo) s += text(d.cx, d.y + 17, d.stereo, { size: 11, fill: C.muted, italic: true });
    s += text(d.cx, d.y + d.headH - 11, d.name, { weight: 700, size: 13.5 });
    s += line(d.x, d.y + d.headH, d.x + d.w, d.y + d.headH, { color: accent, width: 1 });
    const aTop = d.y + d.headH + 15;
    d.attrs.forEach((a, i) => (s += text(d.x + 10, aTop + i * LH, a, { anchor: 'start', size: 11, family: MONO })));
    if (d.methods.length) {
      const sepY = d.y + d.headH + (d.attrs.length ? d.attrs.length * LH + 10 : 10);
      s += line(d.x, sepY, d.x + d.w, sepY, { color: accent, width: 1 });
      d.methods.forEach((m, i) => (s += text(d.x + 10, sepY + 15 + i * LH, m, { anchor: 'start', size: 11, family: MONO })));
    }
    return s;
  };

  let body = '';
  const colorOf = { pub: C.violet, svc: C.accent, inv: C.accent, repo: C.accent, ord: C.accent, cb: C.violet, mem: C.accent, cache: C.violet, gw: C.violet, prod: C.ok, istock: C.ok, rl: C.violet };
  // relaciones (se dibujan antes que las cajas para que queden detrás)
  const L = (x1, y1, x2, y2, o) => (body += line(x1, y1, x2, y2, o));
  const lab = (x, y, t, o = {}) => (body += text(x, y, t, { size: 11, fill: C.muted, halo: true, ...o }));

  // OrderService -> EventPublisher (horizontal, a la izquierda)
  L(k.svc.x, k.svc.y + 40, k.pub.x + bw, k.pub.y + 40, { end: 'arr' });
  lab(k.svc.x - gap / 2, k.svc.y + 32, 'publica');
  // OrderService -> InventoryClient (a la derecha)
  L(k.svc.x + bw, k.svc.y + 40, k.inv.x, k.inv.y + 40, { end: 'arr' });
  lab(k.svc.x + bw + gap / 2, k.svc.y + 32, 'reserva');
  // OrderService -> Order (crea)
  L(k.ord.cx + 40, k.svc.y + k.svc.h, k.ord.cx + 40, k.ord.y, { end: 'arr', dash: true });
  lab(k.ord.cx + 58, k.svc.y + k.svc.h + 34, '«create»', { anchor: 'start' });
  // OrderService -> OrderRepository (elbow)
  const midY1 = k.svc.y + k.svc.h + rowGap / 2 - 10;
  body += poly([[k.svc.cx - 60, k.svc.y + k.svc.h], [k.svc.cx - 60, midY1], [k.repo.cx, midY1], [k.repo.cx, k.repo.y]], { end: 'arr' });
  lab(k.repo.cx + 40, midY1 - 6, 'persiste vía', { anchor: 'start' });
  // InMemory --|> OrderRepository
  L(k.mem.cx, k.mem.y, k.repo.cx, k.repo.y + k.repo.h, { end: 'tri' });
  // InventoryClient ◆— CircuitBreaker (composición)
  L(k.cb.cx, k.cb.y, k.inv.cx, k.inv.y + k.inv.h, { end: 'dia' });
  lab(k.cb.cx + 6, k.inv.y + k.inv.h + 40, '1', { anchor: 'start' });
  // ApiGateway ◆— CircuitBreaker 1..*
  L(k.cb.cx, k.cb.y + k.cb.h, k.gw.cx, k.gw.y, { end: 'dia' });
  lab(k.cb.cx + 6, k.cb.y + k.cb.h + 40, '1..*', { anchor: 'start' });
  // ApiGateway -> TTLCache
  L(k.gw.x, k.gw.y + 40, k.cache.x + bw, k.cache.y + 40, { end: 'arr' });
  lab(k.gw.x - gap / 2, k.gw.y + 32, 'usa caché');
  // ApiGateway -> RateLimiter
  L(k.gw.cx, k.gw.y + k.gw.h, k.rl.cx, k.rl.y, { end: 'arr' });
  // InventoryService ◆— Product 1..*
  L(k.prod.x + bw, k.prod.y + 36, k.istock.x, k.istock.y + 36, { end: 'dia' });
  body += poly([], {});
  lab(k.istock.x - gap / 2, k.istock.y + 28, '1..*');

  defs.forEach((d) => (body += box(d, colorOf[d.id])));
  write('02-clases.svg', svg(W, H, body.replace('<polyline points="" fill="none" stroke="#1E293B" stroke-width="1.3"/>', '')));
}

/* ------------------------------------------------------------------ 3. Secuencia */
function sequence() {
  const W = 800;
  const P = [
    { id: 'u', x: 70, name: 'Cliente', sub: '(consola web)' },
    { id: 'g', x: 200, name: 'API Gateway', sub: '' },
    { id: 'o', x: 330, name: 'Orders', sub: '' },
    { id: 'i', x: 460, name: 'Inventory', sub: '' },
    { id: 'b', x: 590, name: 'Broker', sub: '(Pub/Sub)' },
    { id: 'n', x: 720, name: 'Notifications', sub: '' },
  ];
  const X = Object.fromEntries(P.map((p) => [p.id, p.x]));
  let y = 112;
  let body = '';
  const top = 18, lifeStart = 66;
  const msgs = [];
  const msg = (from, to, label, { dash = false, color = C.text, gap = 38, sub } = {}) => {
    msgs.push({ k: 'msg', from, to, label, dash, color, y, sub });
    y += gap;
  };
  const self = (at, label, { color = C.muted, gap = 44 } = {}) => {
    msgs.push({ k: 'self', at, label, color, y });
    y += gap;
  };
  const frame = (label, y1, y2, color) => msgs.push({ k: 'frame', label, y1, y2, color });
  const divider = (label) => { msgs.push({ k: 'div', label, y }); y += 30; };

  msg('u', 'g', 'POST /api/orders');
  self('g', 'rate limiting (token bucket)');
  msg('g', 'o', 'POST /orders');
  y += 16;
  const loopTop = y - 36;
  msg('o', 'i', 'reserve(producto, cant.)', { gap: 40 });
  msgs[msgs.length - 1].sub = 'timeout + retry + circuit breaker';
  msg('i', 'o', '200 { precio, reservado }', { dash: true, gap: 34 });
  frame('por ítem', loopTop, y - 6, C.accent);
  y += 14;
  msg('o', 'b', 'publish(order.created)', { sub: 'asíncrono', gap: 46 });
  msg('o', 'g', '201 CONFIRMED', { dash: true });
  msg('g', 'u', '201 + x-request-id', { dash: true, gap: 44 });
  msg('b', 'n', 'POST /webhook (evento)', { gap: 28 });
  self('n', 'envía correo (simulado)', { gap: 42 });
  y += 6;
  divider('Escenario alterno: servicio de inventario caído');
  const altTop = y + 8;
  y += 44;
  msg('u', 'g', 'POST /api/orders');
  msg('g', 'o', 'POST /orders');
  msg('o', 'i', 'reserve(...)  ✖ timeout / 503', { color: C.bad, gap: 42 });
  msgs[msgs.length - 1].sub = 'reintentos ×2 con backoff';
  self('o', 'breaker → OPEN (3 fallos)', { color: C.bad });
  msg('o', 'g', '503 inventory_unavailable', { dash: true, color: C.bad });
  msg('g', 'u', '503 (mensaje claro)', { dash: true, color: C.bad, gap: 30 });
  self('g', 'siguientes pedidos: 503 circuit_open sin llamar a Inventory', { color: C.bad, gap: 40 });
  frame('alt  [inventario no disponible]', altTop, y - 12, C.bad);
  const H = y + 14;

  // líneas de vida
  P.forEach((p) => {
    body += line(p.x, lifeStart, p.x, H - 8, { dash: true, color: C.line, width: 1 });
  });
  msgs.filter((m) => m.k === 'frame').forEach((f) => {
    body += rect(20, f.y1, W - 40, f.y2 - f.y1, { fill: 'none', stroke: f.color, r: 6, width: 1.2, dash: true });
    body += text(30, f.y1 + 14, f.label, { anchor: 'start', size: 11, fill: f.color, weight: 700 });
  });
  msgs.forEach((m) => {
    if (m.k === 'div') {
      body += line(20, m.y + 6, W - 20, m.y + 6, { color: C.accent, width: 1.2 });
      body += text(W / 2, m.y + 2, m.label, { weight: 700, size: 12, fill: C.accent, halo: true });
    }
    if (m.k === 'msg') {
      const x1 = X[m.from], x2 = X[m.to];
      const dir = x2 > x1 ? 1 : -1;
      body += line(x1 + dir * 4, m.y, x2 - dir * 4, m.y, { dash: m.dash, color: m.color, end: 'arr' });
      body += text((x1 + x2) / 2, m.y - 6, m.label, { size: 11.5, fill: m.color, halo: true });
      if (m.sub) body += text((x1 + x2) / 2, m.y + 14, m.sub, { size: 10, fill: C.muted, italic: true, halo: true });
    }
    if (m.k === 'self') {
      const x = X[m.at];
      body += poly([[x, m.y - 4], [x + 38, m.y - 4], [x + 38, m.y + 12], [x + 4, m.y + 12]], { color: m.color, end: 'arr' });
      const anchor = x > 560 ? 'end' : 'start';
      const tx = anchor === 'end' ? x - 8 : x + 46;
      body += text(tx, m.y + 5, m.label, { size: 11, fill: m.color, anchor, halo: true });
    }
  });
  // cabeceras
  P.forEach((p) => {
    body += rect(p.x - 52, top, 104, 42, { fill: C.accentSoft, stroke: C.accent, r: 8, width: 1.4 });
    body += text(p.x, top + (p.sub ? 18 : 26), p.name, { weight: 700, size: 12.5 });
    if (p.sub) body += text(p.x, top + 33, p.sub, { size: 10, fill: C.muted });
  });
  write('03-secuencia-crear-pedido.svg', svg(W, H, body));
}

/* ------------------------------------------------------------------ 4. Despliegue */
function deployment() {
  const W = 800, H = 520;
  const node3d = (x, y, w, h, title, stereo, { fill = C.panel, stroke = C.ink } = {}) => {
    const d = 10;
    return `
  <polygon points="${x},${y} ${x + d},${y - d} ${x + w + d},${y - d} ${x + w},${y}" fill="${C.soft}" stroke="${stroke}" stroke-width="1.3"/>
  <polygon points="${x + w},${y} ${x + w + d},${y - d} ${x + w + d},${y + h - d} ${x + w},${y + h}" fill="${C.soft}" stroke="${stroke}" stroke-width="1.3"/>
  ${rect(x, y, w, h, { fill, stroke, r: 0, width: 1.3 })}
  ${text(x + 12, y + 18, stereo, { anchor: 'start', size: 10.5, fill: C.muted, italic: true })}
  ${text(x + 12, y + 35, title, { anchor: 'start', weight: 700, size: 13.5 })}`;
  };
  const comp = (x, y, w, h, name, port, accent) => `
  ${rect(x, y, w, h, { fill: C.white, stroke: accent, r: 6, width: 1.6 })}
  ${rect(x - 7, y + 10, 14, 8, { fill: C.white, stroke: accent, r: 1, width: 1.2 })}
  ${rect(x - 7, y + 24, 14, 8, { fill: C.white, stroke: accent, r: 1, width: 1.2 })}
  ${text(x + w / 2 + 4, y + 30, name, { weight: 700, size: 11.5 })}
  ${text(x + w / 2 + 4, y + 47, port, { size: 11, family: MONO, fill: C.muted })}`;

  let b = '';
  // Navegador
  b += node3d(18, 162, 156, 96, 'Navegador', '«device»');
  b += text(96, 232, 'Chrome / Edge / móvil', { size: 10.5, fill: C.muted });
  b += text(96, 247, 'consola web (HTML/JS)', { size: 10.5, fill: C.muted });
  // Render
  b += node3d(236, 40, 548, 440, 'Render · Web Service', '«cloud / entorno de ejecución»', { fill: '#FBFDFF', stroke: C.accent });
  b += rect(252, 100, 516, 304, { fill: C.white, stroke: C.accent, r: 10, width: 1.4, dash: true });
  b += text(264, 120, '«container»  andesflow : Docker (node:22-alpine)', { anchor: 'start', weight: 600, size: 12 });
  b += rect(262, 134, 496, 150, { fill: C.panel, stroke: C.line, r: 8, width: 1.2 });
  b += text(274, 152, '«proceso»  start-all.js  (orquestador, 5 procesos Node)', { anchor: 'start', size: 11, fill: C.muted });
  const cw = 84, cy = 170, gapx = 12, cx0 = 278;
  const comps = [
    ['gateway', ':8080', C.violet], ['orders', ':4001', C.accent], ['inventory', ':4002', C.accent],
    ['notifications', ':4003', C.accent], ['broker', ':4004', C.violet],
  ];
  comps.forEach(([n, p, c], i) => { b += comp(cx0 + i * (cw + gapx) + 6, cy, cw, 66, n, p, c); });
  // bus interno
  const busY = 316;
  b += line(284, busY, 750, busY, { color: C.ink, width: 2.2 });
  comps.forEach((_, i) => { const x = cx0 + i * (cw + gapx) + 6 + cw / 2; b += line(x, cy + 66, x, busY, { color: C.ink, width: 1.4 }); });
  b += text(512, busY + 20, 'Red interna 127.0.0.1 · HTTP/JSON · x-request-id propagado', { size: 11, fill: C.muted, family: MONO });
  b += text(512, busY + 38, 'orders ➜ inventory (reservas)  ·  orders ➜ broker ➜ notifications (eventos)', { size: 11, fill: C.violet });
  b += text(512, busY + 56, 'Estado en memoria (prototipo) · evolución: PostgreSQL gestionado', { size: 10.5, fill: C.muted, italic: true });
  // repositorio + CI/CD
  b += node3d(18, 372, 156, 80, 'GitHub', '«repositorio»');
  b += text(96, 436, 'código + README', { size: 10.5, fill: C.muted });
  // flechas
  b += line(184, 210, 262 + 12, 203, { color: C.ink, width: 1.6, end: 'arr' });
  b += text(196, 190, 'HTTPS 443 ➜ :8080', { size: 11, fill: C.ink, weight: 600, halo: true });
  b += poly([[184, 414], [214, 414], [214, 300], [236, 300]], { color: C.violet, dash: true, end: 'arr' });
  b += text(112, 470, 'git push ➜ autoDeploy (render.yaml)', { size: 10.5, fill: C.violet, halo: true });
  // alterno docker compose
  b += text(510, 438, 'Variante: docker-compose.yml ➜ un contenedor por servicio', { size: 11, fill: C.muted, italic: true });
  b += text(510, 456, '(escalado y fallos independientes)', { size: 11, fill: C.muted, italic: true });
  write('04-despliegue.svg', svg(W, H, b));
}

useCases();
classes();
sequence();
deployment();
