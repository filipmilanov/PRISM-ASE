#include "dv_path_follower/pure_pursuit.hpp"

#include <algorithm>
#include <cmath>
#include <limits>
#include <numeric>

namespace dv_path_follower
{

PurePursuit::PurePursuit() = default;

void PurePursuit::setTrajectory(const Trajectory & trajectory)
{
  trajectory_ = trajectory;
  has_trajectory_ = !trajectory.empty();

  if (enable_path_smoothing_ && has_trajectory_ && trajectory_.size() > 1) {
    int window = std::max(1, path_filter_moving_ave_num_);
    Trajectory smoothed = trajectory_;
    for (size_t i = 0; i < smoothed.size(); ++i) {
      double sx = 0.0, sy = 0.0;
      int count = 0;
      for (int j = -(window / 2); j <= (window / 2); ++j) {
        int idx = static_cast<int>(i) + j;
        if (idx < 0) idx += static_cast<int>(trajectory_.size());
        if (idx >= static_cast<int>(trajectory_.size()))
          idx -= static_cast<int>(trajectory_.size());
        sx += trajectory_[static_cast<size_t>(idx)].x;
        sy += trajectory_[static_cast<size_t>(idx)].y;
        ++count;
      }
      smoothed[i].x = sx / count;
      smoothed[i].y = sy / count;
    }
    // Recompute yaw after smoothing
    for (size_t i = 0; i < smoothed.size(); ++i) {
      size_t nxt = (i + 1) % smoothed.size();
      size_t prv = (i == 0) ? (smoothed.size() - 1) : (i - 1);
      smoothed[i].yaw = std::atan2(
        smoothed[nxt].y - smoothed[prv].y,
        smoothed[nxt].x - smoothed[prv].x);
    }
    trajectory_ = smoothed;
  }
}

bool PurePursuit::hasTrajectory() const { return has_trajectory_; }

double PurePursuit::computeSteering(
    double vehicle_x, double vehicle_y, double vehicle_yaw,
    double current_speed_mps)
{
  return computeSteering(
    vehicle_x, vehicle_y, vehicle_yaw, current_speed_mps,
    ld_velocity_ratio_, ld_lateral_error_ratio_, ld_curvature_ratio_);
}

double PurePursuit::computeSteering(
    double vehicle_x, double vehicle_y, double vehicle_yaw,
    double current_speed_mps, double ld_velocity_ratio,
    double ld_lateral_error_ratio, double ld_curvature_ratio)
{
  if (!has_trajectory_ || trajectory_.empty()) {
    last_raw_steering_ = 0.0;
    return 0.0;
  }

  // Pure pursuit: closest point -> lookahead -> steering angle
  size_t closest = findClosestIndex(vehicle_x, vehicle_y);

  // Compute lateral error and curvature at closest point
  double dx = trajectory_[closest].x - vehicle_x;
  double dy = trajectory_[closest].y - vehicle_y;
  double lateral_error = dx * std::sin(-vehicle_yaw) + dy * std::cos(-vehicle_yaw);

  // Persist signed values for telemetry before abs/deadband
  last_cross_track_error_ = lateral_error;
  last_heading_error_ = vehicle_yaw - trajectory_[closest].yaw;
  last_arc_length_position_ = trajectory_[closest].arc_length_from_start;

  lateral_error = std::abs(lateral_error);

  // Estimate curvature over a window around the closest point
  double curvature = 0.0;
  {
    double arc_dist = 0.0;
    double angle_sum = 0.0;
    size_t i = closest;
    while (arc_dist < curvature_calculation_distance_ * 0.5) {
      size_t nxt = (i + 1) % trajectory_.size();
      double seg_dx = trajectory_[nxt].x - trajectory_[i].x;
      double seg_dy = trajectory_[nxt].y - trajectory_[i].y;
      double seg_len = std::hypot(seg_dx, seg_dy);
      if (seg_len < 1e-9) break;
      arc_dist += seg_len;
      angle_sum += std::abs(std::atan2(
        std::sin(trajectory_[nxt].yaw - trajectory_[i].yaw),
        std::cos(trajectory_[nxt].yaw - trajectory_[i].yaw)));
      i = nxt;
    }
    if (arc_dist > 1e-9) {
      curvature = angle_sum / arc_dist;
    }
  }
  last_path_curvature_ = curvature;

  if (std::abs(lateral_error) > long_ld_lateral_error_threshold_) {
    lateral_error -= long_ld_lateral_error_threshold_;
  } else {
    lateral_error = 0.0;
  }
  double ld = computeLookaheadDistance(
    current_speed_mps, lateral_error, curvature,
    ld_velocity_ratio, ld_lateral_error_ratio, ld_curvature_ratio);
  last_lookahead_distance_ = ld;

  double lx = 0.0, ly = 0.0;
  bool found = findLookaheadPoint(vehicle_x, vehicle_y, ld, closest, lx, ly);
  if (!found) {
    // Use farthest reachable point
    lx = trajectory_[closest].x;
    ly = trajectory_[closest].y;
  }

  double cos_yaw = std::cos(-vehicle_yaw);
  double sin_yaw = std::sin(-vehicle_yaw);
  double rx = (lx - vehicle_x) * cos_yaw - (ly - vehicle_y) * sin_yaw;
  double ry = (lx - vehicle_x) * sin_yaw + (ly - vehicle_y) * cos_yaw;

  double alpha = std::atan2(ry, rx);
  double actual_ld = std::hypot(lx - vehicle_x, ly - vehicle_y);
  actual_ld = std::max(actual_ld, 0.01);

  double delta = std::atan2(2.0 * wheel_base_ * std::sin(alpha), actual_ld);

  if (std::abs(delta) < converged_steer_rad_) {
    delta = 0.0;
  }

  last_raw_steering_ = delta;
  return delta;
}

size_t PurePursuit::findClosestIndex(double x, double y) const
{
  double min_dist = std::numeric_limits<double>::max();
  size_t closest = 0;
  for (size_t i = 0; i < trajectory_.size(); ++i) {
    double dx = trajectory_[i].x - x;
    double dy = trajectory_[i].y - y;
    double d2 = dx * dx + dy * dy;
    if (d2 < min_dist) {
      min_dist = d2;
      closest = i;
    }
  }
  return closest;
}

double PurePursuit::computeLookaheadDistance(
    double speed_mps, double lateral_error, double curvature,
    double ld_velocity_ratio, double ld_lateral_error_ratio,
    double ld_curvature_ratio) const
{
  double ld = speed_mps * ld_velocity_ratio +
              lateral_error * ld_lateral_error_ratio +
              curvature * ld_curvature_ratio;
  return std::clamp(ld, min_lookahead_distance_, max_lookahead_distance_);
}

bool PurePursuit::findLookaheadPoint(
    double vehicle_x, double vehicle_y,
    double lookahead_distance, size_t start_idx,
    double & lx, double & ly) const
{
  // Walk forward from start_idx until distance >= lookahead_distance
  const size_t n = trajectory_.size();
  for (size_t step = 0; step < n; ++step) {
    size_t idx = (start_idx + step) % n;
    double dx = trajectory_[idx].x - vehicle_x;
    double dy = trajectory_[idx].y - vehicle_y;
    if (std::hypot(dx, dy) >= lookahead_distance) {
      lx = trajectory_[idx].x;
      ly = trajectory_[idx].y;
      return true;
    }
  }
  // All points are within lookahead — use farthest (last point before start_idx)
  size_t farthest = (start_idx == 0) ? (n - 1) : (start_idx - 1);
  lx = trajectory_[farthest].x;
  ly = trajectory_[farthest].y;
  return false;
}

// Parameter setters

void PurePursuit::setLookaheadGains(double vr, double ler, double cr)
{
  ld_velocity_ratio_ = vr;
  ld_lateral_error_ratio_ = ler;
  ld_curvature_ratio_ = cr;
}

void PurePursuit::setLookaheadBounds(double min_ld, double max_ld)
{
  min_lookahead_distance_ = min_ld;
  max_lookahead_distance_ = max_ld;
}

void PurePursuit::setLongLateralErrorThreshold(double t) { long_ld_lateral_error_threshold_ = t; }
void PurePursuit::setConvergedSteerRad(double t) { converged_steer_rad_ = t; }
void PurePursuit::setPredictionParams(double ds, double len) { prediction_ds_ = ds; prediction_distance_length_ = len; }
void PurePursuit::setResamplingDs(double ds) { resampling_ds_ = ds; }
void PurePursuit::setCurvatureCalcDistance(double d) { curvature_calculation_distance_ = d; }
void PurePursuit::setPathSmoothing(bool enable, int num) { enable_path_smoothing_ = enable; path_filter_moving_ave_num_ = num; }
void PurePursuit::setWheelBase(double wb) { wheel_base_ = wb; }

}  // namespace dv_path_follower
