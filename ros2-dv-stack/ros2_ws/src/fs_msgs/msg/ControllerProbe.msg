std_msgs/Header header
float64 cross_track_error       # m, signed (+left, -right of path)
float64 heading_error           # rad, signed (vehicle_yaw - path_tangent_yaw)
float64 speed_error             # m/s (target_speed - current_speed)
float64 lookahead_distance      # m (dynamic lookahead)
float64 path_curvature          # 1/m (at vehicle position on path)
float64 arc_length_position     # m (distance along centerline from start)
float64 current_speed_mps       # m/s (ground speed magnitude from odometry, latched at control tick)
float64 target_speed_mps        # m/s (speed setpoint at this tick)
float64 steering_cmd            # normalized -1..+1 (sent to vehicle, after rate-limiting)
float64 steering_raw_rad        # rad (raw Pure Pursuit output, before rate-limiting and normalization)
float64 throttle_cmd            # normalized 0..1
float64 brake_cmd               # normalized 0..1
float64 integrator              # longitudinal PI integrator state (clamped to ±i_max)
bool    longitudinal_saturated  # true when anti-windup freezes the integrator
uint8   controller_mode         # 0=normal, 1=safe_stop_odom_timeout, 2=safe_stop_max_laps, 3=safe_stop_no_trajectory, 4=safe_stop_manual
