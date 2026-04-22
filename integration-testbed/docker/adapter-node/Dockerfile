FROM ros2-base

WORKDIR /opt/prism/ros2_ws

COPY --from=testbed ros2_ws /opt/prism/ros2_ws
COPY --from=testbed contracts /opt/prism/contracts
COPY healthcheck.py /opt/prism/healthcheck.py

RUN . /opt/ros/kilted/setup.sh \
 && colcon build --packages-select prism_msgs prism_adapter_node

ENV AMENT_PREFIX_PATH=/opt/prism/ros2_ws/install/prism_adapter_node:/opt/prism/ros2_ws/install/prism_msgs:/opt/ros/kilted \
    LD_LIBRARY_PATH=/opt/prism/ros2_ws/install/prism_msgs/lib:/opt/ros/kilted/opt/zenoh_cpp_vendor/lib:/opt/ros/kilted/lib/x86_64-linux-gnu:/opt/ros/kilted/lib/aarch64-linux-gnu:/opt/ros/kilted/lib \
    PATH=/opt/ros/kilted/bin:$PATH \
    PYTHONPATH=/opt/prism/ros2_ws/install/prism_adapter_node/lib/python3.12/site-packages:/opt/prism/ros2_ws/install/prism_msgs/lib/python3.12/site-packages:/opt/ros/kilted/lib/python3.12/site-packages

CMD ["bash", "-lc", "source /opt/prism/ros2_ws/install/setup.bash && exec ros2 run prism_adapter_node adapter_node"]
