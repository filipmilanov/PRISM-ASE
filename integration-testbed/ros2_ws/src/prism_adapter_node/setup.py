from setuptools import find_packages, setup


package_name = "prism_adapter_node"


setup(
    name=package_name,
    version="0.1.0",
    packages=find_packages(exclude=["test"]),
    data_files=[
        ("share/ament_index/resource_index/packages", [f"resource/{package_name}"]),
        (f"share/{package_name}", ["package.xml"]),
    ],
    install_requires=["setuptools"],
    zip_safe=True,
    maintainer="PRISM Testbed",
    maintainer_email="devnull@example.com",
    description="ROS 2 adapter services for the PRISM integration testbed.",
    license="MIT",
    tests_require=["pytest"],
    entry_points={
        "console_scripts": [
            "adapter_node = prism_adapter_node.adapter_node:main",
        ],
    },
)
