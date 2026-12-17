FROM node:20-alpine

RUN apk add --no-cache curl \
    && addgroup -S app \
    && adduser -S -u 1001 -G app app \
    && mkdir -p /app/uploads \
    && chown -R app:app /app

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY db ./db

RUN chown -R app:app /app

USER app
EXPOSE 8080
ENV NODE_ENV=production
CMD ["node", "src/server.js"]
