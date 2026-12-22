# PF REPORTS: Node 22 sin dependencias npm ni modelos de IA.
# PDF: esta imagen NO incluye navegador. Para exportar a PDF instala chromium (apk add chromium) y pon PDF_BROWSER=/usr/bin/chromium-browser;
# sin él, PDF responde 501 y se puede exportar a HTML e imprimir.
FROM node:22-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8799 DATA_DIR=/data
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY public ./public
COPY fixtures ./fixtures
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8799
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1
# Con HOST=0.0.0.0 no arranca sin AGENT_TOKEN. Persona que aprueba: docker exec -it <contenedor> npm run autorizador
# Tokens de los agentes como variables de entorno al arrancar, nunca dentro de la imagen.
CMD ["node", "--disable-warning=ExperimentalWarning", "src/server.js"]
