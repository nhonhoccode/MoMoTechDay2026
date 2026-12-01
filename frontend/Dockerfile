FROM node:20-bookworm-slim

ENV NEXT_TELEMETRY_DISABLED=1

WORKDIR /app

# Lockfile is committed, so builds are reproducible.
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . /app

EXPOSE 3000

# Source is bind-mounted at runtime (see docker-compose.yml volumes).
CMD ["npm", "run", "dev"]
