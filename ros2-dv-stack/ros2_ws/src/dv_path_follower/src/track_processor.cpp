#include "dv_path_follower/track_processor.hpp"

#include <algorithm>
#include <cmath>
#include <geometry_msgs/msg/point.hpp>
#include <string>

namespace dv_path_follower
{

TrackValidationResult validate_track(const fs_msgs::msg::Track & msg)
{
  return validate_closed_polyline(msg.header.frame_id, msg.centerline);
}

TrackValidationResult validate_closed_polyline(
    const std::string & frame_id,
    const std::vector<geometry_msgs::msg::Point> & points)
{
  if (frame_id != "fsds/map") {
    return TrackValidationResult::WRONG_FRAME_ID;
  }

  if (points.empty()) {
    return TrackValidationResult::EMPTY_CENTERLINE;
  }
  if (points.size() < 4) {
    return TrackValidationResult::TOO_FEW_POINTS;
  }

  for (const auto & p : points) {
    if (!std::isfinite(p.x) || !std::isfinite(p.y) || !std::isfinite(p.z)) {
      return TrackValidationResult::NON_FINITE_COORDINATES;
    }
  }

  double dx = points.front().x - points.back().x;
  double dy = points.front().y - points.back().y;
  if (std::hypot(dx, dy) > 1e-6) {
    return TrackValidationResult::NOT_CLOSED;
  }

  return TrackValidationResult::OK;
}

double closed_polyline_length(
    const std::vector<geometry_msgs::msg::Point> & points)
{
  double total = 0.0;
  for (size_t i = 1; i < points.size(); ++i) {
    const auto & prev = points[i - 1];
    const auto & curr = points[i];
    total += std::hypot(curr.x - prev.x, curr.y - prev.y);
  }
  return total;
}

Trajectory closed_polyline_to_trajectory(
    const std::vector<geometry_msgs::msg::Point> & points,
    double resampling_ds,
    double target_speed_mps)
{
  Trajectory traj;

  if (points.empty()) {
    return traj;
  }

  // Compute cumulative arc length along original closed polyline.
  const size_t n = points.size();
  std::vector<double> arc_len(n, 0.0);
  for (size_t i = 1; i < n; ++i) {
    double dx = points[i].x - points[i - 1].x;
    double dy = points[i].y - points[i - 1].y;
    arc_len[i] = arc_len[i - 1] + std::hypot(dx, dy);
  }
  const double total_length = arc_len.back();

  // Resample at uniform spacing along the closed-loop centerline.
  // Sampling num_points segments over the total arc length naturally
  // avoids a duplicate sample at the first==last seam.
  const size_t num_points = static_cast<size_t>(std::ceil(total_length / resampling_ds));

  auto interpolate = [&](double s) -> std::pair<double, double> {
    // Find segment
    size_t seg = 0;
    for (size_t i = 1; i < n; ++i) {
      if (arc_len[i] >= s) {
        seg = i - 1;
        break;
      }
      seg = i;
    }
    if (seg >= n - 1) {
      return {points.back().x, points.back().y};
    }
    double seg_len = arc_len[seg + 1] - arc_len[seg];
    double t = (seg_len > 1e-12) ? (s - arc_len[seg]) / seg_len : 0.0;
    t = std::clamp(t, 0.0, 1.0);
    return {
      points[seg].x + t * (points[seg + 1].x - points[seg].x),
      points[seg].y + t * (points[seg + 1].y - points[seg].y)
    };
  };

  for (size_t i = 0; i < num_points; ++i) {
    double s = (static_cast<double>(i) / num_points) * total_length;
    auto [px, py] = interpolate(s);

    // Tangent via finite difference
    double s_fwd = std::min(s + 0.01, total_length);
    double s_bwd = std::max(s - 0.01, 0.0);
    auto [fx, fy] = interpolate(s_fwd);
    auto [bx, by] = interpolate(s_bwd);
    double yaw = std::atan2(fy - by, fx - bx);

    TrajectoryPoint tp;
    tp.x = px;
    tp.y = py;
    tp.z = 0.0;
    tp.yaw = yaw;
    tp.longitudinal_velocity_mps = target_speed_mps;
    tp.arc_length_from_start = s;
    traj.push_back(tp);
  }

  return traj;
}

Trajectory centerline_to_trajectory(
    const std::vector<geometry_msgs::msg::Point> & centerline,
    double resampling_ds,
    double target_speed_mps)
{
  return closed_polyline_to_trajectory(centerline, resampling_ds, target_speed_mps);
}

}  // namespace dv_path_follower
