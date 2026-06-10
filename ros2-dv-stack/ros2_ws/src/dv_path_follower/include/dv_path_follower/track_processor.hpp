#pragma once

#include <string>
#include <vector>
#include <fs_msgs/msg/track.hpp>
#include <geometry_msgs/msg/point.hpp>

namespace dv_path_follower
{

struct TrajectoryPoint
{
  double x{0.0};
  double y{0.0};
  double z{0.0};
  double yaw{0.0};
  double longitudinal_velocity_mps{0.0};
  double arc_length_from_start{0.0};
};

using Trajectory = std::vector<TrajectoryPoint>;

enum class TrackValidationResult {
  OK,
  EMPTY_CENTERLINE,
  TOO_FEW_POINTS,
  NOT_CLOSED,
  NON_FINITE_COORDINATES,
  WRONG_FRAME_ID
};

TrackValidationResult validate_track(const fs_msgs::msg::Track & msg);

TrackValidationResult validate_closed_polyline(
    const std::string & frame_id,
    const std::vector<geometry_msgs::msg::Point> & points);

double closed_polyline_length(
    const std::vector<geometry_msgs::msg::Point> & points);

Trajectory closed_polyline_to_trajectory(
    const std::vector<geometry_msgs::msg::Point> & points,
    double resampling_ds,
    double target_speed_mps);

Trajectory centerline_to_trajectory(
    const std::vector<geometry_msgs::msg::Point> & centerline,
    double resampling_ds,
    double target_speed_mps);

}  // namespace dv_path_follower
