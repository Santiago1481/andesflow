'use strict';

/**
 * Orquestador de proceso único para despliegues simples en la nube (Render, Railway, Fly.io).
 * Lanza cada microservicio como proceso independiente; solo el gateway se expone al exterior ($PORT).
 * Para aislamiento completo por contenedor se usa docker-compose.yml.
 */
const { spawn } = require('node:child_process');
const path = require('node:path');
const { loadConfig } = require('./shared/config');

const { ports } = loadConfig();
const internalUrls = {
  ORDERS_URL: `http://127.0.0.1:${ports.orders}`,
  INVENTORY_URL: `http://127.0.0.1:${ports.inventory}`,
  NOTIFICATIONS_URL: `http://127.0.0.1:${ports.notifications}`,
  BROKER_URL: `http://127.0.0.1:${ports.broker}`,
};

const PROCESSES = [
  { name: 'broker', file: 'services/broker/index.js' },
  { name: 'inventory', file: 'services/inventory/index.js' },
  { name: 'notifications', file: 'services/notifications/index.js' },
  { name: 'orders', file: 'services/orders/index.js' },
  { name: 'gateway', file: 'gateway/index.js' },
];

const children = PROCESSES.map(({ name, file }) => {
  const child = spawn(process.execPath, [path.join(__dirname, file)], {
    env: { ...process.env, ...internalUrls },
    stdio: 'inherit',
  });
  child.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`[${name}] terminó con código ${code}; cerrando todo`);
      shutdown(1);
    }
  });
  return child;
});

let shuttingDown = false;
function shutdown(code = 0) {
  shuttingDown = true;
  children.forEach((c) => c.kill());
  setTimeout(() => process.exit(code), 300);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
