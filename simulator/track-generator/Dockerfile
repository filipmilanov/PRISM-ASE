# syntax=docker/dockerfile:1.7
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /opt/track-generator
COPY pyproject.toml ./
COPY random_track_generator ./random_track_generator

RUN --mount=type=cache,target=/root/.cache/pip \
    pip install .

ENTRYPOINT ["fsds-generate-random-track"]
