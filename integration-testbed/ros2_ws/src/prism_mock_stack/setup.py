from glob import glob
import os

from setuptools import find_packages, setup


package_name = "prism_mock_stack"


setup(
    name=package_name,
    version="0.1.0",
    packages=find_packages(exclude=["test"]),
    data_files=[
        ("share/ament_index/resource_index/packages", [f"resource/{package_name}"]),
        (f"share/{package_name}", ["package.xml"]),
        (os.path.join("share", package_name, "tracks"), glob("tracks/*.json")),
    ],
    install_requires=["setuptools"],
    zip_safe=True,
    maintainer="PRISM Testbed",
    maintainer_email="devnull@example.com",
    description="Synthetic ROS 2 publisher stack for the PRISM integration testbed.",
    license="MIT",
    tests_require=["pytest"],
    entry_points={
        "console_scripts": [
            "mock_publisher = prism_mock_stack.mock_publisher:main",
        ],
    },
)
