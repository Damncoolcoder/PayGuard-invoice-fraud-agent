# Stage 1: Install dependencies and build both client and server
FROM node:22-slim AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.server.json ./
COPY client ./client
COPY server ./server
COPY samples ./samples

RUN npm run build

# Stage 2: Minimal production runtime image
FROM node:22-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/client/dist ./client/dist
COPY --from=builder /app/samples ./samples

USER node

EXPOSE 8080

CMD ["node", "dist/server/index.js"]
