# ---------- Étape 1 : installation des dépendances de production ----------
FROM node:20-alpine AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

# ---------- Étape 2 : image runtime minimale sans npm/corepack ----------
FROM node:20-alpine

RUN apk add --no-cache curl \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
              /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* \
    && addgroup -S app \
    && adduser -S -u 1001 -G app app \
    && mkdir -p /app/uploads \
    && chown -R app:app /app

WORKDIR /app

COPY --from=build --chown=app:app /app/node_modules ./node_modules
COPY --chown=app:app package.json ./
COPY --chown=app:app src ./src
COPY --chown=app:app db ./db

USER app
EXPOSE 8080
ENV NODE_ENV=production
CMD ["node", "src/server.js"]
