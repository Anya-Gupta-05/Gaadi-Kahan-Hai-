# Gaadi Kahan Hai? — single service on port 3000. Runs with no keys and no .env.
# Node version must match .nvmrc.
FROM node:22-slim

WORKDIR /app

# Build tools for better-sqlite3: when no prebuilt binary matches the platform
# (e.g. linux/arm64 on Apple Silicon), npm compiles it from source with node-gyp.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

# Install exact versions from package-lock.json first (cached unless deps change).
COPY package.json package-lock.json .npmrc ./
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production
EXPOSE 3000
# PORT is set by some hosts (Railway, Render, Fly); docker compose and local runs use 3000.
CMD ["sh", "-c", "npx next start -H 0.0.0.0 -p ${PORT:-3000}"]
