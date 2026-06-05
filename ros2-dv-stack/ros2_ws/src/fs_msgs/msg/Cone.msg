geometry_msgs/Point starting_location # x,y,z [m] in REP 103 map frame, initial position at track load
geometry_msgs/Pose pose # live physics pose in REP 103 map frame
uint8 color # use the enum below
# Constants
uint8 BLUE=0
uint8 YELLOW=1
uint8 ORANGE_BIG=2
uint8 ORANGE_SMALL=3
uint8 UNKNOWN=4
