#pragma once

#include "dv_path_follower/longitudinal_controller.hpp"
#include "dv_path_follower/pure_pursuit.hpp"
#include "dv_path_follower/segment_overrides.hpp"
#include "dv_path_follower/track_processor.hpp"
#include "dv_path_follower/vehicle_info.hpp"

#include <rclcpp/rclcpp.hpp>
#include <nav_msgs/msg/odometry.hpp>
#include <fs_msgs/msg/control_command.hpp>
#include <fs_msgs/msg/controller_probe.hpp>
#include <fs_msgs/msg/extra_info.hpp>
#include <fs_msgs/msg/track.hpp>
#include <fs_msgs/srv/get_raceline.hpp>
#include <fs_msgs/srv/get_safety_stop.hpp>
#include <fs_msgs/srv/set_raceline.hpp>
#include <fs_msgs/srv/set_safety_stop.hpp>
#include <geometry_msgs/msg/point.hpp>
#include <std_msgs/msg/bool.hpp>
#include <std_msgs/msg/header.hpp>

#include <atomic>
#include <functional>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

namespace dv_path_follower
{

class DvPathFollowerNode : public rclcpp::Node
{
public:
  explicit DvPathFollowerNode(const rclcpp::NodeOptions & options = rclcpp::NodeOptions());

private:
  void odom_callback(nav_msgs::msg::Odometry::SharedPtr msg);
  void track_callback(fs_msgs::msg::Track::SharedPtr msg);
  void extra_info_callback(fs_msgs::msg::ExtraInfo::SharedPtr msg);
  void control_timer_callback();
  void set_raceline_callback(
    const std::shared_ptr<fs_msgs::srv::SetRaceline::Request> request,
    std::shared_ptr<fs_msgs::srv::SetRaceline::Response> response);
  void get_raceline_callback(
    const std::shared_ptr<fs_msgs::srv::GetRaceline::Request> request,
    std::shared_ptr<fs_msgs::srv::GetRaceline::Response> response);
  void set_safety_stop_callback(
    const std::shared_ptr<fs_msgs::srv::SetSafetyStop::Request> request,
    std::shared_ptr<fs_msgs::srv::SetSafetyStop::Response> response);
  void get_safety_stop_callback(
    const std::shared_ptr<fs_msgs::srv::GetSafetyStop::Request> request,
    std::shared_ptr<fs_msgs::srv::GetSafetyStop::Response> response);
  void publish_safety_stop_state();

  rcl_interfaces::msg::SetParametersResult
  on_set_parameters(const std::vector<rclcpp::Parameter> & params);

  bool is_odom_valid() const;
  bool is_track_valid() const;
  void publish_safe_stop(uint8_t controller_mode);
  void publish_safe_stop(uint8_t controller_mode, double steering_cmd, double target_speed_mps);
  void recreate_control_timer();
  EffectiveControlParams current_global_control_params() const;
  void apply_raceline_locked(
    const std_msgs::msg::Header & header,
    const std::vector<geometry_msgs::msg::Point> & raceline,
    const std::string & metadata_json);
  bool is_new_centerline_locked(
    const std::vector<geometry_msgs::msg::Point> & centerline) const;

  OnSetParametersCallbackHandle::SharedPtr param_callback_handle_;

  rclcpp::Subscription<nav_msgs::msg::Odometry>::SharedPtr odom_sub_;
  std::vector<rclcpp::Subscription<fs_msgs::msg::Track>::SharedPtr> track_subs_;
  std::vector<rclcpp::Subscription<fs_msgs::msg::ExtraInfo>::SharedPtr> extra_info_subs_;
  rclcpp::Publisher<fs_msgs::msg::ControlCommand>::SharedPtr control_pub_;
  rclcpp::Publisher<fs_msgs::msg::ControllerProbe>::SharedPtr controller_probe_pub_;
  rclcpp::Publisher<std_msgs::msg::Bool>::SharedPtr safety_stop_state_pub_;
  rclcpp::Service<fs_msgs::srv::SetRaceline>::SharedPtr set_raceline_srv_;
  rclcpp::Service<fs_msgs::srv::GetRaceline>::SharedPtr get_raceline_srv_;
  rclcpp::Service<fs_msgs::srv::SetSafetyStop>::SharedPtr set_safety_stop_srv_;
  rclcpp::Service<fs_msgs::srv::GetSafetyStop>::SharedPtr get_safety_stop_srv_;
  rclcpp::TimerBase::SharedPtr control_timer_;

  mutable std::mutex state_mutex_;

  nav_msgs::msg::Odometry::SharedPtr last_odom_;
  rclcpp::Time last_odom_time_;
  rclcpp::Time node_start_time_;
  bool odom_received_{false};
  bool odom_timeout_warned_{false};
  bool competition_mode_warned_{false};
  int max_laps_{-1};
  std::atomic<bool> max_laps_reached_{false};
  std::atomic<bool> manual_safety_stop_engaged_{true};

  PurePursuit pure_pursuit_;
  LongitudinalController longitudinal_;
  VehicleInfo vehicle_info_;
  Trajectory trajectory_;
  bool has_valid_trajectory_{false};
  std_msgs::msg::Header raceline_header_;
  std::vector<geometry_msgs::msg::Point> current_centerline_;
  std::vector<geometry_msgs::msg::Point> raceline_;
  std::string raceline_metadata_json_{"{}"};
  double trajectory_total_length_{0.0};
  std::vector<SegmentOverrideSet> segment_overrides_;

  // Parameters
  double target_speed_mps_{3.0};
  double control_rate_hz_{50.0};
  double max_steer_rad_{0.6};
  double max_steer_rate_rad_per_s_{3.0};
  double max_throttle_{0.35};
  double max_brake_{1.0};
  double throttle_kp_{0.30};
  double throttle_ki_{0.10};
  double brake_kp_{0.50};
  double brake_ki_{0.10};
  double i_max_{1.0};
  double brake_deadband_{0.20};
  double odom_timeout_sec_{0.5};
  double resampling_ds_{0.1};

  double last_steering_{0.0};
};

}  // namespace dv_path_follower
