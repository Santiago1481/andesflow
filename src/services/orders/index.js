'use strict';

const { App, reply } = require('../../shared/http');
const { request } = require('../../shared/client');
const { loadConfig } = require('../../shared/config');
const { InMemoryOrderRepository } = require('./repository');
const { InventoryClient } = require('./inventory-client');
const { OrderService } = require('./order-service');

/** Publicador de eventos: "fire and forget" hacia el broker; un fallo no revierte el pedido. */
class EventPublisher {
  constructor({ brokerUrl, log }) {
    this.brokerUrl = brokerUrl;
    this.log = log;
  }
  publish(topic, payload, requestId) {
    request('POST', `${this.brokerUrl}/publish`, {
      body: { topic, payload },
      headers: requestId ? { 'x-request-id': requestId } : {},
      timeoutMs: 1000,
    }).catch((err) => this.log.warn('publish_failed', { topic, error: err.message }));
  }
}

function createOrdersApp({ inventoryUrl, brokerUrl, inventoryOptions = {} }) {
  const app = new App('orders');
  const inventory = new InventoryClient({ baseUrl: inventoryUrl, ...inventoryOptions });
  const service = new OrderService({
    repository: new InMemoryOrderRepository(),
    inventory,
    publisher: new EventPublisher({ brokerUrl, log: app.log }),
    log: app.log,
  });

  app.post('/orders', async ({ body, id }) => reply(201, await service.createOrder(body, id)));
  app.get('/orders', async () => ({ orders: await service.list() }));
  app.get('/orders/:id', ({ params }) => service.get(params.id));
  app.healthExtras = () => ({ breakers: [inventory.breaker.snapshot()] });
  return app;
}

module.exports = { createOrdersApp, EventPublisher };

if (require.main === module) {
  const { ports, urls } = loadConfig();
  createOrdersApp({ inventoryUrl: urls.inventory, brokerUrl: urls.broker })
    .listen(ports.orders)
    .then(() => console.log(`orders escuchando en :${ports.orders}`));
}
