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
    libcurl4-openssl-dev libopencv-dev libpcl-dev libyaml-cpp-dev \
    libc++-dev libc++abi-dev \
    ros-${ROS_DISTRO}-ament-cmake-auto \
    ros-${ROS_DISTRO}-builtin-interfaces \
    ros-${ROS_DISTRO}-cv-bridge \
    ros-${ROS_DISTRO}-geometry-msgs \
    ros-${ROS_DISTRO}-image-transport \
    ros-${ROS_DISTRO}-nav-msgs \
    ros-${ROS_DISTRO}-rmw-zenoh-cpp \
    ros-${ROS_DISTRO}-rosgraph-msgs \
    ros-${ROS_DISTRO}-rosidl-default-generators \
    ros-${ROS_DISTRO}-sensor-msgs \
    ros-${ROS_DISTRO}-std-msgs \
    ros-${ROS_DISTRO}-pcl-conversions \
    ros-${ROS_DISTRO}-pcl-ros \
    ros-${ROS_DISTRO}-tf2 \
    ros-${ROS_DISTRO}-tf2-ros \
    ros-${ROS_DISTRO}-tf2-geometry-msgs \
    ros-${ROS_DISTRO}-tf2-sensor-msgs \
    ros-${ROS_DISTRO}-demo-nodes-cpp \
    && rm -rf /var/lib/apt/lists/*
COPY third_party/fsds/AirSim /opt/fsds/AirSim
WORKDIR /opt/fsds/ros_ws
COPY third_party/fsds/ros2/src/fs_msgs src/fs_msgs
COPY third_party/fsds/ros2/src/fsds_ros2_bridge src/fsds_ros2_bridge
RUN --mount=type=cache,target=/opt/fsds/.ccache \
    --mount=type=cache,target=/opt/fsds/ros_ws/build,sharing=locked \
    . "/opt/ros/${ROS_DISTRO}/setup.sh" \
    && colcon build --cmake-args -DCMAKE_BUILD_TYPE=RelWithDebInfo -DBUILD_TESTING=OFF \
    && for pkg in fs_msgs fsds_ros2_bridge; do \
         test -d "install/${pkg}" \
         || { echo "ERROR: colcon did not build expected package '${pkg}' — source tree is incomplete (missing package.xml/CMakeLists.txt). Assemble via 'run-fsds.sh build-images'; do not build from a bare checkout." >&2; exit 1; }; \
       done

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
    ros-${ROS_DISTRO}-cv-bridge \
    ros-${ROS_DISTRO}-geometry-msgs \
    ros-${ROS_DISTRO}-image-transport \
    ros-${ROS_DISTRO}-nav-msgs \
    ros-${ROS_DISTRO}-rmw-zenoh-cpp \
    ros-${ROS_DISTRO}-rosgraph-msgs \
    ros-${ROS_DISTRO}-sensor-msgs \
    ros-${ROS_DISTRO}-std-msgs \
    ros-${ROS_DISTRO}-tf2 \
    ros-${ROS_DISTRO}-tf2-ros \
    ros-${ROS_DISTRO}-tf2-geometry-msgs \
    ros-${ROS_DISTRO}-tf2-sensor-msgs \
    ros-${ROS_DISTRO}-sros2 \
    ros-${ROS_DISTRO}-demo-nodes-cpp \
    && rm -rf /var/lib/apt/lists/*
COPY scripts /opt/fsds/scripts
COPY docker/ros-bridge/entrypoint.sh /entrypoint.sh
WORKDIR /opt/fsds/ros_ws
COPY --from=builder /opt/fsds/ros_ws/install install
ENTRYPOINT ["/usr/bin/tini", "--", "/entrypoint.sh"]
