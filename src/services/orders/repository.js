'use strict';

/**
 * Patrón Repository: el dominio depende de esta interfaz y no del mecanismo de persistencia.
 * En el prototipo se usa memoria; en producción se reemplaza por PostgreSQL sin tocar OrderService.
 */
class OrderRepository {
  async save() { throw new Error('No implementado'); }
  async findById() { throw new Error('No implementado'); }
  async findAll() { throw new Error('No implementado'); }
}

class InMemoryOrderRepository extends OrderRepository {
  constructor() {
    super();
    this.orders = new Map();
  }
  async save(order) {
    this.orders.set(order.id, order);
    return order;
  }
  async findById(id) {
    return this.orders.get(id);
  }
  async findAll() {
    return [...this.orders.values()].reverse();
  }
}

module.exports = { OrderRepository, InMemoryOrderRepository };
