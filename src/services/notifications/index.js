'use strict';

const { App, reply } = require('../../shared/http');
const { request } = require('../../shared/client');
const { retry } = require('../../shared/retry');
const { loadConfig } = require('../../shared/config');

/**
 * Servicio de notificaciones: consumidor de eventos (Event-Driven Architecture).
 * Se suscribe al tópico "order.created" del broker y genera notificaciones por correo (simuladas).
 */
function createNotificationsApp({ brokerUrl, selfUrl } = {}) {
  const app = new App('notifications');
  const notifications = [];
  let counter = 0;

  app.post('/webhook', ({ body }) => {
    const event = body || {};
    if (event.topic === 'order.created' && event.payload) {
      counter += 1;
      const { orderId, customer, total } = event.payload;
      notifications.unshift({
        id: `ntf-${counter}`,
        channel: 'email',
        orderId,
        to: customer,
        message: `Hola ${customer}, recibimos tu pedido ${orderId} por $${Number(total).toLocaleString('es-CO')} COP.`,
        eventId: event.id,
        at: new Date().toISOString(),
      });
      if (notifications.length > 100) notifications.pop();
    }
    return reply(200, { ok: true });
  });

  app.get('/notifications', () => ({ notifications: notifications.slice(0, 30) }));
  app.healthExtras = () => ({ sent: counter });

  /** Registro de la suscripción con reintentos: tolera que el broker arranque después. */
  app.subscribe = async () => {
    await retry(
      async () => {
        const res = await request('POST', `${brokerUrl}/subscribe`, {
          body: { topic: 'order.created', url: `${selfUrl}/webhook` },
          timeoutMs: 1000,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      },
      { retries: 30, baseDelayMs: 300, factor: 1, jitter: false },
    );
  };
  return app;
}

module.exports = { createNotificationsApp };

if (require.main === module) {
  const { ports, urls } = loadConfig();
  const selfUrl = process.env.NOTIFICATIONS_SELF_URL || urls.notifications;
  const app = createNotificationsApp({ brokerUrl: urls.broker, selfUrl });
  app.listen(ports.notifications).then(() => {
    console.log(`notifications escuchando en :${ports.notifications}`);
    app.subscribe().catch((err) => console.error('no se pudo suscribir al broker', err.message));
  });
}
