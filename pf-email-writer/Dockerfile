# PF EMAIL WRITER: sin dependencias externas, solo Node 22.
FROM node:22-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8791 DATA_DIR=/data AGENCY_FILE=/config/agencia.json
WORKDIR /app
COPY package.json agencia.example.json ./
COPY src ./src
COPY public ./public
COPY fixtures ./fixtures
RUN mkdir -p /data /config && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8791
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1
# Con HOST=0.0.0.0 el servidor no arranca sin AGENT_TOKEN. Monta tu agencia.json en /config.
CMD ["node", "--disable-warning=ExperimentalWarning", "src/server.js"]
