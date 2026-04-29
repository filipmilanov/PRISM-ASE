ARG NODE_BASE_IMAGE=node:18-bookworm-slim
FROM ${NODE_BASE_IMAGE}
ARG VCS_REF=unknown
ARG BUILD_DATE=unknown
LABEL org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.created="${BUILD_DATE}" \
      com.fsds.distributable="true"
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends curl \
    && true
WORKDIR /opt/fsds/signalling
COPY docker/signalling/package.json ./package.json
RUN npm install --omit=dev --no-audit --no-fund
COPY docker/signalling/signalling-server.js ./signalling-server.js
COPY scripts/healthcheck_signalling.sh /healthcheck_signalling.sh
CMD ["node", "signalling-server.js"]
HEALTHCHECK --interval=5s --timeout=3s --retries=12 CMD ["/healthcheck_signalling.sh"]
