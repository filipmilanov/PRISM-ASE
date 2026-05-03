# syntax=docker/dockerfile:1.7
ARG PLAYWRIGHT_BASE_IMAGE=mcr.microsoft.com/playwright:v1.52.0-jammy
FROM ${PLAYWRIGHT_BASE_IMAGE}
ARG VCS_REF=unknown
ARG BUILD_DATE=unknown
LABEL org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.created="${BUILD_DATE}" \
      com.fsds.distributable="true"
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    bash curl jq ffmpeg imagemagick netcat-openbsd python3 python3-pip \
    && true
COPY scripts /opt/fsds/scripts
WORKDIR /workspace
CMD ["/bin/bash"]
