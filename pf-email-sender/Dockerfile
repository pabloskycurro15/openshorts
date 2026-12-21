# PF EMAIL SENDER: sin dependencias externas, solo Node 22.
FROM node:22-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8792 DATA_DIR=/data EMAIL_PROVIDER=simulacion
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY public ./public
COPY fixtures ./fixtures
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8792
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1
# Con HOST=0.0.0.0 no arranca sin AGENT_TOKEN. Aprobadores: docker exec -it <contenedor> npm run aprobadores
# RESEND_API_KEY se pasa como variable de entorno al arrancar (nunca dentro de la imagen).
CMD ["node", "--disable-warning=ExperimentalWarning", "src/server.js"]
