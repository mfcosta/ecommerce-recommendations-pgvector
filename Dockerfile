FROM node:22-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Imagem de desenvolvimento (hot-reload e testes)
FROM node:22-alpine AS dev
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY src ./src
COPY db ./db
EXPOSE 3000
CMD ["npm", "run", "dev"]

# Imagem enxuta da aplicação web + API (não inclui archive.zip)
FROM base AS app
COPY src ./src
COPY db ./db
EXPOSE 3000
USER node
CMD ["node", "src/server/index.js"]

# Imagem autocontida para o Job de ingestão do archive.zip no Kubernetes
FROM base AS ingest
COPY src ./src
COPY db ./db
COPY archive.zip ./archive.zip
USER node
CMD ["node", "src/ingest/seed.js"]
