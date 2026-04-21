# CI Testing Directory

This directory contains tools for local testing of the GitLab CI/CD pipeline and workflow simulation.

## Files

- **WORKFLOW_TESTING.md** - Complete workflow guide with step-by-step scenarios
- **CI_LOCAL_TESTING.md** - Complete guide for local CI testing with Docker
- **test-ci-pipeline.sh** - Automated test script for all validations
- **simulate-workflow.sh** - Interactive workflow simulator
- **docker-compose.yml** - Docker Compose configuration for running tests

## Quick Start

### 1. Run All Tests

```bash
./test-ci-pipeline.sh
```

### 2. Run Specific Test

```bash
./test-ci-pipeline.sh branch-name
./test-ci-pipeline.sh commit-message
./test-ci-pipeline.sh mr-title
./test-ci-pipeline.sh no-direct-push
```

### 3. Interactive Workflow Simulator

```bash
# Walk through complete workflow scenarios
./simulate-workflow.sh

# Choose from:
# 1. Feature Development (feat/ → master)
# 2. Bug Fix (fix/ → master)
# 3. Milestone Release (release/msX → master)
# 4. Quick validation test
```

### 4. Using Docker Compose

```bash
# Run specific validation
docker-compose run validate-branch-name
docker-compose run validate-commit-message

# Run all services
docker-compose up
```

## What Gets Tested

- Branch naming conventions (type/scope/description)
- Commit message format (Conventional Commits)
- MR title format
- Master branch protection (no direct pushes)

## Prerequisites

- Docker Desktop installed and running
- macOS, Linux, or Windows with WSL2

## Documentation

See **CI_LOCAL_TESTING.md** for complete documentation including:
- Detailed usage instructions
- Individual test commands
- Testing scenarios
- Troubleshooting guide
