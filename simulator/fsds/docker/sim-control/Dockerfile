# syntax=docker/dockerfile:1.7
ARG ROS_BASE_IMAGE=ros:kilted-ros-base-noble
FROM ${ROS_BASE_IMAGE} AS builder
ARG ROS_DISTRO=kilted
ENV DEBIAN_FRONTEND=noninteractive \
    ROS_DISTRO=${ROS_DISTRO}
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    bash ca-certificates python3-colcon-common-extensions \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/fsds/ros_ws
COPY fsds/ros2_ws/src/sim_control src/sim_control
RUN . "/opt/ros/${ROS_DISTRO}/setup.sh" \
    && colcon build --cmake-args -DCMAKE_BUILD_TYPE=Release --packages-select sim_control

FROM ${ROS_BASE_IMAGE} AS runtime
ARG ROS_DISTRO=kilted
LABEL com.fsds.distributable="true"
ENV DEBIAN_FRONTEND=noninteractive \
    ROS_DISTRO=${ROS_DISTRO} \
    RMW_IMPLEMENTATION=rmw_zenoh_cpp
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    bash ca-certificates tini netcat-openbsd python3-pip python3-venv python3-numpy \
    python3-scipy python3-shapely \
    ros-${ROS_DISTRO}-rmw-zenoh-cpp \
    ros-${ROS_DISTRO}-sros2 \
    && rm -rf /var/lib/apt/lists/*
RUN --mount=type=cache,target=/root/.cache/pip \
    python3 -m venv --system-site-packages /opt/fsds/venv \
    && /opt/fsds/venv/bin/pip install \
        backports.ssl_match_hostname \
        jsonschema \
        msgpack-rpc-python
COPY track-generator /opt/fsds/track-generator
RUN --mount=type=cache,target=/root/.cache/pip \
    /opt/fsds/venv/bin/pip install /opt/fsds/track-generator
COPY fsds/tracks /opt/fsds/tracks
COPY schemas /opt/fsds/schemas
COPY fsds/third_party/fsds/python/fsds /opt/fsds/python/fsds
WORKDIR /opt/fsds/ros_ws
COPY --from=builder /opt/fsds/ros_ws/install install
COPY fsds/docker/sim-control/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh
ENTRYPOINT ["/usr/bin/tini", "--", "/entrypoint.sh"]
