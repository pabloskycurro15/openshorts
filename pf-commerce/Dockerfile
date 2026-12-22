# PF COMMERCE: Node 22. El SDK de Claude es opcional (solo si se configura ANTHROPIC_API_KEY).
FROM node:22-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8793 DATA_DIR=/data
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY src ./src
COPY public ./public
COPY fixtures ./fixtures
COPY servicios.example.json modelos.example.json ./
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8793
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1
# Con HOST=0.0.0.0 no arranca sin AGENT_TOKEN. Autorizador: docker exec -it <contenedor> npm run autorizador
# Claves (CR_TOKEN, ANTHROPIC_API_KEY…) como variables de entorno al arrancar, nunca dentro de la imagen.
# PDF de propuestas: la imagen no trae Chromium (pesa ~300 MB). Para PDF: apk add chromium y PDF_BROWSER=/usr/bin/chromium-browser.
# Precios: monta tu servicios.json y define SERVICES_FILE=/ruta/servicios.json
CMD ["node", "--disable-warning=ExperimentalWarning", "src/server.js"]
