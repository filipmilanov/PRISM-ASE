# syntax=docker/dockerfile:1.7
ARG ROS_BASE_IMAGE=ros:kilted-ros-base-noble
FROM ${ROS_BASE_IMAGE}
ARG VCS_REF=unknown
ARG BUILD_DATE=unknown
LABEL org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.created="${BUILD_DATE}" \
      com.fsds.distributable="true"
ARG ROS_DISTRO=kilted
ENV DEBIAN_FRONTEND=noninteractive \
    ROS_DISTRO=${ROS_DISTRO} \
    RMW_IMPLEMENTATION=rmw_zenoh_cpp
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    bash ca-certificates curl tini netcat-openbsd ros-${ROS_DISTRO}-rmw-zenoh-cpp \
    && true
COPY config/zenoh/router.json5 /config/zenoh/router.json5
COPY scripts/healthcheck_router.sh /healthcheck_router.sh
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["bash", "-lc", "source /opt/ros/${ROS_DISTRO}/setup.bash && exec /opt/ros/${ROS_DISTRO}/lib/rmw_zenoh_cpp/rmw_zenohd"]
HEALTHCHECK --interval=5s --timeout=3s --retries=12 CMD ["/healthcheck_router.sh"]
