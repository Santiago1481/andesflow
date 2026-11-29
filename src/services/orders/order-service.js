'use strict';

const { randomBytes } = require('node:crypto');
const { HttpError } = require('../../shared/http');
const { CircuitOpenError } = require('../../shared/circuit-breaker');

const STATUS = Object.freeze({ CONFIRMED: 'CONFIRMED', REJECTED: 'REJECTED' });

class Order {
  constructor({ id, customer, items }) {
    this.id = id;
    this.customer = customer;
    this.items = items;
    this.total = 0;
    this.status = STATUS.CONFIRMED;
    this.reason = null;
    this.createdAt = new Date().toISOString();
  }

  /** Patrón Factory Method: centraliza la validación y creación del agregado Order. */
  static create({ customer, items }) {
    if (typeof customer !== 'string' || !customer.trim()) throw new HttpError(400, 'customer es obligatorio', 'invalid_order');
    if (!Array.isArray(items) || items.length === 0) throw new HttpError(400, 'items debe tener al menos un elemento', 'invalid_order');
    for (const item of items) {
      if (!item || typeof item.productId !== 'string' || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20) {
        throw new HttpError(400, 'Cada item requiere productId y quantity entera entre 1 y 20', 'invalid_order');
      }
    }
    const id = `ORD-${randomBytes(3).toString('hex').toUpperCase()}`;
    return new Order({ id, customer: customer.trim(), items: items.map(({ productId, quantity }) => ({ productId, quantity })) });
  }

  confirm(total) {
    this.total = total;
    this.status = STATUS.CONFIRMED;
  }

  reject(reason) {
    this.status = STATUS.REJECTED;
    this.reason = reason;
  }
}

/**
 * Caso de uso "Crear pedido" con compensación estilo Saga:
 * si una reserva falla, se liberan las anteriores y el pedido queda RECHAZADO.
 * El evento order.created se publica de forma asíncrona (no bloquea ni falla el pedido).
 */
class OrderService {
  constructor({ repository, inventory, publisher, log }) {
    this.repository = repository;
    this.inventory = inventory;
    this.publisher = publisher;
    this.log = log;
  }

  async createOrder(input, requestId) {
    const order = Order.create(input);
    const reserved = [];
    let total = 0;
    try {
      for (const item of order.items) {
        const res = await this.inventory.reserve(item.productId, item.quantity, order.id, requestId);
        if (!res.ok) throw new HttpError(res.status, (res.data && res.data.message) || 'Reserva rechazada', (res.data && res.data.error) || 'reservation_rejected');
        reserved.push(item);
        total += res.data.product.price * item.quantity;
      }
    } catch (err) {
      await Promise.all(reserved.map((item) => this.inventory.release(item.productId, order.id, requestId).catch(() => {})));
      const unavailable = !(err instanceof HttpError);
      const reason = err instanceof CircuitOpenError ? 'Inventario temporalmente no disponible (circuito abierto)' : err.message;
      order.reject(reason);
      await this.repository.save(order);
      this.log.warn('order_rejected', { orderId: order.id, reason });
      if (unavailable) {
        const code = err instanceof CircuitOpenError ? 'circuit_open' : 'inventory_unavailable';
        throw new HttpError(503, reason, code);
      }
      throw err;
    }

    order.confirm(total);
    await this.repository.save(order);
    this.publisher.publish('order.created', { orderId: order.id, customer: order.customer, total: order.total, items: order.items }, requestId);
    this.log.info('order_confirmed', { orderId: order.id, total });
    return order;
  }

  list() {
    return this.repository.findAll();
  }

  async get(id) {
    const order = await this.repository.findById(id);
    if (!order) throw new HttpError(404, `Pedido ${id} no existe`, 'order_not_found');
    return order;
  }
}

module.exports = { Order, OrderService, STATUS };
