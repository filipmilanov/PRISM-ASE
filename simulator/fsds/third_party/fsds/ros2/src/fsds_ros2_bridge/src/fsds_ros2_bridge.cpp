#include "rclcpp/rclcpp.hpp"
#include "airsim_ros_wrapper.h"

int main(int argc, char ** argv)
{
    rclcpp::init(argc, argv);

    std::shared_ptr<rclcpp::Node> node = rclcpp::Node::make_shared("fsds_ros2_bridge");

    // host_ip / timeout are consumed here; competition_mode and
    // loaded_track_topic (also passed via --ros-args -p in entrypoint.sh)
    // are declared inside AirsimROSWrapper's constructor, so they must NOT
    // be declared again here.
    std::string host_ip = node->declare_parameter<std::string>("host_ip", "localhost");
    double timeout_sec = node->declare_parameter<double>("timeout", 10.0);

    AirsimROSWrapper airsim_ros_wrapper(node, host_ip, timeout_sec);

    rclcpp::spin(node);

    rclcpp::shutdown();
    return 0;
}
