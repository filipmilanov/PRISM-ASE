# syntax=docker/dockerfile:1.7
ARG ROS_BASE_IMAGE=ros:kilted-ros-base-noble
FROM ${ROS_BASE_IMAGE} AS builder
ARG ROS_DISTRO=kilted
ENV DEBIAN_FRONTEND=noninteractive \
    ROS_DISTRO=${ROS_DISTRO} \
    RMW_IMPLEMENTATION=rmw_zenoh_cpp \
    CCACHE_DIR=/opt/fsds/.ccache \
    CCACHE_MAXSIZE=5G \
    PATH=/usr/lib/ccache:${PATH}
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    bash ca-certificates ccache python3-colcon-common-extensions \
    libpcl-dev \
    ros-${ROS_DISTRO}-rmw-zenoh-cpp \
    ros-${ROS_DISTRO}-pcl-conversions \
    ros-${ROS_DISTRO}-tf2 \
    ros-${ROS_DISTRO}-tf2-ros \
    ros-${ROS_DISTRO}-tf2-geometry-msgs \
    ros-${ROS_DISTRO}-demo-nodes-cpp
WORKDIR /opt/fsds/ros_ws
COPY third_party/ros_src/common_lib src/common_lib
COPY third_party/ros_src/common_msgs src/common_msgs
COPY third_party/ros_src/fs_msgs src/fs_msgs
COPY third_party/ros_src/can0_msgs src/can0_msgs
COPY third_party/ros_src/can2_msgs src/can2_msgs
COPY third_party/ros_src/dv_vehicle src/dv_vehicle
COPY third_party/ros_src/tuwr_fsds_bridge src/tuwr_fsds_bridge
RUN --mount=type=cache,target=/opt/fsds/.ccache \
    . "/opt/ros/${ROS_DISTRO}/setup.sh" \
    && colcon build --cmake-args -DCMAKE_BUILD_TYPE=RelWithDebInfo -DBUILD_TESTING=OFF

FROM ${ROS_BASE_IMAGE} AS runtime
ARG VCS_REF=unknown
ARG BUILD_DATE=unknown
ARG ROS_DISTRO=kilted
LABEL org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.created="${BUILD_DATE}" \
      com.fsds.distributable="true"
ENV DEBIAN_FRONTEND=noninteractive \
    ROS_DISTRO=${ROS_DISTRO} \
    RMW_IMPLEMENTATION=rmw_zenoh_cpp
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    bash ca-certificates tini netcat-openbsd \
    libpcl-common1.14 \
    ros-${ROS_DISTRO}-rmw-zenoh-cpp \
    ros-${ROS_DISTRO}-tf2 \
    ros-${ROS_DISTRO}-tf2-ros \
    ros-${ROS_DISTRO}-tf2-geometry-msgs \
    ros-${ROS_DISTRO}-demo-nodes-cpp \
    && true
COPY scripts /opt/fsds/scripts
COPY docker/ros-bridge/entrypoint.sh /entrypoint.sh
WORKDIR /opt/fsds/ros_ws
COPY --from=builder /opt/fsds/ros_ws/install install
ENTRYPOINT ["/usr/bin/tini", "--", "/entrypoint.sh"]
