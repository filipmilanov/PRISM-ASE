# FSDS Random Track Generator

CLI tool to generate, validate, and render FSDS cone-layout tracks as JSON compatible with `../schemas/track.schema.json`. Adapted from `mvanlobensels/random-track-generator` (pinned upstream commit `4ad014853493d5500aec9dd7121d6dc8f8c240c0`).

## Quickstart

```bash
pip install -e .
fsds-generate-random-track generate --length 350 --width 5.0 --seed 0 --output track.json
```

## Commands

```bash
# Generate a random closed-circuit track
fsds-generate-random-track generate --length 350 --width 5.0 --seed 0 --output track.json

# Validate an existing track against the schema
fsds-generate-random-track validate track.json

# Render a track to SVG
fsds-generate-random-track render track.json --output .
```

- `generate`: `--length` (200-500 m), `--width` (3-7 m), `--seed`, `--name`, `--output`
- `validate`: checks track JSON against `track.schema.json`
- `render`: exports track as SVG

## Docker

```bash
docker build -t fsds/track-generator:local .
docker run --rm fsds/track-generator:local generate --length 350 --seed 0 --output /dev/stdout
```

Also built as part of `../fsds/scripts/build_images.sh`.

## Dependencies

Python 3.10+, jsonschema, numpy, scipy, shapely.

## Test

```bash
python3 -m pytest tests/ -v
```
