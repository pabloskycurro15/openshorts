# PF CONTACT RESEARCHER: sin dependencias externas, solo Node 22.
FROM node:22-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8790 DATA_DIR=/data
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY public ./public
COPY fixtures ./fixtures
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8790
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1
# Con HOST=0.0.0.0 el servidor se niega a arrancar si no hay AGENT_TOKEN.
CMD ["node", "--disable-warning=ExperimentalWarning", "src/server.js"]
