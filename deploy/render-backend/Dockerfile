# Payung Standalone Cloud Backend (Fastify + SQLite WAL + Dual fnn v0.11.0-rc2)
# Build context: repository root (.)
# Dockerfile path: deploy/render-backend/Dockerfile

FROM node:24-slim

ARG FNN_VERSION=v0.11.0-rc2
ARG FNN_TARBALL=fnn_v0.11.0-rc2-x86_64-linux-portable.tar.gz
ARG FNN_URL=https://github.com/nervosnetwork/fiber/releases/download/${FNN_VERSION}/${FNN_TARBALL}
ARG FNN_SHA256=5113a9174b7c92fcfb2bd4aaf36beb408954aa3e9266ab63592f5eb6bf98c7b3

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    gzip \
    libgcc-s1 \
    libstdc++6 \
    openssl \
    sqlite3 \
    tar \
  && rm -rf /var/lib/apt/lists/*

# Download and verify official Nervos Fiber (fnn) Linux x86_64 portable binary
RUN mkdir -p /opt/fiber \
  && curl -fsSL "${FNN_URL}" -o /tmp/fnn.tar.gz \
  && echo "${FNN_SHA256}  /tmp/fnn.tar.gz" | sha256sum -c - \
  && tar -xzf /tmp/fnn.tar.gz -C /opt/fiber \
  && chmod +x /opt/fiber/fnn /opt/fiber/fnn-cli \
  && /opt/fiber/fnn --version \
  && rm -f /tmp/fnn.tar.gz

WORKDIR /app

# Install server dependencies and verify TypeScript compilation
COPY server/package.json server/package-lock.json /app/server/
RUN cd /app/server && npm ci

COPY shared/ /app/shared/
COPY server/src/ /app/server/src/
COPY server/tsconfig.json /app/server/tsconfig.json
RUN cd /app/server && npm run typecheck

# Install entrypoint
COPY deploy/render-backend/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3001 \
    DATA_DIR=/data \
    PAYUNG_DATA_DIR=/data \
    DB_PATH=/data/payung.db \
    HUB_RPC_URL=http://127.0.0.1:8227 \
    INSURER_RPC_URL=http://127.0.0.1:8229 \
    CKB_RPC_URL=https://testnet.ckbapp.dev/

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT:-3001}/api/health" >/dev/null || exit 1

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
