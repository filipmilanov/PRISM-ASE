# syntax=docker/dockerfile:1.7
ARG ROS_BASE_IMAGE=ros:kilted-ros-base-noble
FROM ${ROS_BASE_IMAGE} AS base
ARG ROS_DISTRO=kilted
ENV DEBIAN_FRONTEND=noninteractive \
    ROS_DISTRO=${ROS_DISTRO} \
    RMW_IMPLEMENTATION=rmw_zenoh_cpp

FROM base AS fs_msgs_builder
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    python3-colcon-common-extensions \
    ros-${ROS_DISTRO}-geometry-msgs \
    ros-${ROS_DISTRO}-rosidl-default-generators \
    ros-${ROS_DISTRO}-std-msgs \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/fsds/ros_ws
RUN mkdir -p src/fs_msgs
COPY fsds/third_party/fsds/ros2/src/fs_msgs/msg src/fs_msgs/msg
RUN printf '%s\n' \
      'cmake_minimum_required(VERSION 3.8)' \
      'project(fs_msgs)' \
      'find_package(ament_cmake REQUIRED)' \
      'find_package(geometry_msgs REQUIRED)' \
      'find_package(rosidl_default_generators REQUIRED)' \
      'find_package(std_msgs REQUIRED)' \
      'rosidl_generate_interfaces(${PROJECT_NAME}' \
      '  "msg/Cone.msg"' \
      '  "msg/ControlCommand.msg"' \
      '  "msg/ExtraInfo.msg"' \
      '  "msg/Track.msg"' \
      '  DEPENDENCIES geometry_msgs std_msgs' \
      ')' \
      'ament_export_dependencies(rosidl_default_runtime)' \
      'ament_package()' \
      > src/fs_msgs/CMakeLists.txt \
    && printf '%s\n' \
      '<?xml version="1.0"?>' \
      '<package format="3">' \
      '  <name>fs_msgs</name>' \
      '  <version>0.0.0</version>' \
      '  <description>FSDS message package.</description>' \
      '  <maintainer email="noreply@example.invalid">FSDS</maintainer>' \
      '  <license>MIT</license>' \
      '  <buildtool_depend>ament_cmake</buildtool_depend>' \
      '  <build_depend>rosidl_default_generators</build_depend>' \
      '  <exec_depend>rosidl_default_runtime</exec_depend>' \
      '  <depend>geometry_msgs</depend>' \
      '  <depend>std_msgs</depend>' \
      '  <member_of_group>rosidl_interface_packages</member_of_group>' \
      '</package>' \
      > src/fs_msgs/package.xml
RUN . /opt/ros/${ROS_DISTRO}/setup.sh \
    && colcon build --cmake-args -DCMAKE_BUILD_TYPE=Release --packages-select fs_msgs

FROM base AS builder
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    python3-pip python3-colcon-common-extensions \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/fsds-gamepad-controller
COPY --from=fs_msgs_builder /opt/fsds/ros_ws/install /opt/fsds/ros_ws/install
COPY fsds-gamepad-controller/package.xml fsds-gamepad-controller/setup.py fsds-gamepad-controller/setup.cfg ./
COPY fsds-gamepad-controller/resource/ resource/
COPY fsds-gamepad-controller/fsds_gamepad_controller/ fsds_gamepad_controller/
COPY fsds-gamepad-controller/config/ config/

RUN . /opt/ros/${ROS_DISTRO}/setup.sh \
    && . /opt/fsds/ros_ws/install/setup.sh \
    && colcon build --cmake-args -DCMAKE_BUILD_TYPE=Release --packages-select fsds_gamepad_controller

FROM base AS runtime
LABEL com.fsds.distributable="true"

RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    bash ca-certificates tini \
    ros-${ROS_DISTRO}-rmw-zenoh-cpp \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /opt/fsds/ros_ws/install /opt/fsds/ros_ws/install
COPY --from=builder /opt/fsds-gamepad-controller/install /opt/fsds-gamepad-controller/install
COPY fsds-gamepad-controller/docker/entrypoint.sh /entrypoint.sh

WORKDIR /opt/fsds-gamepad-controller
ENTRYPOINT ["/usr/bin/tini", "--", "/entrypoint.sh"]
