# Car state at a single instant. `velocity.linear.x` is forward speed; `velocity.angular.z`
# is yaw rate; `current_steering_angle` is front-wheel steering angle in radians.
std_msgs/Header header
geometry_msgs/Pose pose
geometry_msgs/Twist velocity
float64 current_steering_angle
