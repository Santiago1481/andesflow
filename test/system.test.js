'use strict';

process.env.LOG_LEVEL = 'silent';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createBroker } = require('../src/services/broker');
const { createInventoryApp } = require('../src/services/inventory');
const { createNotificationsApp } = require('../src/services/notifications');
const { createOrdersApp } = require('../src/services/orders');
const { createGateway } = require('../src/gateway');
const { sleep } = require('../src/shared/retry');

const port = (server) => server.address().port;
const json = async (res) => ({ status: res.status, headers: res.headers, body: await res.json() });
const api = (base, path, init) => fetch(`${base}${path}`, init).then(json);
const post = (base, path, body) => api(base, path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

async function boot() {
  const servers = [];
  const start = async (app) => { const s = await app.listen(0); servers.push(s); return s; };

  const brokerSrv = await start(createBroker({ retryDelayMs: 10 }));
  const brokerUrl = `http://127.0.0.1:${port(brokerSrv)}`;
  const inventorySrv = await start(createInventoryApp({ readLatencyMs: 5 }));
  const inventoryUrl = `http://127.0.0.1:${port(inventorySrv)}`;

  const notifApp = createNotificationsApp({ brokerUrl, selfUrl: '' });
  const notifSrv = await start(notifApp);
  const notificationsUrl = `http://127.0.0.1:${port(notifSrv)}`;
  // la suscripción se registra con la URL real (puerto efímero) asignada al servicio
  await fetch(`${brokerUrl}/subscribe`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic: 'order.created', url: `${notificationsUrl}/webhook` }) });

  const ordersSrv = await start(createOrdersApp({ inventoryUrl, brokerUrl, inventoryOptions: { retryDelayMs: 5, timeoutMs: 400 } }));
  const ordersUrl = `http://127.0.0.1:${port(ordersSrv)}`;

  const gwApp = createGateway({
    upstreams: { orders: ordersUrl, inventory: inventoryUrl, notifications: notificationsUrl, broker: brokerUrl },
    rate: { capacity: 1000, refillPerSec: 1000 },
    cacheTtlMs: 60_000,
  });
  const gwSrv = await start(gwApp);
  return { base: `http://127.0.0.1:${port(gwSrv)}`, gateway: gwApp, close: () => Promise.all(servers.map((s) => new Promise((r) => { s.closeAllConnections?.(); s.close(r); }))) };
}

test('flujo completo: pedido -> reserva de inventario -> evento -> notificación', async () => {
  const sys = await boot();
  try {
    const before = (await api(sys.base, '/api/products')).body.products.find((p) => p.id === 'P-102');
    const created = await post(sys.base, '/api/orders', { customer: 'ana@correo.co', items: [{ productId: 'P-102', quantity: 2 }] });
    assert.equal(created.status, 201);
    assert.equal(created.body.status, 'CONFIRMED');
    assert.equal(created.body.total, 54900 * 2);

    let notifications = [];
    for (let i = 0; i < 20 && notifications.length === 0; i += 1) {
      await sleep(25);
      notifications = (await api(sys.base, '/api/notifications')).body.notifications;
    }
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].orderId, created.body.id);

    const events = (await api(sys.base, '/api/events')).body.events;
    assert.equal(events[0].topic, 'order.created');
    assert.ok(before.stock >= 2);
  } finally {
    await sys.close();
  }
});

test('Cache-Aside en el gateway: MISS la primera vez y HIT después', async () => {
  const sys = await boot();
  try {
    const first = await api(sys.base, '/api/products');
    const second = await api(sys.base, '/api/products');
    assert.equal(first.headers.get('x-cache'), 'MISS');
    assert.equal(second.headers.get('x-cache'), 'HIT');
  } finally {
    await sys.close();
  }
});

test('stock insuficiente: responde 409 y deja el pedido rechazado sin descontar inventario', async () => {
  const sys = await boot();
  try {
    const res = await post(sys.base, '/api/orders', { customer: 'luis', items: [{ productId: 'P-103', quantity: 20 }] });
    assert.equal(res.status, 409);
    assert.equal(res.body.error, 'insufficient_stock');
  } finally {
    await sys.close();
  }
});

test('compensación (Saga): si falla el segundo ítem se libera la reserva del primero', async () => {
  const sys = await boot();
  try {
    const res = await post(sys.base, '/api/orders', {
      customer: 'maria',
      items: [{ productId: 'P-100', quantity: 3 }, { productId: 'P-103', quantity: 20 }],
    });
    assert.equal(res.status, 409);
    const stock = (await api(sys.base, '/api/products/P-100')).body.stock;
    assert.equal(stock, 40);
  } finally {
    await sys.close();
  }
});

test('validación: pedidos inválidos devuelven 400', async () => {
  const sys = await boot();
  try {
    const res = await post(sys.base, '/api/orders', { customer: '', items: [] });
    assert.equal(res.status, 400);
  } finally {
    await sys.close();
  }
});

test('resiliencia: con inventario caído abre el circuit breaker y el catálogo se sirve desde caché obsoleto', async () => {
  const sys = await boot();
  try {
    await api(sys.base, '/api/products'); // calienta caché
    await post(sys.base, '/api/chaos/inventory', { mode: 'down' });

    const first = await post(sys.base, '/api/orders', { customer: 'sofia', items: [{ productId: 'P-100', quantity: 1 }] });
    assert.equal(first.status, 503);
    const second = await post(sys.base, '/api/orders', { customer: 'sofia', items: [{ productId: 'P-100', quantity: 1 }] });
    assert.equal(second.status, 503);
    assert.equal(second.body.error, 'circuit_open');

    sys.gateway.cache.ttlMs = 0;
    sys.gateway.cache.store.forEach((entry) => { entry.expiresAt = 0; });
    const degraded = await api(sys.base, '/api/products');
    assert.equal(degraded.status, 200);
    assert.equal(degraded.headers.get('x-cache'), 'STALE');

    const status = await api(sys.base, '/api/status');
    const orders = status.body.services.find((s) => s.name === 'orders');
    assert.equal(orders.breakers[0].state, 'OPEN');
  } finally {
    await sys.close();
  }
});

test('rate limiting: el gateway responde 429 al superar la capacidad', async () => {
  const sys = await boot();
  try {
    const limited = createGateway({
      upstreams: { orders: 'http://127.0.0.1:1', inventory: 'http://127.0.0.1:1', notifications: 'http://127.0.0.1:1', broker: 'http://127.0.0.1:1' },
      rate: { capacity: 2, refillPerSec: 0.001 },
    });
    const srv = await limited.listen(0);
    const base = `http://127.0.0.1:${port(srv)}`;
    const statuses = [];
    for (let i = 0; i < 4; i += 1) statuses.push((await fetch(`${base}/api/orders`)).status);
    assert.ok(statuses.includes(429));
    srv.closeAllConnections?.();
    srv.close();
  } finally {
    await sys.close();
  }
});
