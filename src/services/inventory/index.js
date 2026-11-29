'use strict';

const { App, HttpError, reply, sleep } = require('../../shared/http');
const { loadConfig } = require('../../shared/config');

class Product {
  constructor({ id, name, price, stock }) {
    this.id = id;
    this.name = name;
    this.price = price;
    this.stock = stock;
  }
  toJSON() {
    return { id: this.id, name: this.name, price: this.price, stock: this.stock };
  }
}

/** Dominio del inventario: reservas idempotentes por pedido y compensación (release). */
class InventoryService {
  constructor(seed) {
    this.products = new Map(seed.map((p) => [p.id, new Product(p)]));
    this.reservations = new Map(); // `${orderId}:${productId}` -> quantity
  }

  list() {
    return [...this.products.values()].map((p) => p.toJSON());
  }

  get(id) {
    const product = this.products.get(id);
    if (!product) throw new HttpError(404, `Producto ${id} no existe`, 'product_not_found');
    return product;
  }

  reserve(productId, quantity, orderId) {
    const product = this.get(productId);
    const key = `${orderId}:${productId}`;
    if (this.reservations.has(key)) return { product: product.toJSON(), reserved: this.reservations.get(key), idempotent: true };
    if (!Number.isInteger(quantity) || quantity < 1) throw new HttpError(400, 'quantity inválida', 'invalid_quantity');
    if (product.stock < quantity) {
      throw new HttpError(409, `Stock insuficiente de ${product.name} (disponible: ${product.stock})`, 'insufficient_stock');
    }
    product.stock -= quantity;
    this.reservations.set(key, quantity);
    return { product: product.toJSON(), reserved: quantity, idempotent: false };
  }

  release(productId, orderId) {
    const product = this.get(productId);
    const key = `${orderId}:${productId}`;
    const quantity = this.reservations.get(key);
    if (!quantity) return { released: 0 };
    product.stock += quantity;
    this.reservations.delete(key);
    return { released: quantity };
  }
}

const SEED = [
  { id: 'P-100', name: 'Sensor IoT de temperatura', price: 89900, stock: 40 },
  { id: 'P-101', name: 'Gateway LoRa 868 MHz', price: 459000, stock: 12 },
  { id: 'P-102', name: 'Microcontrolador ESP32-S3', price: 54900, stock: 85 },
  { id: 'P-103', name: 'Cámara térmica USB-C', price: 1290000, stock: 5 },
  { id: 'P-104', name: 'Batería solar 20 000 mAh', price: 179900, stock: 25 },
  { id: 'P-105', name: 'Switch PoE de 8 puertos', price: 389000, stock: 18 },
];

function createInventoryApp({ readLatencyMs = 120 } = {}) {
  const app = new App('inventory');
  const inventory = new InventoryService(SEED);

  app.get('/products', async () => {
    await sleep(readLatencyMs); // simula consulta costosa: hace visible el beneficio del caché
    return { products: inventory.list() };
  });
  app.get('/products/:id', async ({ params }) => {
    await sleep(readLatencyMs);
    return inventory.get(params.id).toJSON();
  });
  app.post('/products/:id/reserve', ({ params, body }) => {
    if (!body || !body.orderId) throw new HttpError(400, 'orderId es obligatorio', 'invalid_request');
    return reply(200, inventory.reserve(params.id, body.quantity, body.orderId));
  });
  app.post('/products/:id/release', ({ params, body }) => {
    if (!body || !body.orderId) throw new HttpError(400, 'orderId es obligatorio', 'invalid_request');
    return inventory.release(params.id, body.orderId);
  });
  app.healthExtras = () => ({ products: inventory.products.size });
  app.inventory = inventory;
  return app;
}

module.exports = { createInventoryApp, InventoryService, Product };

if (require.main === module) {
  const { ports } = loadConfig();
  createInventoryApp()
    .listen(ports.inventory)
    .then(() => console.log(`inventory escuchando en :${ports.inventory}`));
}
