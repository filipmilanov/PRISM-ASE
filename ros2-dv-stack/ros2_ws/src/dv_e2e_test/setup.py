from setuptools import find_packages, setup
import os
from glob import glob

package_name = 'dv_e2e_test'

setup(
    name=package_name,
    version='0.1.0',
    packages=find_packages(exclude=['test']),
    data_files=[
        ('share/ament_index/resource_index/packages',
         ['resource/' + package_name]),
        ('share/' + package_name, ['package.xml']),
        (os.path.join('share', package_name, 'launch'),
         glob('launch/*launch.py')),
        (os.path.join('share', package_name, 'test'),
         glob('test/*.py')),
    ],
    install_requires=['setuptools'],
    zip_safe=True,
    maintainer='Thomas Pintaric',
    maintainer_email='thomas.pintaric@student.tuwien.ac.at',
    description='E2E integration test probe for dv_path_follower / FSDS',
    license='Apache-2.0',
    tests_require=['pytest'],
    entry_points={
        'console_scripts': [
            'full_lap_probe = dv_e2e_test.probe_node:main',
            'rogue_talker = dv_e2e_test.rogue_talker:main',
        ],
    },
)
