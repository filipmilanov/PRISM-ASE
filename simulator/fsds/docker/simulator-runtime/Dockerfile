# syntax=docker/dockerfile:1.7
ARG UBUNTU_SIMULATOR_RUNTIME=ubuntu:22.04
FROM ${UBUNTU_SIMULATOR_RUNTIME} AS runtime
ARG VCS_REF=unknown
ARG BUILD_DATE=unknown
LABEL org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.created="${BUILD_DATE}" \
      com.fsds.distributable="false"
ENV DEBIAN_FRONTEND=noninteractive \
    NVIDIA_VISIBLE_DEVICES=all \
    NVIDIA_DRIVER_CAPABILITIES=compute,utility,graphics,video \
    FSDS_SIMULATOR_ROOT=/opt/fsds/bin \
    FSDS_SIMULATOR_USER=fsds
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    bash ca-certificates tini xvfb xauth netcat-openbsd procps grep \
    vulkan-tools ffmpeg xdg-user-dirs libvulkan1 libnss3 libxrandr2 libxinerama1 libxcursor1 libxi6 libglib2.0-0 \
    && true
RUN useradd --create-home --uid 1000 --shell /bin/bash fsds
COPY scripts /opt/fsds/scripts
COPY docker/simulator-runtime/entrypoint.sh /entrypoint.sh
COPY tracks /opt/fsds/tracks
COPY artifacts/simulator/ /opt/fsds/bin/
ENTRYPOINT ["/usr/bin/tini", "--", "/entrypoint.sh"]
