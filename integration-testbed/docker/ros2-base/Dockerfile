FROM ros:kilted-ros-base

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get -o Acquire::ForceIPv4=true update \
 && apt-get -o Acquire::ForceIPv4=true install -y --no-install-recommends \
      ros-kilted-rmw-zenoh-cpp \
      ros-kilted-rosidl-generator-py \
      ros-kilted-sros2 \
      python3-colcon-common-extensions \
 && rm -rf /var/lib/apt/lists/*

ENV RMW_IMPLEMENTATION=rmw_zenoh_cpp \
    ROS_DOMAIN_ID=42 \
    ZENOH_ROUTER_CHECK_ATTEMPTS=-1

CMD ["bash"]
