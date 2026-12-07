# Production image: builds the Nuxt app, then runs only the built output (never the dev server).
# Node.js 22 LTS.
FROM node:22-bookworm-slim AS build
WORKDIR /app/src
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY src/package.json src/package-lock.json ./
RUN npm ci
COPY src/ ./
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATA_DIR=/data SETTINGS_DIR=/data
WORKDIR /app/src
COPY --from=build /app/src/.output ./.output
COPY --from=build /app/src/node_modules ./node_modules
COPY --from=build /app/src/server/lib ./server/lib
COPY --from=build /app/src/scripts ./scripts
COPY --from=build /app/src/package.json ./package.json
COPY sample_data /app/sample_data
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
STOPSIGNAL SIGTERM
CMD ["node", "scripts/start.mjs"]
