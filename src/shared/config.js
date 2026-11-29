'use strict';

/** Configuración 12-factor: todo se resuelve por variables de entorno con valores por defecto locales. */
function loadConfig(env = process.env) {
  const ports = {
    gateway: Number(env.PORT || env.GATEWAY_PORT || 8080),
    orders: Number(env.ORDERS_PORT || 4001),
    inventory: Number(env.INVENTORY_PORT || 4002),
    notifications: Number(env.NOTIFICATIONS_PORT || 4003),
    broker: Number(env.BROKER_PORT || 4004),
  };
  const urls = {
    orders: env.ORDERS_URL || `http://127.0.0.1:${ports.orders}`,
    inventory: env.INVENTORY_URL || `http://127.0.0.1:${ports.inventory}`,
    notifications: env.NOTIFICATIONS_URL || `http://127.0.0.1:${ports.notifications}`,
    broker: env.BROKER_URL || `http://127.0.0.1:${ports.broker}`,
  };
  return { ports, urls };
}

module.exports = { loadConfig };
