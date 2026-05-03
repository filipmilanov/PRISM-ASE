# syntax=docker/dockerfile:1.7
ARG ROS_BASE_IMAGE=ros:kilted-ros-base-noble
FROM ${ROS_BASE_IMAGE}
ARG VCS_REF=unknown
ARG BUILD_DATE=unknown
ARG ROS_DISTRO=kilted
LABEL org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.created="${BUILD_DATE}" \
      com.fsds.distributable="true"
ENV ROS_DISTRO=${ROS_DISTRO} \
    RMW_IMPLEMENTATION=rmw_zenoh_cpp
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    bash ca-certificates python3-pytest netcat-openbsd ros-${ROS_DISTRO}-rmw-zenoh-cpp \
    && true
COPY scripts /opt/fsds/scripts
CMD ["/bin/bash"]
