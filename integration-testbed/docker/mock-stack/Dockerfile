FROM ros2-base

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      python3-numpy \
      python3-scipy \
 && rm -rf /var/lib/apt/lists/*

CMD ["bash", "-lc", "tail -f /dev/null"]
