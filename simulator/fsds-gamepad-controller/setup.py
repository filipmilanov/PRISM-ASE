from setuptools import find_packages, setup

package_name = "fsds_gamepad_controller"

setup(
    name=package_name,
    version="0.1.0",
    packages=find_packages(exclude=["test"]),
    data_files=[
        ("share/ament_index/resource_index/packages", ["resource/" + package_name]),
        ("share/" + package_name, ["package.xml"]),
        ("share/" + package_name + "/config", ["config/mapping.f710.yaml"]),
    ],
    install_requires=["setuptools"],
    zip_safe=True,
    maintainer="Thomas Pintaric",
    maintainer_email="thomas.pintaric@student.tuwien.ac.at",
    description="Maps sensor_msgs/Joy to fs_msgs/ControlCommand for FSDS manual control",
    license="MIT",
    tests_require=["pytest"],
    entry_points={
        "console_scripts": [
            "gamepad_controller = fsds_gamepad_controller.gamepad_controller:main",
        ],
    },
)
