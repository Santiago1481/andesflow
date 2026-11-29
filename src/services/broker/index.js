'use strict';

const { App, HttpError, reply } = require('../../shared/http');
const { request } = require('../../shared/client');
const { retry } = require('../../shared/retry');
const { loadConfig } = require('../../shared/config');

/**
 * Broker de eventos (Publish/Subscribe + Dead Letter Queue).
 * Los productores publican sin conocer a los consumidores (desacoplamiento).
 * La entrega a cada suscriptor se reintenta; si agota los intentos va a la cola de mensajes fallidos.
 */
function createBroker({ deliveryRetries = 3, retryDelayMs = 150 } = {}) {
  const app = new App('broker');
  const subscriptions = new Map(); // topic -> Set(url)
  const events = [];
  const deadLetters = [];
  let sequence = 0;

  async function deliver(event) {
    const targets = [...(subscriptions.get(event.topic) || [])];
    await Promise.all(
      targets.map(async (url) => {
        try {
          await retry(
            async () => {
              const res = await request('POST', url, { body: event, timeoutMs: 1500 });
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
            },
            { retries: deliveryRetries, baseDelayMs: retryDelayMs },
          );
          event.deliveries.push({ url, ok: true });
        } catch (err) {
          event.deliveries.push({ url, ok: false });
          deadLetters.unshift({ eventId: event.id, topic: event.topic, url, reason: err.message, at: new Date().toISOString() });
          if (deadLetters.length > 50) deadLetters.pop();
          app.log.warn('dead_letter', { eventId: event.id, url, reason: err.message });
        }
      }),
    );
  }

  app.post('/subscribe', ({ body }) => {
    if (!body || typeof body.topic !== 'string' || typeof body.url !== 'string') {
      throw new HttpError(400, 'Se requiere topic y url', 'invalid_subscription');
    }
    if (!subscriptions.has(body.topic)) subscriptions.set(body.topic, new Set());
    subscriptions.get(body.topic).add(body.url);
    app.log.info('subscribed', { topic: body.topic, url: body.url });
    return reply(201, { subscribed: true, topic: body.topic });
  });

  app.post('/publish', ({ body, id }) => {
    if (!body || typeof body.topic !== 'string') throw new HttpError(400, 'Se requiere topic', 'invalid_event');
    sequence += 1;
    const event = {
      id: `evt-${sequence}`,
      topic: body.topic,
      payload: body.payload,
      at: new Date().toISOString(),
      requestId: id,
      deliveries: [],
    };
    events.unshift(event);
    if (events.length > 100) events.pop();
    deliver(event); // asíncrono: el productor no espera a los consumidores
    return reply(202, { eventId: event.id });
  });

  app.get('/events', () => ({ events: events.slice(0, 30) }));
  app.get('/dead-letters', () => ({ deadLetters }));
  app.healthExtras = () => ({
    topics: [...subscriptions.keys()],
    published: sequence,
    deadLetters: deadLetters.length,
  });
  return app;
}

module.exports = { createBroker };

if (require.main === module) {
  const { ports } = loadConfig();
  createBroker()
    .listen(ports.broker)
    .then(() => console.log(`broker escuchando en :${ports.broker}`));
}
