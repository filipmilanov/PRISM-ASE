#include "dv_path_follower/dv_path_follower_node.hpp"

#include <rclcpp/rclcpp.hpp>

int main(int argc, char * argv[])
{
  rclcpp::init(argc, argv);
  auto node = std::make_shared<dv_path_follower::DvPathFollowerNode>();
  rclcpp::spin(node);
  rclcpp::shutdown();
  return 0;
}
