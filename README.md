# AndesFlow

**Arquitectura de microservicios en la nube para una plataforma de pedidos resiliente y escalable.**
Proyecto de la *Unidad 1 · Actividad 2 — Orquestando Códigos: La Sinfonía de los Sistemas*, curso **Arquitectura de Software** (Ingeniería de Software, 8.º semestre).

![Consola de AndesFlow con el circuit breaker abierto](docs/img/consola.png)

> *La captura muestra el sistema con el servicio de Inventario caído: el circuit breaker está en `OPEN`, los pedidos se rechazan al instante y el catálogo sigue disponible con el último dato conocido (`CACHE STALE`).*

## El problema

AndesTech Retail S.A.S. (empresa ficticia) vende hardware IoT en línea sobre un monolito. En campañas como el Black Friday el tráfico se multiplica por diez y un fallo en inventario tumba toda la tienda. AndesFlow propone una arquitectura que **aísla los fallos, escala por partes y se puede observar y probar**.

## Arquitectura

```mermaid
flowchart LR
    C[Cliente / consola web] --> G[API Gateway :8080]
    G --> O[Orders :4001]
    G --> I[Inventory :4002]
    O -- reserve / release --> I
    O -. order.created .-> B[Broker :4004]
    B -. webhook .-> N[Notifications :4003]
    G -. health .-> O & I & N & B
```

| Servicio | Responsabilidad | Patrones |
|---|---|---|
| **Gateway** | Entrada única, consola web, salud agregada | API Gateway, Rate Limiting, Circuit Breaker, Cache-Aside (con *stale-on-error*), Health Endpoint Monitoring |
| **Orders** | Ciclo de vida del pedido | Repository, Factory Method, Saga (compensación), Retry + Timeout, Circuit Breaker |
| **Inventory** | Catálogo, stock y reservas idempotentes | Idempotencia por `orderId` |
| **Broker** | Distribución de eventos | Publish/Subscribe, Retry, Dead Letter Queue |
| **Notifications** | Reacciona a `order.created` | Consumidor de eventos |

Cero dependencias externas: solo Node.js estándar.

## Inicio rápido

Requisitos: **Node.js 20 o superior** (no hay `npm install`, no hay dependencias).

```bash
npm start        # levanta los 5 procesos; consola en http://localhost:8080
npm test         # 15 pruebas automatizadas (node:test)
npm run load     # prueba de carga: muestra caché y rate limiting (429)
```

### Con Docker

```bash
docker build -t andesflow . && docker run -p 8080:8080 andesflow   # un contenedor, 5 procesos
docker compose up --build                                         # un contenedor por servicio
```

### Despliegue en la nube (Render)

1. Sube este repositorio a GitHub.
2. En [Render](https://render.com): **New → Blueprint** y selecciona el repositorio (`render.yaml` ya está configurado).
3. Render construye la imagen, expone el gateway en `$PORT` y usa `/health` como verificación. Cada `git push` redespliega automáticamente.

Funciona igual en Railway, Fly.io o Cloud Run: la configuración se inyecta por variables de entorno (12-factor).

## Demostración de resiliencia (5 minutos)

1. **Camino feliz:** crea un pedido en la consola → baja el stock, aparece el evento y la notificación.
2. **Caché:** el catálogo alterna entre `CACHE MISS` y `CACHE HIT` (TTL de 5 s).
3. **Falla:** en la tarjeta *Inventario* pulsa **Caído** y crea un pedido: falla tras los reintentos y el breaker pasa a `OPEN`.
4. **Fail-fast:** el siguiente pedido se rechaza al instante (`circuit_open`) y el catálogo sigue visible (`STALE`).
5. **Recuperación:** pulsa **Normal**; tras ~6 s el breaker pasa a `HALF_OPEN` y luego a `CLOSED`.
6. **Carga:** `npm run load` → ~100 solicitudes atendidas, el resto responde `429`.

## API (vía gateway)

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/products` | Catálogo con stock (caché 5 s, cabecera `X-Cache`) |
| `POST` | `/api/orders` | Crea un pedido `{ customer, items: [{ productId, quantity }] }` |
| `GET` | `/api/orders` · `/api/orders/:id` | Lista / detalle de pedidos |
| `GET` | `/api/notifications` | Notificaciones generadas |
| `GET` | `/api/events` · `/api/dead-letters` | Eventos publicados y mensajes fallidos |
| `GET` | `/api/status` | Salud de servicios, estado de breakers y métricas |
| `POST` | `/api/chaos/:service` | Inyecta fallos `{ "mode": "ok" \| "slow" \| "down" }` |
| `GET` | `/health` | Verificación de salud del gateway |

Cada petición lleva un `x-request-id` que se propaga entre servicios y aparece en los logs JSON.

## Resultados medidos

Entorno: Windows 11, Node.js 26, todo en local.

| Medición | Resultado |
|---|---|
| Catálogo desde caché | mediana 1,9 ms · p95 3,8 ms |
| Catálogo sin caché (primera consulta) | ~300 ms |
| Primer pedido con Inventory caído (3 intentos) | 239 ms |
| Pedidos siguientes (circuito abierto) | 4,2 ms |
| Prueba de carga (400 solicitudes simultáneas) | 101 atendidas · 299 `429` · 0,54 s |
| Pruebas automatizadas | 15 / 15 |

## Estructura

```
src/
  gateway/            API Gateway + consola web (public/)
  services/
    orders/           OrderService, Repository, InventoryClient
    inventory/        catálogo, stock y reservas idempotentes
    notifications/    consumidor de eventos
    broker/           Pub/Sub + Dead Letter Queue
  shared/             circuit-breaker, retry, cache, rate-limiter, http, config, logger
  start-all.js        orquestador de procesos para la nube
test/                 patrones (unitarias) + sistema completo (integración)
docs/                 diagramas UML, informe y presentación
```

## Documentación

- **Informe técnico (PDF):** [`docs/entregables/Informe_Tecnico_AndesFlow.pdf`](docs/entregables/Informe_Tecnico_AndesFlow.pdf)
- **Presentación:** [`docs/entregables/Presentacion_AndesFlow.pdf`](docs/entregables/Presentacion_AndesFlow.pdf) (versión navegable: `Presentacion_AndesFlow.html`)
- **Diagramas UML (SVG):** [`docs/diagrams/`](docs/diagrams/) — casos de uso, clases, secuencia y despliegue

Los diagramas y los PDF se regeneran con:

```bash
node docs/diagrams/build-diagrams.js   # diagramas UML (SVG)
node docs/build.js                     # informe y presentación (requiere Chrome o Edge)
```

## Limitaciones y evolución

Los datos y el broker viven en memoria (se pierden al reiniciar) y no hay autenticación. La evolución natural es PostgreSQL por servicio mediante la abstracción `OrderRepository`, un broker durable, OAuth 2.0 / JWT en el gateway y un almacén compartido (Redis) para caché y límite de tasa al escalar el gateway.

## Autor

**Santiago Chaparro Riaño** · Ingeniería de Software, 8.º semestre · Licencia [MIT](LICENSE)
