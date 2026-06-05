#pragma once

#include "dv_path_follower/track_processor.hpp"

#include <cstddef>
#include <vector>

namespace dv_path_follower
{

class PurePursuit
{
public:
  PurePursuit();

  void setTrajectory(const Trajectory & trajectory);
  bool hasTrajectory() const;

  // Compute steering angle [rad] from current pose and speed.
  // Returns 0.0 if no trajectory is set.
  double computeSteering(double vehicle_x, double vehicle_y, double vehicle_yaw,
                         double current_speed_mps);
  double computeSteering(double vehicle_x, double vehicle_y, double vehicle_yaw,
                         double current_speed_mps, double ld_velocity_ratio,
                         double ld_lateral_error_ratio, double ld_curvature_ratio);

  // Parameters (mutable at runtime)
  void setLookaheadGains(double velocity_ratio, double lateral_error_ratio,
                         double curvature_ratio);
  void setLookaheadBounds(double min_lookahead, double max_lookahead);
  void setLongLateralErrorThreshold(double threshold);
  void setConvergedSteerRad(double threshold);
  void setPredictionParams(double prediction_ds, double prediction_distance_length);
  void setResamplingDs(double ds);
  void setCurvatureCalcDistance(double distance);
  void setPathSmoothing(bool enable, int moving_ave_num);
  void setWheelBase(double wheel_base);

  // Parameter getters
  double getLookaheadVelocityRatio() const { return ld_velocity_ratio_; }
  double getLookaheadLateralErrorRatio() const { return ld_lateral_error_ratio_; }
  double getLookaheadCurvatureRatio() const { return ld_curvature_ratio_; }
  double getMinLookaheadDistance() const { return min_lookahead_distance_; }
  double getMaxLookaheadDistance() const { return max_lookahead_distance_; }
  double getConvergedSteerRad() const { return converged_steer_rad_; }

  // Telemetry getters — values from the last computeSteering() call
  double getLastCrossTrackError() const { return last_cross_track_error_; }
  double getLastHeadingError() const { return last_heading_error_; }
  double getLastLookaheadDistance() const { return last_lookahead_distance_; }
  double getLastPathCurvature() const { return last_path_curvature_; }
  double getLastArcLengthPosition() const { return last_arc_length_position_; }
  double getLastRawSteering() const { return last_raw_steering_; }

private:
  std::size_t findClosestIndex(double x, double y) const;
  double computeLookaheadDistance(double speed_mps, double lateral_error,
                                  double curvature, double ld_velocity_ratio,
                                  double ld_lateral_error_ratio,
                                  double ld_curvature_ratio) const;
  bool findLookaheadPoint(double vehicle_x, double vehicle_y,
                          double lookahead_distance, std::size_t start_idx,
                          double & lx, double & ly) const;

  Trajectory trajectory_;
  bool has_trajectory_{false};

  double wheel_base_{1.550};

  double ld_velocity_ratio_{2.4};
  double ld_lateral_error_ratio_{3.6};
  double ld_curvature_ratio_{120.0};
  double long_ld_lateral_error_threshold_{0.5};
  double min_lookahead_distance_{4.35};
  double max_lookahead_distance_{15.0};
  double converged_steer_rad_{0.1};

  double prediction_ds_{0.3};
  double prediction_distance_length_{21.0};
  double resampling_ds_{0.1};
  double curvature_calculation_distance_{4.0};

  bool enable_path_smoothing_{false};
  int path_filter_moving_ave_num_{25};

  // Telemetry state — persisted from last computeSteering() call
  double last_cross_track_error_{0.0};
  double last_heading_error_{0.0};
  double last_lookahead_distance_{0.0};
  double last_path_curvature_{0.0};
  double last_arc_length_position_{0.0};
  double last_raw_steering_{0.0};
};

}  // namespace dv_path_follower
