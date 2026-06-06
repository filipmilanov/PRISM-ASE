#include "dv_path_follower/track_processor.hpp"

#include <cmath>
#include <geometry_msgs/msg/point.hpp>

namespace dv_path_follower
{

TrackValidationResult validate_track(const fs_msgs::msg::Track & msg)
{
  if (msg.header.frame_id != "fsds/map") {
    return TrackValidationResult::WRONG_FRAME_ID;
  }

  const auto & cl = msg.centerline;
  if (cl.empty()) {
    return TrackValidationResult::EMPTY_CENTERLINE;
  }
  if (cl.size() < 4) {
    return TrackValidationResult::TOO_FEW_POINTS;
  }

  for (const auto & p : cl) {
    if (!std::isfinite(p.x) || !std::isfinite(p.y) || !std::isfinite(p.z)) {
      return TrackValidationResult::NON_FINITE_COORDINATES;
    }
  }

  double dx = cl.front().x - cl.back().x;
  double dy = cl.front().y - cl.back().y;
  if (std::hypot(dx, dy) > 1e-6) {
    return TrackValidationResult::NOT_CLOSED;
  }

  return TrackValidationResult::OK;
}

Trajectory centerline_to_trajectory(
    const std::vector<geometry_msgs::msg::Point> & centerline,
    double resampling_ds,
    double target_speed_mps)
{
  Trajectory traj;

  if (centerline.empty()) {
    return traj;
  }

  // Compute cumulative arc length along original centerline
  const size_t n = centerline.size();
  std::vector<double> arc_len(n, 0.0);
  for (size_t i = 1; i < n; ++i) {
    double dx = centerline[i].x - centerline[i - 1].x;
    double dy = centerline[i].y - centerline[i - 1].y;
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
      return {centerline.back().x, centerline.back().y};
    }
    double seg_len = arc_len[seg + 1] - arc_len[seg];
    double t = (seg_len > 1e-12) ? (s - arc_len[seg]) / seg_len : 0.0;
    t = std::clamp(t, 0.0, 1.0);
    return {
      centerline[seg].x + t * (centerline[seg + 1].x - centerline[seg].x),
      centerline[seg].y + t * (centerline[seg + 1].y - centerline[seg].y)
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

}  // namespace dv_path_follower
