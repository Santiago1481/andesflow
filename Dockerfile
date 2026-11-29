# Imagen única que ejecuta toda la plataforma (gateway + 4 microservicios) para despliegues simples en la nube.
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json ./
COPY src ./src
USER node
# Los proveedores cloud inyectan $PORT; el gateway es el único servicio expuesto.
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:${PORT:-8080}/health || exit 1
CMD ["node", "src/start-all.js"]
