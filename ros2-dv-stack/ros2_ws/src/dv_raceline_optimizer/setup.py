from glob import glob
import os

from setuptools import find_packages, setup

package_name = "dv_raceline_optimizer"

setup(
    name=package_name,
    version="0.1.0",
    packages=find_packages(exclude=["test"]),
    data_files=[
        ("share/ament_index/resource_index/packages", ["resource/" + package_name]),
        ("share/" + package_name, ["package.xml"]),
        (os.path.join("share", package_name, "config"), glob("config/*.yaml")),
    ],
    install_requires=[
        "setuptools",
        "numpy>=1.18",
        "trajectory_planning_helpers>=0.76",
    ],
    extras_require={
        "mintime": [
            "casadi>=3.5.1",
            "scipy>=1.3",
            "scikit-learn>=0.23",
        ],
        "plot": ["matplotlib>=3.3"],
    },
    zip_safe=True,
    maintainer="Thomas Pintaric",
    maintainer_email="thomas.pintaric@student.tuwien.ac.at",
    description="Raceline optimization service for PRISM / FSDS tracks",
    license="Apache-2.0",
    tests_require=["pytest", "numpy"],
    entry_points={
        "console_scripts": [
            "optimizer_node = dv_raceline_optimizer.optimizer_node:main",
        ],
    },
)
