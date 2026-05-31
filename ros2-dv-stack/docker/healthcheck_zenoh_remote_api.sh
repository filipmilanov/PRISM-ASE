#!/usr/bin/env bash
# Healthcheck: verify WebSocket port is listening
exec nc -z 127.0.0.1 10000
