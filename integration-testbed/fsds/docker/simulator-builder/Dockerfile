# syntax=docker/dockerfile:1.7
ARG UE_427_BUILDER_IMAGE=ghcr.io/epicgames/unreal-engine:dev-slim-4.27
FROM ${UE_427_BUILDER_IMAGE}
USER root
ENV DEBIAN_FRONTEND=noninteractive
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    bash ca-certificates git rsync python3 python3-pip build-essential jq cmake clang libc++-dev libc++abi-dev ccache \
    && printf '%s\n' '#!/usr/bin/env bash' 'exec ccache /usr/bin/clang "$@"' > /usr/local/bin/clang-12 \
    && printf '%s\n' '#!/usr/bin/env bash' 'exec ccache /usr/bin/clang++ "$@"' > /usr/local/bin/clang++-12 \
    && chmod +x /usr/local/bin/clang-12 /usr/local/bin/clang++-12
ENV CCACHE_DIR=/workspace/.ccache \
    CCACHE_MAXSIZE=10G \
    PATH=/usr/lib/ccache:${PATH}
ARG VCS_REF=unknown
ARG BUILD_DATE=unknown
LABEL org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.created="${BUILD_DATE}" \
      com.fsds.distributable="false"
WORKDIR /workspace
CMD ["/bin/bash"]
