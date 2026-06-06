# syntax=docker/dockerfile:1.7
ARG ROS_BASE_IMAGE=ros:kilted-ros-base-noble
FROM ${ROS_BASE_IMAGE} AS builder
ARG ROS_DISTRO=kilted
ENV DEBIAN_FRONTEND=noninteractive \
    ROS_DISTRO=${ROS_DISTRO} \
    RMW_IMPLEMENTATION=rmw_zenoh_cpp \
    CCACHE_DIR=/opt/dv/.ccache \
    CCACHE_MAXSIZE=5G \
    PATH=/usr/lib/ccache:${PATH}
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    bash ca-certificates ccache python3-colcon-common-extensions \
    libyaml-cpp-dev nlohmann-json3-dev \
    ros-${ROS_DISTRO}-ament-cmake \
    ros-${ROS_DISTRO}-ament-cmake-gtest \
    ros-${ROS_DISTRO}-builtin-interfaces \
    ros-${ROS_DISTRO}-geometry-msgs \
    ros-${ROS_DISTRO}-nav-msgs \
    ros-${ROS_DISTRO}-rmw-zenoh-cpp \
    ros-${ROS_DISTRO}-rosidl-default-generators \
    ros-${ROS_DISTRO}-sros2 \
    ros-${ROS_DISTRO}-std-msgs \
    ros-${ROS_DISTRO}-tf2 \
    ros-${ROS_DISTRO}-tf2-geometry-msgs \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/dv/ros2_ws
COPY third_party /opt/dv/third_party
COPY schemas /opt/dv/schemas
COPY ros2_ws/src/fs_msgs src/fs_msgs
COPY ros2_ws/src/dv_path_follower src/dv_path_follower
RUN --mount=type=cache,target=/opt/dv/.ccache \
    --mount=type=cache,target=/opt/dv/ros2_ws/build,sharing=locked \
    . "/opt/ros/${ROS_DISTRO}/setup.sh" \
    && colcon build --cmake-args -DCMAKE_BUILD_TYPE=RelWithDebInfo -DBUILD_TESTING=OFF

FROM ${ROS_BASE_IMAGE} AS runtime
ARG ROS_DISTRO=kilted
LABEL com.fsds.distributable="true"
ENV DEBIAN_FRONTEND=noninteractive \
    ROS_DISTRO=${ROS_DISTRO} \
    RMW_IMPLEMENTATION=rmw_zenoh_cpp
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    bash ca-certificates tini netcat-openbsd python3 python3-yaml \
    libyaml-cpp0.8 \
    ros-${ROS_DISTRO}-builtin-interfaces \
    ros-${ROS_DISTRO}-geometry-msgs \
    ros-${ROS_DISTRO}-nav-msgs \
    ros-${ROS_DISTRO}-rmw-zenoh-cpp \
    ros-${ROS_DISTRO}-sros2 \
    ros-${ROS_DISTRO}-std-msgs \
    ros-${ROS_DISTRO}-tf2 \
    ros-${ROS_DISTRO}-tf2-geometry-msgs \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /opt/dv/ros2_ws/install /opt/dv/ros2_ws/install
COPY docker/entrypoint.sh /entrypoint.sh
COPY contracts /opt/dv/contracts
COPY schemas /opt/dv/schemas
COPY ros2_ws/src/dv_path_follower/config /opt/dv/config

ENTRYPOINT ["/usr/bin/tini", "--", "/entrypoint.sh"]
CMD ["bash", "-c", "\
  source /opt/ros/${ROS_DISTRO}/setup.sh && \
  source /opt/dv/ros2_ws/install/setup.bash && \
  exec ros2 run dv_path_follower dv_path_follower_node \
    --ros-args \
    --params-file /opt/dv/config/vehicle_info.param.yaml \
    --params-file /opt/dv/config/demo.param.yaml"]
