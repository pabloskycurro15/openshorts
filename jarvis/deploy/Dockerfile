# JARVIS en un servidor propio (Linux). Se construye desde la carpeta jarvis/:
#   docker compose -f deploy/docker-compose.yml up -d --build
FROM node:22-bookworm-slim AS web
WORKDIR /app
# Sin las bibliotecas de tarjeta gráfica del motor ONNX (unos 270 MB que un servidor normal no usa).
ENV ONNXRUNTIME_NODE_INSTALL_CUDA=skip
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/core/package.json packages/core/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @jarvis/web --workspace @jarvis/core --workspace @jarvis/shared --include-workspace-root --no-audit --no-fund
COPY tsconfig.json ./
COPY packages packages
COPY apps/web apps/web
RUN npm run build:web
# Lo que solo hace falta para compilar o para otros sistemas.
RUN rm -rf node_modules/onnxruntime-node/bin/napi-v*/darwin node_modules/onnxruntime-node/bin/napi-v*/win32 \
  node_modules/onnxruntime-web node_modules/lucide-react node_modules/@rolldown node_modules/@tailwindcss node_modules/@babel node_modules/@fontsource*

FROM node:22-bookworm-slim
# FFmpeg: notas de voz de Telegram y estudio de vídeo. Los certificados, para HTTPS.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=web /app/package.json /app/package-lock.json /app/tsconfig.json ./
COPY --from=web /app/node_modules node_modules
COPY --from=web /app/packages packages
COPY --from=web /app/apps/web/dist web
RUN mkdir /data && chown node:node /data
USER node
ENV NODE_ENV=production JARVIS_HOST=0.0.0.0 JARVIS_PORT=7777 JARVIS_DATA_DIR=/data JARVIS_WEB_DIR=/app/web TZ=Europe/Madrid
VOLUME /data
EXPOSE 7777
HEALTHCHECK --interval=60s --timeout=5s --start-period=60s CMD ["node", "-e", "fetch('http://127.0.0.1:7777/api/ping').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
WORKDIR /app/packages/core
CMD ["node", "--disable-warning=ExperimentalWarning", "--import", "tsx", "src/main.ts"]
