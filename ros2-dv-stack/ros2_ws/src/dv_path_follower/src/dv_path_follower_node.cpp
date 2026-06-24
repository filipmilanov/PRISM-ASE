#include "dv_path_follower/dv_path_follower_node.hpp"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <nlohmann/json.hpp>
#include <optional>
#include <string>
#include <vector>

using namespace std::chrono_literals;

namespace dv_path_follower
{
namespace
{

std::string validation_result_to_reason(
  TrackValidationResult result, const std::string & name)
{
  switch (result) {
    case TrackValidationResult::OK:
      return "";
    case TrackValidationResult::EMPTY_CENTERLINE:
      return name + " is empty";
    case TrackValidationResult::TOO_FEW_POINTS:
      return name + " must contain at least 4 points";
    case TrackValidationResult::NOT_CLOSED:
      return name + " must be closed (last point equals first point)";
    case TrackValidationResult::NON_FINITE_COORDINATES:
      return name + " contains non-finite coordinates";
    case TrackValidationResult::WRONG_FRAME_ID:
      return name + " header.frame_id must be fsds/map";
  }
  return name + " validation failed";
}

bool is_valid_json(const std::string & value, std::string & reason)
{
  try {
    const auto parsed = nlohmann::json::parse(value);
    (void)parsed;
    return true;
  } catch (const nlohmann::json::parse_error & ex) {
    reason = std::string("metadata_json is malformed: ") + ex.what();
    return false;
  }
}

bool point_equal(
  const geometry_msgs::msg::Point & lhs,
  const geometry_msgs::msg::Point & rhs)
{
  constexpr double kTolerance = 1e-9;
  return std::abs(lhs.x - rhs.x) <= kTolerance &&
         std::abs(lhs.y - rhs.y) <= kTolerance &&
         std::abs(lhs.z - rhs.z) <= kTolerance;
}

}  // namespace

DvPathFollowerNode::DvPathFollowerNode(const rclcpp::NodeOptions & options)
: Node("dv_path_follower", options)
{
  node_start_time_ = this->now();
  // --- Declare parameters ---

  // Pure Pursuit
  this->declare_parameter("ld_velocity_ratio", 2.4);
  this->declare_parameter("ld_lateral_error_ratio", 3.6);
  this->declare_parameter("ld_curvature_ratio", 120.0);
  this->declare_parameter("long_ld_lateral_error_threshold", 0.5);
  this->declare_parameter("min_lookahead_distance", 4.35);
  this->declare_parameter("max_lookahead_distance", 15.0);
  this->declare_parameter("converged_steer_rad", 0.1);
  this->declare_parameter("reverse_min_lookahead_distance", 7.0);
  this->declare_parameter("prediction_ds", 0.3);
  this->declare_parameter("prediction_distance_length", 21.0);
  this->declare_parameter("curvature_calculation_distance", 4.0);
  this->declare_parameter("enable_path_smoothing", false);
  this->declare_parameter("path_filter_moving_ave_num", 25);

  // DV wrapper
  this->declare_parameter("target_speed_mps", 3.0);
  this->declare_parameter("control_rate_hz", 50.0);
  this->declare_parameter("max_steer_rad", 0.6);
  this->declare_parameter("max_steer_rate_rad_per_s", 3.0);
  this->declare_parameter("max_throttle", 0.35);
  this->declare_parameter("max_brake", 1.0);
  this->declare_parameter("throttle_kp", 0.30);
  this->declare_parameter("throttle_ki", 0.10);
  this->declare_parameter("brake_kp", 0.50);
  this->declare_parameter("brake_ki", 0.10);
  this->declare_parameter("i_max", 1.0);
  this->declare_parameter("brake_deadband", 0.20);
  this->declare_parameter("odom_timeout_sec", 0.5);
  this->declare_parameter("resampling_ds", 0.1);
  this->declare_parameter("max_laps", -1);
  this->declare_parameter("segment_overrides_json", "[]");

  // --- Read initial parameter values ---
  target_speed_mps_        = this->get_parameter("target_speed_mps").as_double();
  control_rate_hz_         = this->get_parameter("control_rate_hz").as_double();
  max_steer_rad_           = this->get_parameter("max_steer_rad").as_double();
  max_steer_rate_rad_per_s_= this->get_parameter("max_steer_rate_rad_per_s").as_double();
  max_throttle_            = this->get_parameter("max_throttle").as_double();
  max_brake_               = this->get_parameter("max_brake").as_double();
  throttle_kp_             = this->get_parameter("throttle_kp").as_double();
  throttle_ki_             = this->get_parameter("throttle_ki").as_double();
  brake_kp_                = this->get_parameter("brake_kp").as_double();
  brake_ki_                = this->get_parameter("brake_ki").as_double();
  i_max_                   = this->get_parameter("i_max").as_double();
  brake_deadband_          = this->get_parameter("brake_deadband").as_double();
  odom_timeout_sec_        = this->get_parameter("odom_timeout_sec").as_double();
  resampling_ds_           = this->get_parameter("resampling_ds").as_double();
  max_laps_                = this->get_parameter("max_laps").as_int();

  // --- Load vehicle info ---
  // Load vehicle geometry from YAML (path matches the --params-file in the Docker CMD)
  vehicle_info_ = load_vehicle_info("/opt/dv/config/vehicle_info.param.yaml");

  // Validate max_steer_rad against vehicle max_steer_angle
  if (max_steer_rad_ > vehicle_info_.max_steer_angle) {
    RCLCPP_WARN_STREAM(this->get_logger(),
      "max_steer_rad (" << max_steer_rad_
      << ") > vehicle max_steer_angle (" << vehicle_info_.max_steer_angle
      << "), clamping");
    max_steer_rad_ = vehicle_info_.max_steer_angle;
  }

  std::string segment_overrides_reason;
  if (!parse_segment_overrides_json(
        this->get_parameter("segment_overrides_json").as_string(),
        vehicle_info_.max_steer_angle, segment_overrides_, segment_overrides_reason)) {
    RCLCPP_WARN_STREAM(this->get_logger(),
      "Ignoring initial segment_overrides_json: " << segment_overrides_reason);
    segment_overrides_.clear();
  }

  // --- Configure Pure Pursuit ---
  pure_pursuit_.setWheelBase(vehicle_info_.wheel_base);
  pure_pursuit_.setLookaheadGains(
    this->get_parameter("ld_velocity_ratio").as_double(),
    this->get_parameter("ld_lateral_error_ratio").as_double(),
    this->get_parameter("ld_curvature_ratio").as_double());
  pure_pursuit_.setLookaheadBounds(
    this->get_parameter("min_lookahead_distance").as_double(),
    this->get_parameter("max_lookahead_distance").as_double());
  pure_pursuit_.setLongLateralErrorThreshold(
    this->get_parameter("long_ld_lateral_error_threshold").as_double());
  pure_pursuit_.setConvergedSteerRad(
    this->get_parameter("converged_steer_rad").as_double());
  pure_pursuit_.setPredictionParams(
    this->get_parameter("prediction_ds").as_double(),
    this->get_parameter("prediction_distance_length").as_double());
  pure_pursuit_.setResamplingDs(
    this->get_parameter("resampling_ds").as_double());
  pure_pursuit_.setCurvatureCalcDistance(
    this->get_parameter("curvature_calculation_distance").as_double());
  pure_pursuit_.setPathSmoothing(
    this->get_parameter("enable_path_smoothing").as_bool(),
    this->get_parameter("path_filter_moving_ave_num").as_int());

  // --- Configure Longitudinal Controller ---
  longitudinal_.setThrottleGains(throttle_kp_, throttle_ki_);
  longitudinal_.setBrakeGains(brake_kp_, brake_ki_);
  longitudinal_.setIMax(i_max_);
  longitudinal_.setBrakeDeadband(brake_deadband_);
  longitudinal_.setMaxActuators(max_throttle_, max_brake_);

  // --- Parameter callback ---
  param_callback_handle_ = this->add_on_set_parameters_callback(
    [this](const std::vector<rclcpp::Parameter> & params) {
      return this->on_set_parameters(params);
    });

  // --- Subscribers ---
  // BEST_EFFORT matches the bridge publisher: drops stale odometry samples
  // on a congested link.
  auto odom_qos = rclcpp::QoS(10).best_effort().durability_volatile();
  odom_sub_ = this->create_subscription<nav_msgs::msg::Odometry>(
    "/fsds/testing_only/odom", odom_qos,
    [this](nav_msgs::msg::Odometry::SharedPtr msg) { odom_callback(std::move(msg)); });

  auto track_qos = rclcpp::QoS(1).reliable().transient_local();
  track_subs_.push_back(this->create_subscription<fs_msgs::msg::Track>(
    "/fsds/testing_only/track", track_qos,
    [this](fs_msgs::msg::Track::SharedPtr msg) { track_callback(std::move(msg)); }));
  track_subs_.push_back(this->create_subscription<fs_msgs::msg::Track>(
    "/fsds/prism/testing_only/track", track_qos,
    [this](fs_msgs::msg::Track::SharedPtr msg) { track_callback(std::move(msg)); }));

  set_raceline_srv_ = this->create_service<fs_msgs::srv::SetRaceline>(
    "~/set_raceline",
    [this](
      const std::shared_ptr<fs_msgs::srv::SetRaceline::Request> request,
      std::shared_ptr<fs_msgs::srv::SetRaceline::Response> response) {
      set_raceline_callback(request, response);
    });
  get_raceline_srv_ = this->create_service<fs_msgs::srv::GetRaceline>(
    "~/get_raceline",
    [this](
      const std::shared_ptr<fs_msgs::srv::GetRaceline::Request> request,
      std::shared_ptr<fs_msgs::srv::GetRaceline::Response> response) {
      get_raceline_callback(request, response);
    });
  auto safety_stop_qos = rclcpp::QoS(rclcpp::KeepLast(1)).reliable().durability_volatile();
  set_safety_stop_srv_ = this->create_service<fs_msgs::srv::SetSafetyStop>(
    "~/set_safety_stop",
    [this](
      const std::shared_ptr<fs_msgs::srv::SetSafetyStop::Request> request,
      std::shared_ptr<fs_msgs::srv::SetSafetyStop::Response> response) {
      set_safety_stop_callback(request, response);
    },
    safety_stop_qos);
  get_safety_stop_srv_ = this->create_service<fs_msgs::srv::GetSafetyStop>(
    "~/get_safety_stop",
    [this](
      const std::shared_ptr<fs_msgs::srv::GetSafetyStop::Request> request,
      std::shared_ptr<fs_msgs::srv::GetSafetyStop::Response> response) {
      get_safety_stop_callback(request, response);
    },
    safety_stop_qos);

  // --- Limited-laps mode (max_laps > 0) ---
  if (max_laps_ > 0) {
    auto extra_info_qos = rclcpp::QoS(10).reliable().durability_volatile();
    extra_info_subs_.push_back(this->create_subscription<fs_msgs::msg::ExtraInfo>(
      "/fsds/testing_only/extra_info", extra_info_qos,
      [this](fs_msgs::msg::ExtraInfo::SharedPtr msg) { extra_info_callback(std::move(msg)); }));
    extra_info_subs_.push_back(this->create_subscription<fs_msgs::msg::ExtraInfo>(
      "/fsds/prism/testing_only/extra_info", extra_info_qos,
      [this](fs_msgs::msg::ExtraInfo::SharedPtr msg) { extra_info_callback(std::move(msg)); }));
    RCLCPP_INFO_STREAM(this->get_logger(),
      "Limited-laps mode enabled (max_laps=" << max_laps_ << "): will safe-stop after lap threshold");
  }

  // --- Publishers ---
  control_pub_ = this->create_publisher<fs_msgs::msg::ControlCommand>(
    "/fsds/control_command", rclcpp::QoS(1).reliable());
  controller_probe_pub_ = this->create_publisher<fs_msgs::msg::ControllerProbe>(
    "/fsds/testing_only/controller_probe", rclcpp::QoS(1).reliable());
  safety_stop_state_pub_ = this->create_publisher<std_msgs::msg::Bool>(
    "~/safety_stop_state", rclcpp::QoS(1).reliable().transient_local());
  publish_safety_stop_state();

  // --- Control timer ---
  recreate_control_timer();

  RCLCPP_INFO_STREAM(this->get_logger(),
    "dv_path_follower node started, wheel_base=" << vehicle_info_.wheel_base
    << "m, max_steer_angle=" << vehicle_info_.max_steer_angle << "rad");
}

void DvPathFollowerNode::odom_callback(nav_msgs::msg::Odometry::SharedPtr msg)
{
  std::lock_guard<std::mutex> lock(state_mutex_);
  last_odom_ = std::move(msg);
  last_odom_time_ = this->now();
  odom_received_ = true;
  odom_timeout_warned_ = false;
  competition_mode_warned_ = false;
}

void DvPathFollowerNode::track_callback(fs_msgs::msg::Track::SharedPtr msg)
{
  auto result = validate_track(*msg);
  if (result != TrackValidationResult::OK) {
    RCLCPP_WARN_STREAM(this->get_logger(),
      "Track validation failed: " << validation_result_to_reason(result, "centerline"));
    return;
  }

  size_t trajectory_size = 0;
  bool is_new_track = false;

  {
    std::lock_guard<std::mutex> lock(state_mutex_);
    is_new_track = is_new_centerline_locked(msg->centerline);
    if (is_new_track) {
      node_start_time_ = this->now();
      max_laps_reached_.store(false);
      current_centerline_ = msg->centerline;
      apply_raceline_locked(msg->header, current_centerline_, "{}");
      trajectory_size = trajectory_.size();
    } else {
      trajectory_size = trajectory_.size();
    }
  }

  if (is_new_track) {
    RCLCPP_INFO_STREAM(this->get_logger(),
      "Received new valid track with " << msg->centerline.size()
      << " centerline points; raceline reset to centerline with "
      << trajectory_size << " trajectory points");
  } else {
    RCLCPP_DEBUG_STREAM(this->get_logger(),
      "Received unchanged track; preserving raceline override with "
      << trajectory_size << " trajectory points");
  }
}

void DvPathFollowerNode::set_raceline_callback(
  const std::shared_ptr<fs_msgs::srv::SetRaceline::Request> request,
  std::shared_ptr<fs_msgs::srv::SetRaceline::Response> response)
{
  const auto result = validate_closed_polyline(request->header.frame_id, request->raceline);
  if (result != TrackValidationResult::OK) {
    response->successful = false;
    response->reason = validation_result_to_reason(result, "raceline");
    return;
  }

  std::string reason;
  if (!is_valid_json(request->metadata_json, reason)) {
    response->successful = false;
    response->reason = reason;
    return;
  }

  size_t trajectory_size = 0;
  {
    std::lock_guard<std::mutex> lock(state_mutex_);
    apply_raceline_locked(request->header, request->raceline, request->metadata_json);
    trajectory_size = trajectory_.size();
  }

  response->successful = true;
  response->reason = "";
  RCLCPP_INFO_STREAM(this->get_logger(),
    "Updated raceline with " << request->raceline.size()
    << " points, " << trajectory_size << " trajectory points");
}

void DvPathFollowerNode::get_raceline_callback(
  const std::shared_ptr<fs_msgs::srv::GetRaceline::Request> request,
  std::shared_ptr<fs_msgs::srv::GetRaceline::Response> response)
{
  (void)request;

  std::lock_guard<std::mutex> lock(state_mutex_);
  if (raceline_.empty()) {
    response->successful = false;
    response->reason = "raceline is not available; no track or raceline has been loaded";
    response->metadata_json = "{}";
    return;
  }

  response->successful = true;
  response->reason = "";
  response->header = raceline_header_;
  response->raceline = raceline_;
  response->metadata_json = raceline_metadata_json_;
}

void DvPathFollowerNode::set_safety_stop_callback(
  const std::shared_ptr<fs_msgs::srv::SetSafetyStop::Request> request,
  std::shared_ptr<fs_msgs::srv::SetSafetyStop::Response> response)
{
  manual_safety_stop_engaged_.store(request->engage);
  publish_safety_stop_state();

  response->successful = true;
  response->reason = "";
  response->engaged = request->engage;

  if (request->engage) {
    double steering_cmd = 0.0;
    {
      std::lock_guard<std::mutex> lock(state_mutex_);
      steering_cmd = last_steering_;
    }
    publish_safe_stop(4, steering_cmd, 0.0);  // SAFE_STOP_MANUAL
  }

  RCLCPP_WARN_STREAM(this->get_logger(),
    "Manual safety stop " << (request->engage ? "engaged" : "disengaged"));
}

void DvPathFollowerNode::get_safety_stop_callback(
  const std::shared_ptr<fs_msgs::srv::GetSafetyStop::Request> request,
  std::shared_ptr<fs_msgs::srv::GetSafetyStop::Response> response)
{
  (void)request;

  response->successful = true;
  response->reason = "";
  response->engaged = manual_safety_stop_engaged_.load();
}

void DvPathFollowerNode::publish_safety_stop_state()
{
  if (!safety_stop_state_pub_) {
    return;
  }
  std_msgs::msg::Bool msg;
  msg.data = manual_safety_stop_engaged_.load();
  safety_stop_state_pub_->publish(msg);
}

void DvPathFollowerNode::extra_info_callback(fs_msgs::msg::ExtraInfo::SharedPtr msg)
{
  if (msg->doo_counter > 0) {
    bool expected = false;
    if (max_laps_reached_.compare_exchange_strong(expected, true)) {
      RCLCPP_INFO_STREAM(this->get_logger(),
        "DNF: doo_counter=" << msg->doo_counter
        << ", latching safe-stop");
    }
    return;
  }

  if (std::floor(msg->laps) >= max_laps_) {
    bool expected = false;
    if (max_laps_reached_.compare_exchange_strong(expected, true)) {
      RCLCPP_INFO_STREAM(this->get_logger(),
        "max_laps reached (laps=" << msg->laps
        << ", max_laps=" << max_laps_ << ", doo_counter=" << msg->doo_counter
        << "), latching safe-stop");
    }
  }
}

void DvPathFollowerNode::control_timer_callback()
{
  // --- Manual safety stop service latch ---
  if (manual_safety_stop_engaged_.load()) {
    double steering_cmd = 0.0;
    {
      std::lock_guard<std::mutex> lock(state_mutex_);
      steering_cmd = last_steering_;
    }
    publish_safe_stop(4, steering_cmd, 0.0);  // SAFE_STOP_MANUAL
    return;
  }

  // --- One-lap completed latch (test-only) ---
  if (max_laps_reached_.load()) {
    publish_safe_stop(2);  // SAFE_STOP_MAX_LAPS
    return;
  }

  // --- Determine dt ---
  auto period = std::chrono::duration<double>(1.0 / control_rate_hz_);
  double dt = period.count();

  // --- Check safety ---
  bool odom_ok = is_odom_valid();
  bool track_ok = is_track_valid();
  if (!odom_ok || !track_ok) {
    uint8_t mode = !odom_ok ? 1 : 3;  // SAFE_STOP_ODOM_TIMEOUT : SAFE_STOP_NO_TRAJECTORY
    if (odom_received_ && !odom_ok && !track_ok) {
      if (!odom_timeout_warned_) {
        RCLCPP_ERROR_STREAM_THROTTLE(this->get_logger(), *this->get_clock(), 5000,
          "Odom timeout (" << odom_timeout_sec_ << "s) — safe stop engaged");
        odom_timeout_warned_ = true;
      }
    } else if (!odom_received_ &&
               (this->now() - node_start_time_).seconds() >= odom_timeout_sec_ &&
               !competition_mode_warned_) {
      RCLCPP_ERROR_STREAM(this->get_logger(),
        "No odometry received after " << odom_timeout_sec_
        << "s. If FSDS_BRIDGE_COMPETITION_MODE is true, set it to false "
        "to enable /fsds/testing_only/odom and /fsds/testing_only/track.");
      competition_mode_warned_ = true;
    } else {
      RCLCPP_WARN_STREAM_THROTTLE(this->get_logger(), *this->get_clock(), 1000,
        "Safe-stop engaged: odom_valid=" << odom_ok
        << " track_valid=" << track_ok
        << " odom_received=" << odom_received_
        << " elapsed=" << (this->now() - node_start_time_).seconds() << "s");
    }
    publish_safe_stop(mode);
    return;
  }

  // --- Get current state ---
  double vehicle_x, vehicle_y, vehicle_yaw, current_speed;
  EffectiveControlParams effective_params;
  {
    std::lock_guard<std::mutex> lock(state_mutex_);
    if (!last_odom_) {
      publish_safe_stop(1);  // SAFE_STOP_ODOM_TIMEOUT
      return;
    }
    vehicle_x = last_odom_->pose.pose.position.x;
    vehicle_y = last_odom_->pose.pose.position.y;

    // Extract yaw from quaternion
    double qx = last_odom_->pose.pose.orientation.x;
    double qy = last_odom_->pose.pose.orientation.y;
    double qz = last_odom_->pose.pose.orientation.z;
    double qw = last_odom_->pose.pose.orientation.w;
    double siny = 2.0 * (qw * qz + qx * qy);
    double cosy = 1.0 - 2.0 * (qy * qy + qz * qz);
    vehicle_yaw = std::atan2(siny, cosy);

    double vx = last_odom_->twist.twist.linear.x;
    double vy = last_odom_->twist.twist.linear.y;
    current_speed = std::hypot(vx, vy);

    effective_params = current_global_control_params();
    if (trajectory_total_length_ > 0.0) {
      const double lap_s = pure_pursuit_.getLastArcLengthPosition() / trajectory_total_length_;
      const SegmentOverrideSet * active = find_segment_containing(segment_overrides_, lap_s);
      effective_params = apply_segment_override(effective_params, active);
    }
  }

  // Nan guard: protect against corrupted odometry
  if (!std::isfinite(current_speed) || !std::isfinite(vehicle_x) ||
      !std::isfinite(vehicle_y) || !std::isfinite(vehicle_yaw)) {
    publish_safe_stop(1);  // SAFE_STOP_ODOM_TIMEOUT (corrupted odometry)
    return;
  }

  // --- Pure Pursuit steering ---
  double steering_raw = pure_pursuit_.computeSteering(
    vehicle_x, vehicle_y, vehicle_yaw, current_speed,
    effective_params.ld_velocity_ratio,
    effective_params.ld_lateral_error_ratio,
    effective_params.ld_curvature_ratio);

  // Pure Pursuit delta is positive-left in the REP 103 vehicle frame; FSDS
  // ControlCommand uses -1 left, +1 right.
  double steering_cmd = -steering_raw / effective_params.max_steer_rad;
  steering_cmd = std::clamp(steering_cmd, -1.0, 1.0);

  // --- Slew-rate limit ---
  double max_delta_per_tick = max_steer_rate_rad_per_s_ / effective_params.max_steer_rad * dt;
  double delta_steer = steering_cmd - last_steering_;
  if (delta_steer > max_delta_per_tick) {
    steering_cmd = last_steering_ + max_delta_per_tick;
  } else if (delta_steer < -max_delta_per_tick) {
    steering_cmd = last_steering_ - max_delta_per_tick;
  }
  last_steering_ = steering_cmd;

  // --- Longitudinal control ---
  auto ctrl = longitudinal_.computeControl(
    effective_params.target_speed_mps, current_speed, dt,
    effective_params.throttle_kp, effective_params.throttle_ki,
    effective_params.brake_kp, effective_params.brake_ki,
    effective_params.max_throttle, effective_params.max_brake);

  // --- Publish ---
  fs_msgs::msg::ControlCommand cmd_msg;
  cmd_msg.header.stamp = this->now();
  cmd_msg.header.frame_id = "fsds/FSCar";
  cmd_msg.throttle = ctrl.throttle;
  cmd_msg.steering = steering_cmd;
  cmd_msg.brake = ctrl.brake;

  control_pub_->publish(cmd_msg);

  // --- Publish controller debug telemetry ---
  {
    fs_msgs::msg::ControllerProbe probe_msg;
    probe_msg.header.stamp = this->now();
    probe_msg.header.frame_id = "fsds/FSCar";
    probe_msg.cross_track_error = pure_pursuit_.getLastCrossTrackError();
    probe_msg.heading_error = pure_pursuit_.getLastHeadingError();
    probe_msg.speed_error = longitudinal_.getLastSpeedError();
    probe_msg.lookahead_distance = pure_pursuit_.getLastLookaheadDistance();
    probe_msg.path_curvature = pure_pursuit_.getLastPathCurvature();
    probe_msg.arc_length_position = pure_pursuit_.getLastArcLengthPosition();
    probe_msg.current_speed_mps = current_speed;
    probe_msg.target_speed_mps = effective_params.target_speed_mps;
    probe_msg.steering_cmd = steering_cmd;
    probe_msg.steering_raw_rad = pure_pursuit_.getLastRawSteering();
    probe_msg.throttle_cmd = ctrl.throttle;
    probe_msg.brake_cmd = ctrl.brake;
    probe_msg.integrator = longitudinal_.getIntegratorState();
    probe_msg.longitudinal_saturated = longitudinal_.getLastSaturated();
    probe_msg.controller_mode = 0;  // NORMAL
    controller_probe_pub_->publish(probe_msg);
  }
}

rcl_interfaces::msg::SetParametersResult
DvPathFollowerNode::on_set_parameters(const std::vector<rclcpp::Parameter> & params)
{
  rcl_interfaces::msg::SetParametersResult result;
  result.successful = true;

  double new_min_ld = this->get_parameter("min_lookahead_distance").as_double();
  double new_max_ld = this->get_parameter("max_lookahead_distance").as_double();
  std::optional<std::vector<SegmentOverrideSet>> new_segment_overrides;
  for (const auto & param : params) {
    const auto & name = param.get_name();
    if (name == "min_lookahead_distance") {
      new_min_ld = param.as_double();
    } else if (name == "max_lookahead_distance") {
      new_max_ld = param.as_double();
    } else if (name == "segment_overrides_json") {
      if (param.get_type() != rclcpp::ParameterType::PARAMETER_STRING) {
        rcl_interfaces::msg::SetParametersResult result;
        result.successful = false;
        result.reason = "segment_overrides_json must be a string";
        return result;
      }
      std::vector<SegmentOverrideSet> parsed;
      std::string reason;
      if (!parse_segment_overrides_json(
            param.as_string(), vehicle_info_.max_steer_angle, parsed, reason)) {
        rcl_interfaces::msg::SetParametersResult result;
        result.successful = false;
        result.reason = reason;
        return result;
      }
      new_segment_overrides = std::move(parsed);
    }
  }

  auto reject = [&result](const std::string & reason) {
    result.successful = false;
    result.reason = reason;
    return result;
  };

  for (const auto & param : params) {
    const auto & name = param.get_name();

    if (name == "segment_overrides_json") {
      if (param.get_type() != rclcpp::ParameterType::PARAMETER_STRING) {
        return reject("segment_overrides_json must be a string");
      }
    } else if (name == "ld_velocity_ratio" ||
        name == "ld_lateral_error_ratio" ||
        name == "ld_curvature_ratio" ||
        name == "long_ld_lateral_error_threshold" ||
        name == "min_lookahead_distance" ||
        name == "max_lookahead_distance" ||
        name == "converged_steer_rad" ||
        name == "reverse_min_lookahead_distance" ||
        name == "prediction_distance_length" ||
        name == "curvature_calculation_distance") {
      if (param.as_double() < 0.0) {
        return reject(name + " must be >= 0");
      }
    } else if (name == "max_steer_rad") {
      if (param.as_double() <= 0.0 || param.as_double() > vehicle_info_.max_steer_angle) {
        return reject("max_steer_rad must be > 0 and <= max_steer_angle ("
                      + std::to_string(vehicle_info_.max_steer_angle) + ")");
      }
    } else if (name == "control_rate_hz") {
      if (param.as_double() <= 0.0) {
        return reject("control_rate_hz must be > 0");
      }
    } else if (name == "resampling_ds" || name == "prediction_ds") {
      if (param.as_double() <= 0.0) {
        return reject(name + " must be > 0");
      }
    } else if (name == "max_throttle" || name == "max_brake") {
      double v = param.as_double();
      if (v < 0.0 || v > 1.0) {
        return reject(name + " must be in [0, 1]");
      }
    } else if (name == "max_steer_rate_rad_per_s") {
      double v = param.as_double();
      if (v <= 0.0 || v > 10.0) {
        return reject("max_steer_rate_rad_per_s must be in (0, 10]");
      }
    } else if (name == "odom_timeout_sec") {
      if (param.as_double() <= 0.0) {
        return reject(name + " must be > 0");
      }
    } else if (name == "i_max" || name == "brake_deadband" ||
               name == "target_speed_mps" || name == "throttle_kp" ||
               name == "throttle_ki" || name == "brake_kp" ||
               name == "brake_ki") {
      if (param.as_double() < 0.0) {
        return reject(name + " must be >= 0");
      }
    } else if (name == "path_filter_moving_ave_num") {
      if (param.as_int() < 1) {
        return reject("path_filter_moving_ave_num must be >= 1");
      }
    }
  }

  if (new_max_ld < new_min_ld) {
    return reject("max_lookahead_distance must be >= min_lookahead_distance");
  }

  std::lock_guard<std::mutex> apply_lock(state_mutex_);
  if (new_segment_overrides.has_value()) {
    segment_overrides_ = std::move(*new_segment_overrides);
  }

  for (const auto & param : params) {
    const auto & name = param.get_name();
    // Apply parameter
    if (name == "ld_velocity_ratio") {
      pure_pursuit_.setLookaheadGains(param.as_double(),
        pure_pursuit_.getLookaheadLateralErrorRatio(),
        pure_pursuit_.getLookaheadCurvatureRatio());
    } else if (name == "ld_lateral_error_ratio") {
      pure_pursuit_.setLookaheadGains(
        pure_pursuit_.getLookaheadVelocityRatio(),
        param.as_double(),
        pure_pursuit_.getLookaheadCurvatureRatio());
    } else if (name == "ld_curvature_ratio") {
      pure_pursuit_.setLookaheadGains(
        pure_pursuit_.getLookaheadVelocityRatio(),
        pure_pursuit_.getLookaheadLateralErrorRatio(),
        param.as_double());
    } else if (name == "long_ld_lateral_error_threshold") {
      pure_pursuit_.setLongLateralErrorThreshold(param.as_double());
    } else if (name == "min_lookahead_distance") {
      pure_pursuit_.setLookaheadBounds(new_min_ld, new_max_ld);
    } else if (name == "max_lookahead_distance") {
      pure_pursuit_.setLookaheadBounds(new_min_ld, new_max_ld);
    } else if (name == "converged_steer_rad") {
      pure_pursuit_.setConvergedSteerRad(param.as_double());
    } else if (name == "prediction_ds") {
      pure_pursuit_.setPredictionParams(param.as_double(),
        this->get_parameter("prediction_distance_length").as_double());
    } else if (name == "prediction_distance_length") {
      pure_pursuit_.setPredictionParams(
        this->get_parameter("prediction_ds").as_double(), param.as_double());
    } else if (name == "curvature_calculation_distance") {
      pure_pursuit_.setCurvatureCalcDistance(param.as_double());
    } else if (name == "enable_path_smoothing") {
      pure_pursuit_.setPathSmoothing(param.as_bool(),
        this->get_parameter("path_filter_moving_ave_num").as_int());
    } else if (name == "path_filter_moving_ave_num") {
      pure_pursuit_.setPathSmoothing(
        this->get_parameter("enable_path_smoothing").as_bool(), param.as_int());
    } else if (name == "resampling_ds") {
      resampling_ds_ = param.as_double();
      pure_pursuit_.setResamplingDs(resampling_ds_);
    } else if (name == "target_speed_mps") {
      target_speed_mps_ = param.as_double();
    } else if (name == "control_rate_hz") {
      control_rate_hz_ = param.as_double();
      recreate_control_timer();
    } else if (name == "max_steer_rad") {
      max_steer_rad_ = param.as_double();
    } else if (name == "max_steer_rate_rad_per_s") {
      max_steer_rate_rad_per_s_ = param.as_double();
    } else if (name == "max_throttle") {
      max_throttle_ = param.as_double();
      longitudinal_.setMaxActuators(max_throttle_, max_brake_);
    } else if (name == "max_brake") {
      max_brake_ = param.as_double();
      longitudinal_.setMaxActuators(max_throttle_, max_brake_);
    } else if (name == "throttle_kp") {
      throttle_kp_ = param.as_double();
      longitudinal_.setThrottleGains(throttle_kp_, throttle_ki_);
    } else if (name == "throttle_ki") {
      throttle_ki_ = param.as_double();
      longitudinal_.setThrottleGains(throttle_kp_, throttle_ki_);
    } else if (name == "brake_kp") {
      brake_kp_ = param.as_double();
      longitudinal_.setBrakeGains(brake_kp_, brake_ki_);
    } else if (name == "brake_ki") {
      brake_ki_ = param.as_double();
      longitudinal_.setBrakeGains(brake_kp_, brake_ki_);
    } else if (name == "i_max") {
      i_max_ = param.as_double();
      longitudinal_.setIMax(i_max_);
    } else if (name == "brake_deadband") {
      brake_deadband_ = param.as_double();
      longitudinal_.setBrakeDeadband(brake_deadband_);
    } else if (name == "odom_timeout_sec") {
      odom_timeout_sec_ = param.as_double();
    }
  }

  return result;
}

void DvPathFollowerNode::apply_raceline_locked(
  const std_msgs::msg::Header & header,
  const std::vector<geometry_msgs::msg::Point> & raceline,
  const std::string & metadata_json)
{
  Trajectory traj = closed_polyline_to_trajectory(
    raceline, resampling_ds_, target_speed_mps_);

  pure_pursuit_.setTrajectory(traj);
  trajectory_ = std::move(traj);
  has_valid_trajectory_ = true;
  raceline_header_ = header;
  raceline_ = raceline;
  raceline_metadata_json_ = metadata_json;
  trajectory_total_length_ = closed_polyline_length(raceline_);
}

bool DvPathFollowerNode::is_new_centerline_locked(
  const std::vector<geometry_msgs::msg::Point> & centerline) const
{
  if (centerline.size() != current_centerline_.size()) {
    return true;
  }
  for (size_t i = 0; i < centerline.size(); ++i) {
    if (!point_equal(centerline[i], current_centerline_[i])) {
      return true;
    }
  }
  return false;
}

EffectiveControlParams DvPathFollowerNode::current_global_control_params() const
{
  EffectiveControlParams params;
  params.target_speed_mps = target_speed_mps_;
  params.ld_velocity_ratio = pure_pursuit_.getLookaheadVelocityRatio();
  params.ld_lateral_error_ratio = pure_pursuit_.getLookaheadLateralErrorRatio();
  params.ld_curvature_ratio = pure_pursuit_.getLookaheadCurvatureRatio();
  params.throttle_kp = throttle_kp_;
  params.throttle_ki = throttle_ki_;
  params.brake_kp = brake_kp_;
  params.brake_ki = brake_ki_;
  params.max_throttle = max_throttle_;
  params.max_brake = max_brake_;
  params.max_steer_rad = max_steer_rad_;
  return params;
}

bool DvPathFollowerNode::is_odom_valid() const
{
  std::lock_guard<std::mutex> lock(state_mutex_);
  if (!odom_received_ || !last_odom_) return false;
  auto elapsed = this->now() - last_odom_time_;
  return elapsed.seconds() < odom_timeout_sec_;
}

bool DvPathFollowerNode::is_track_valid() const
{
  std::lock_guard<std::mutex> lock(state_mutex_);
  return has_valid_trajectory_;
}

void DvPathFollowerNode::publish_safe_stop(uint8_t controller_mode)
{
  longitudinal_.reset();
  last_steering_ = 0.0;

  publish_safe_stop(controller_mode, 0.0, target_speed_mps_);
}

void DvPathFollowerNode::publish_safe_stop(
  uint8_t controller_mode, double steering_cmd, double target_speed_mps)
{
  longitudinal_.reset();

  fs_msgs::msg::ControlCommand cmd_msg;
  cmd_msg.header.stamp = this->now();
  cmd_msg.header.frame_id = "fsds/FSCar";
  cmd_msg.throttle = 0.0;
  cmd_msg.steering = steering_cmd;
  cmd_msg.brake = 1.0;

  control_pub_->publish(cmd_msg);

  // --- Publish controller debug telemetry (safe-stop state) ---
  {
    fs_msgs::msg::ControllerProbe probe_msg;
    probe_msg.header.stamp = this->now();
    probe_msg.header.frame_id = "fsds/FSCar";
    probe_msg.cross_track_error = pure_pursuit_.getLastCrossTrackError();
    probe_msg.heading_error = pure_pursuit_.getLastHeadingError();
    probe_msg.speed_error = longitudinal_.getLastSpeedError();
    probe_msg.lookahead_distance = pure_pursuit_.getLastLookaheadDistance();
    probe_msg.path_curvature = pure_pursuit_.getLastPathCurvature();
    probe_msg.arc_length_position = pure_pursuit_.getLastArcLengthPosition();
    probe_msg.current_speed_mps = 0.0;
    probe_msg.target_speed_mps = target_speed_mps;
    probe_msg.steering_cmd = steering_cmd;
    probe_msg.steering_raw_rad = 0.0;
    probe_msg.throttle_cmd = 0.0;
    probe_msg.brake_cmd = 1.0;
    probe_msg.integrator = 0.0;
    probe_msg.longitudinal_saturated = false;
    probe_msg.controller_mode = controller_mode;
    controller_probe_pub_->publish(probe_msg);
  }
}

void DvPathFollowerNode::recreate_control_timer()
{
  if (control_timer_) {
    control_timer_->cancel();
  }
  auto period = std::chrono::duration<double>(1.0 / control_rate_hz_);
  control_timer_ = this->create_wall_timer(period,
    [this]() { control_timer_callback(); });
}

}  // namespace dv_path_follower
