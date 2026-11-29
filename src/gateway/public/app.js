'use strict';

/* Consola web de AndesFlow: consume únicamente el API Gateway (/api/*). Sin dependencias. */

const $ = (id) => document.getElementById(id);
const money = (n) => `$${Number(n).toLocaleString('es-CO')}`;

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  for (const child of children) node.append(child);
  return node;
}

async function call(path, init) {
  const res = await fetch(path, init);
  let body = null;
  try { body = await res.json(); } catch { /* sin cuerpo */ }
  return { ok: res.ok, status: res.status, body, cache: res.headers.get('x-cache') };
}

let chaosModes = {};
const LABELS = { orders: 'Pedidos', inventory: 'Inventario', notifications: 'Notificaciones', broker: 'Broker de eventos' };

function renderStatus(data) {
  const { gateway, services } = data;
  const cache = gateway.cache;
  $('metrics').replaceChildren(
    ...[
      [`${Math.round(cache.hitRatio * 100)}%`, 'Aciertos de caché'],
      [String(cache.staleServed), 'Respuestas stale'],
      [String(gateway.rateLimited), 'Limitadas (429)'],
      [`${gateway.uptimeSec}s`, 'Uptime gateway'],
    ].map(([value, label]) => el('div', { class: 'metric' }, el('b', {}, value), el('span', {}, label))),
  );

  $('services').replaceChildren(
    ...services.map((svc) => {
      const mode = svc.chaos || chaosModes[svc.name] || 'ok';
      const breakers = svc.breakers || [];
      const rows = [
        ['estado', svc.status],
        ['latencia', svc.latencyMs == null ? '—' : `${svc.latencyMs} ms`],
        ['breaker (gateway)', svc.gatewayBreaker.state],
      ];
      breakers.forEach((b) => rows.push([`breaker → ${b.name}`, b.state]));
      const kv = el('div', { class: 'kv' });
      rows.forEach(([k, v]) => {
        kv.append(el('span', {}, k), el('b', { class: `cb-${v}` }, v));
      });
      const controls = el('div', { class: 'chaos' });
      [['ok', 'Normal'], ['slow', 'Lento'], ['down', 'Caído']].forEach(([m, label]) => {
        controls.append(el('button', { type: 'button', class: mode === m ? 'active' : '', onclick: () => setChaos(svc.name, m) }, label));
      });
      return el('article', { class: 'svc' }, el('header', {}, el('span', { class: `dot ${svc.status}` }), el('h3', {}, LABELS[svc.name] || svc.name)), kv, controls);
    }),
  );
}

async function setChaos(service, mode) {
  chaosModes[service] = mode;
  await call(`/api/chaos/${service}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode }) });
  refresh();
}

let productList = [];
async function loadProducts() {
  const started = performance.now();
  const res = await call('/api/products');
  const ms = Math.round(performance.now() - started);
  const badge = $('cacheBadge');
  if (res.ok) {
    productList = res.body.products;
    $('products').replaceChildren(...productList.map((p) => el('tr', {}, el('td', {}, p.name), el('td', { class: 'num' }, money(p.price)), el('td', { class: 'num' }, String(p.stock)))));
    const select = $('productSelect');
    const current = select.value;
    select.replaceChildren(...productList.map((p) => el('option', { value: p.id }, `${p.name} — ${money(p.price)}`)));
    if (current) select.value = current;
  }
  badge.textContent = res.cache ? `CACHE ${res.cache}` : res.ok ? '—' : `ERROR ${res.status}`;
  badge.className = `badge ${res.cache || ''}`;
  $('latency').textContent = res.ok
    ? `Última consulta: ${ms} ms. ${res.cache === 'STALE' ? 'Servicio de inventario caído: se sirve el último dato conocido (degradación elegante).' : ''}`
    : `No se pudo consultar el catálogo: ${res.body && res.body.message ? res.body.message : res.status}`;
}

async function loadOrders() {
  const res = await call('/api/orders');
  if (!res.ok) return;
  const orders = res.body.orders.slice(0, 8);
  $('orders').replaceChildren(
    ...(orders.length
      ? orders.map((o) => el('tr', {}, el('td', { class: 'mono' }, o.id), el('td', {}, el('span', { class: `pill ${o.status}`, title: o.reason || '' }, o.status)), el('td', { class: 'num' }, o.status === 'CONFIRMED' ? money(o.total) : '—')))
      : [el('tr', {}, el('td', { colspan: '3', class: 'empty' }, 'Aún no hay pedidos'))]),
  );
}

async function loadFeeds() {
  const [events, dead, notifications] = await Promise.all([call('/api/events'), call('/api/dead-letters'), call('/api/notifications')]);
  const feed = [];
  if (dead.ok) dead.body.deadLetters.slice(0, 3).forEach((d) => feed.push(el('li', {}, el('b', {}, d.eventId), ' ', el('span', { class: 'bad' }, 'dead-letter'), ` · ${d.reason}`)));
  if (events.ok) {
    events.body.events.slice(0, 8).forEach((e) => {
      const delivered = e.deliveries.length ? e.deliveries.every((d) => d.ok) : null;
      const mark = delivered === null ? 'en cola…' : delivered ? 'entregado' : 'falló';
      feed.push(el('li', {}, el('b', {}, e.id), ` ${e.topic} · `, el('span', { class: delivered === false ? 'bad' : 'good' }, mark)));
    });
  }
  $('events').replaceChildren(...(feed.length ? feed : [el('li', { class: 'empty' }, 'Sin eventos todavía')]));
  $('notifications').replaceChildren(
    ...(notifications.ok && notifications.body.notifications.length
      ? notifications.body.notifications.slice(0, 8).map((n) => el('li', {}, el('b', {}, n.orderId), ` → ${n.message}`))
      : [el('li', { class: 'empty' }, 'Sin notificaciones todavía')]),
  );
}

async function refreshStatus() {
  const res = await call('/api/status');
  if (res.ok) renderStatus(res.body);
}

function refresh() {
  refreshStatus();
  loadProducts();
  loadOrders();
  loadFeeds();
}

$('orderForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const result = $('orderResult');
  result.className = 'result';
  result.textContent = 'Procesando…';
  const res = await call('/api/orders', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ customer: $('customer').value, items: [{ productId: $('productSelect').value, quantity: Number($('quantity').value) }] }),
  });
  if (res.ok) {
    result.className = 'result ok';
    result.textContent = `✔ ${res.body.id} confirmado · ${money(res.body.total)}`;
  } else {
    result.className = 'result err';
    result.textContent = `✖ ${res.status} ${res.body && res.body.error ? res.body.error : ''}: ${res.body && res.body.message ? res.body.message : 'error'}`;
  }
  refresh();
});

refresh();
setInterval(refresh, 2000);
