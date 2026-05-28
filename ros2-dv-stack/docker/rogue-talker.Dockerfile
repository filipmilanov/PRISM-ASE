# syntax=docker/dockerfile:1.7
# Deliberately does NOT install sros2 packages -- this is the "rogue" image.
ARG ROS_BASE_IMAGE=ros:kilted-ros-base-noble
FROM ${ROS_BASE_IMAGE} AS builder
ARG ROS_DISTRO=kilted
ENV DEBIAN_FRONTEND=noninteractive \
    ROS_DISTRO=${ROS_DISTRO} \
    PATH=/usr/lib/ccache:${PATH}

RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    bash ca-certificates ccache python3-colcon-common-extensions \
    ros-${ROS_DISTRO}-builtin-interfaces \
    ros-${ROS_DISTRO}-geometry-msgs \
    ros-${ROS_DISTRO}-nav-msgs \
    ros-${ROS_DISTRO}-rmw-zenoh-cpp \
    ros-${ROS_DISTRO}-rosidl-default-generators \
    ros-${ROS_DISTRO}-std-msgs \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/dv/ros2_ws
COPY ros2_ws/src/fs_msgs src/fs_msgs
COPY ros2_ws/src/dv_e2e_test src/dv_e2e_test

RUN --mount=type=cache,target=/opt/dv/ros2_ws/build,sharing=locked \
    . "/opt/ros/${ROS_DISTRO}/setup.sh" \
    && colcon build \
       --packages-select fs_msgs dv_e2e_test \
       --cmake-args -DCMAKE_BUILD_TYPE=RelWithDebInfo -DBUILD_TESTING=OFF

FROM ${ROS_BASE_IMAGE} AS runtime
ARG ROS_DISTRO=kilted
ENV DEBIAN_FRONTEND=noninteractive \
    ROS_DISTRO=${ROS_DISTRO} \
    RMW_IMPLEMENTATION=rmw_zenoh_cpp

# NOTE: sros2 packages are intentionally NOT installed.
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    bash ca-certificates \
    ros-${ROS_DISTRO}-builtin-interfaces \
    ros-${ROS_DISTRO}-geometry-msgs \
    ros-${ROS_DISTRO}-nav-msgs \
    ros-${ROS_DISTRO}-rmw-zenoh-cpp \
    ros-${ROS_DISTRO}-std-msgs \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /opt/dv/ros2_ws/install /opt/dv/ros2_ws/install

CMD ["bash", "-c", "\
  source /opt/ros/${ROS_DISTRO}/setup.sh && \
  source /opt/dv/ros2_ws/install/setup.bash && \
  exec ros2 run dv_e2e_test rogue_talker"]
