std_msgs/Header header # REP 103 map frame for all cone coordinates
fs_msgs/Cone[] track
geometry_msgs/Point[] centerline # closed polygon, last point == first point, z = 0, same frame as cones
