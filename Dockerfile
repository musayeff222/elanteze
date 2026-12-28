FROM node:22-bookworm-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci --include=dev
COPY frontend/src ./src
COPY frontend/public ./public
COPY frontend/index.html frontend/*.config.* frontend/tsconfig.json ./
RUN npm run build

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend
COPY backend/package*.json ./
COPY backend/prisma ./prisma
RUN npm ci --include=dev
COPY backend/tsconfig.json ./
COPY backend/src ./src
RUN npm run build && npm prune --omit=dev --ignore-scripts && mkdir -p uploads && chown node:node uploads
COPY --from=frontend /app/frontend/dist /app/frontend/dist
ENV NODE_ENV=production SERVE_FRONTEND=true STAGING_MODE=true UPLOAD_STORAGE=database
USER node
CMD ["sh", "-ec", "if [ -n \"$RAILWAY_PUBLIC_DOMAIN\" ]; then export FRONTEND_URL=https://$RAILWAY_PUBLIC_DOMAIN CORS_ORIGIN=https://$RAILWAY_PUBLIC_DOMAIN; fi; ./node_modules/.bin/prisma migrate deploy; npm run seed; exec node dist/index.js"]
