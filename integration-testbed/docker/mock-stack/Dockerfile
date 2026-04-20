FROM ros2-base

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get -o Acquire::ForceIPv4=true update \
 && apt-get -o Acquire::ForceIPv4=true install -y --no-install-recommends \
      python3-numpy \
      python3-scipy \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/prism/ros2_ws

COPY --from=testbed ros2_ws /opt/prism/ros2_ws

RUN . /opt/ros/kilted/setup.sh \
 && colcon build --packages-select prism_msgs prism_mock_stack

CMD ["bash", "-lc", "source /opt/prism/ros2_ws/install/setup.bash && ros2 run prism_mock_stack mock_publisher"]
