'use strict';

/**
 * Prueba de carga ligera para demostrar Cache-Aside y Rate Limiting.
 * Uso: node scripts/load.js [urlBase] [numeroDeSolicitudes]
 */
const base = process.argv[2] || 'http://localhost:8080';
const total = Number(process.argv[3] || 400);

(async () => {
  const counters = { 200: 0, 429: 0, otros: 0, HIT: 0, MISS: 0, STALE: 0 };
  const started = Date.now();
  await Promise.all(
    Array.from({ length: total }, async () => {
      const res = await fetch(`${base}/api/products`);
      if (res.status === 200) counters[200] += 1;
      else if (res.status === 429) counters[429] += 1;
      else counters.otros += 1;
      const cache = res.headers.get('x-cache');
      if (cache) counters[cache] += 1;
      await res.arrayBuffer();
    }),
  );
  const seconds = (Date.now() - started) / 1000;
  console.log(JSON.stringify({ solicitudes: total, segundos: Number(seconds.toFixed(2)), rps: Math.round(total / seconds), ...counters }, null, 2));
})();

