# PRISM - Local CI/CD Pipeline Testing Guide

This guide provides accurate local testing methods for the GitLab CI/CD pipeline using Docker.

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Quick Test - All Validations](#quick-test---all-validations)
3. [Individual Job Testing](#individual-job-testing)
4. [Test Scripts](#test-scripts)
5. [Testing Scenarios](#testing-scenarios)
6. [Troubleshooting](#troubleshooting)

---

## Prerequisites

**Required:**
- Docker Desktop installed and running
- Git repository cloned
- Terminal access

**Verify Docker installation:**
```bash
docker --version
# Should output: Docker version 20.x.x or higher
```

---

## Quick Test - All Validations

### Option 1: Using Test Script (Recommended)

From the `ci-testing/` directory:

```bash
cd /Users/I565686/Library/CloudStorage/OneDrive-SAPSE/Desktop/emarsys_projects/26ss-ase-pr-qse-07/ci-testing

# Make script executable
chmod +x test-ci-pipeline.sh

# Run all validation tests
./test-ci-pipeline.sh

# Run specific test
./test-ci-pipeline.sh branch-name
./test-ci-pipeline.sh commit-message
./test-ci-pipeline.sh mr-title
./test-ci-pipeline.sh no-direct-push
```

### Option 2: Using Docker Compose

```bash
cd /Users/I565686/Library/CloudStorage/OneDrive-SAPSE/Desktop/emarsys_projects/26ss-ase-pr-qse-07/ci-testing

# Run all validation jobs
docker-compose up

# Run specific job
docker-compose run validate-branch-name
docker-compose run validate-commit-message
docker-compose run validate-mr-title
```

---

## Individual Job Testing

### 1. Branch Name Validation

**Valid branch name test:**
```bash
docker run --rm \
  -e CI_COMMIT_REF_NAME="feat/fr-03/cone-editor" \
  -v "$PWD/..:/project" \
  -w /project \
  alpine:latest sh -c '
    apk add --no-cache bash grep > /dev/null 2>&1
    echo "🔍 Testing branch name: $CI_COMMIT_REF_NAME"

    if [ "$CI_COMMIT_REF_NAME" = "master" ] || echo "$CI_COMMIT_REF_NAME" | grep -qE "^ms[0-9]"; then
      echo "✅ Master branch or milestone tag - validation skipped"
      exit 0
    fi

    BRANCH_PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$"
    GITLAB_PATTERN="^[0-9]+-[a-z0-9-]+$"
    HYBRID_PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/[0-9]+-fr-0[1-9]-[a-z0-9-]+$"

    if echo "$CI_COMMIT_REF_NAME" | grep -qE "$BRANCH_PATTERN"; then
      echo "✅ Branch name follows standard format"
      exit 0
    elif echo "$CI_COMMIT_REF_NAME" | grep -qE "$GITLAB_PATTERN"; then
      echo "✅ Branch name follows GitLab-native format"
      exit 0
    elif echo "$CI_COMMIT_REF_NAME" | grep -qE "$HYBRID_PATTERN"; then
      echo "✅ Branch name follows hybrid format"
      exit 0
    else
      echo "❌ ERROR: Branch name does not follow conventions"
      exit 1
    fi
  '
```

**Invalid branch name test:**
```bash
docker run --rm \
  -e CI_COMMIT_REF_NAME="feature/invalid-name" \
  -v "$PWD/..:/project" \
  -w /project \
  alpine:latest sh -c '
    apk add --no-cache bash grep > /dev/null 2>&1
    echo "🔍 Testing branch name: $CI_COMMIT_REF_NAME"
    BRANCH_PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$"
    if echo "$CI_COMMIT_REF_NAME" | grep -qE "$BRANCH_PATTERN"; then
      echo "✅ Valid"
      exit 0
    else
      echo "❌ Invalid (expected failure)"
      exit 1
    fi
  '
```

### 2. Commit Message Validation

**Valid commit message test:**
```bash
docker run --rm \
  -v "$PWD/..:/project" \
  -w /project \
  alpine:latest sh -c '
    apk add --no-cache git bash grep > /dev/null 2>&1
    COMMIT_MSG=$(git log -1 --pretty=format:%s)
    echo "🔍 Testing commit message: $COMMIT_MSG"

    TYPES="feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style"
    SCOPES="fr-0[1-9]|qa|devops|docs|adr"
    COMMIT_PATTERN="^(${TYPES})\((${SCOPES})\)!?: [a-z].{0,70}[^.]$"

    if echo "$COMMIT_MSG" | grep -qE "$COMMIT_PATTERN"; then
      echo "✅ Commit message format is valid"
      exit 0
    else
      echo "❌ ERROR: Commit message does not follow Conventional Commits"
      exit 1
    fi
  '
```

**Test with custom commit message:**
```bash
docker run --rm \
  -e TEST_COMMIT_MSG="feat(fr-03): add cone editor drag and drop" \
  alpine:latest sh -c '
    apk add --no-cache bash grep > /dev/null 2>&1
    echo "🔍 Testing commit message: $TEST_COMMIT_MSG"

    TYPES="feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style"
    SCOPES="fr-0[1-9]|qa|devops|docs|adr"
    COMMIT_PATTERN="^(${TYPES})\((${SCOPES})\)!?: [a-z].{0,70}[^.]$"

    if echo "$TEST_COMMIT_MSG" | grep -qE "$COMMIT_PATTERN"; then
      echo "✅ Commit message format is valid"
      exit 0
    else
      echo "❌ ERROR: Invalid format"
      exit 1
    fi
  '
```

### 3. MR Title Validation

**Valid MR title test:**
```bash
docker run --rm \
  -e CI_MERGE_REQUEST_TITLE="feat(fr-03): implement cone add/delete interactions" \
  alpine:latest sh -c '
    apk add --no-cache bash grep > /dev/null 2>&1
    echo "🔍 Testing MR title: $CI_MERGE_REQUEST_TITLE"

    TYPES="feat|fix|hotfix|spike|docs|test|chore|revert|release"
    SCOPES="fr-0[1-9]|qa|devops|docs|adr"
    MR_PATTERN="^(${TYPES})\((${SCOPES})\)!?: [a-z].{0,100}$"

    if echo "$CI_MERGE_REQUEST_TITLE" | grep -qE "$MR_PATTERN"; then
      echo "✅ MR title format is valid"
      exit 0
    else
      echo "❌ ERROR: MR title does not follow conventions"
      exit 1
    fi
  '
```

### 4. No Direct Push to Master

**Test master branch protection:**
```bash
docker run --rm \
  -e CI_COMMIT_BRANCH="master" \
  -e CI_PIPELINE_SOURCE="push" \
  alpine:latest sh -c '
    echo "🔍 Checking for direct push to master"

    if [ "$CI_COMMIT_BRANCH" = "master" ] && [ "$CI_PIPELINE_SOURCE" = "push" ]; then
      echo "❌ ERROR: Direct push to master detected!"
      exit 1
    else
      echo "✅ Not a direct push to master"
      exit 0
    fi
  '
```

---

## Test Scripts

### test-ci-pipeline.sh

Complete automated test script (located in `ci-testing/test-ci-pipeline.sh`):

```bash
#!/bin/bash

# Navigate to project root
cd "$(dirname "$0")/.."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo "╔════════════════════════════════════════════════════════════════╗"
echo "║         PRISM CI/CD Pipeline - Local Testing                   ║"
echo "╚════════════════════════════════════════════════════════════════╝"
echo ""

# Test function
run_test() {
    local test_name=$1
    local docker_cmd=$2

    echo -e "${YELLOW}▶ Testing: $test_name${NC}"
    if eval "$docker_cmd"; then
        echo -e "${GREEN}✅ PASSED: $test_name${NC}"
        return 0
    else
        echo -e "${RED}❌ FAILED: $test_name${NC}"
        return 1
    fi
    echo ""
}

# Track results
PASSED=0
FAILED=0

# Test 1: Valid branch name
run_test "Branch Name - Valid (feat/fr-03/cone-editor)" \
    'docker run --rm -e CI_COMMIT_REF_NAME="feat/fr-03/cone-editor" alpine:latest sh -c "
        apk add --no-cache bash grep > /dev/null 2>&1
        BRANCH_PATTERN=\"^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$\"
        echo \"\$CI_COMMIT_REF_NAME\" | grep -qE \"\$BRANCH_PATTERN\"
    "' && ((PASSED++)) || ((FAILED++))

# Test 2: Invalid branch name
run_test "Branch Name - Invalid (feature/wrong-format)" \
    'docker run --rm -e CI_COMMIT_REF_NAME="feature/wrong-format" alpine:latest sh -c "
        apk add --no-cache bash grep > /dev/null 2>&1
        BRANCH_PATTERN=\"^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$\"
        ! echo \"\$CI_COMMIT_REF_NAME\" | grep -qE \"\$BRANCH_PATTERN\"
    "' && ((PASSED++)) || ((FAILED++))

# Test 3: Valid commit message
run_test "Commit Message - Valid (feat(fr-03): add cone editor)" \
    'docker run --rm -e TEST_MSG="feat(fr-03): add cone editor drag and drop" alpine:latest sh -c "
        apk add --no-cache bash grep > /dev/null 2>&1
        TYPES=\"feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style\"
        SCOPES=\"fr-0[1-9]|qa|devops|docs|adr\"
        PATTERN=\"^(\${TYPES})\((\${SCOPES})\)!?: [a-z].{0,70}[^.]$\"
        echo \"\$TEST_MSG\" | grep -qE \"\$PATTERN\"
    "' && ((PASSED++)) || ((FAILED++))

# Test 4: Invalid commit message
run_test "Commit Message - Invalid (Fixed the bug)" \
    'docker run --rm -e TEST_MSG="Fixed the bug" alpine:latest sh -c "
        apk add --no-cache bash grep > /dev/null 2>&1
        TYPES=\"feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style\"
        SCOPES=\"fr-0[1-9]|qa|devops|docs|adr\"
        PATTERN=\"^(\${TYPES})\((\${SCOPES})\)!?: [a-z].{0,70}[^.]$\"
        ! echo \"\$TEST_MSG\" | grep -qE \"\$PATTERN\"
    "' && ((PASSED++)) || ((FAILED++))

# Test 5: Valid MR title
run_test "MR Title - Valid (feat(fr-03): implement cone interactions)" \
    'docker run --rm -e MR_TITLE="feat(fr-03): implement cone add and delete interactions" alpine:latest sh -c "
        apk add --no-cache bash grep > /dev/null 2>&1
        TYPES=\"feat|fix|hotfix|spike|docs|test|chore|revert|release\"
        SCOPES=\"fr-0[1-9]|qa|devops|docs|adr\"
        PATTERN=\"^(\${TYPES})\((\${SCOPES})\)!?: [a-z].{0,100}$\"
        echo \"\$MR_TITLE\" | grep -qE \"\$PATTERN\"
    "' && ((PASSED++)) || ((FAILED++))

# Test 6: Master branch protection
run_test "Master Protection - Blocks direct push" \
    'docker run --rm -e CI_COMMIT_BRANCH="master" -e CI_PIPELINE_SOURCE="push" alpine:latest sh -c "
        [ \"\$CI_COMMIT_BRANCH\" = \"master\" ] && [ \"\$CI_PIPELINE_SOURCE\" = \"push\" ]
    "' && ((PASSED++)) || ((FAILED++))

# Summary
echo ""
echo "╔════════════════════════════════════════════════════════════════╗"
echo "║                      Test Summary                              ║"
echo "╚════════════════════════════════════════════════════════════════╝"
echo -e "${GREEN}✅ Passed: $PASSED${NC}"
echo -e "${RED}❌ Failed: $FAILED${NC}"
echo ""

if [ $FAILED -eq 0 ]; then
    echo -e "${GREEN}🎉 All tests passed!${NC}"
    exit 0
else
    echo -e "${RED}⚠️  Some tests failed. Review output above.${NC}"
    exit 1
fi
```

---

## Testing Scenarios

### Scenario 1: Test Before Creating Feature Branch

Before starting work, verify your branch name is valid:

```bash
cd ci-testing

# Test your proposed branch name
export TEST_BRANCH="feat/fr-03/cone-crud-workflow"
docker run --rm -e CI_COMMIT_REF_NAME="$TEST_BRANCH" alpine:latest sh -c '
  apk add --no-cache bash grep > /dev/null 2>&1
  BRANCH_PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$"
  if echo "$CI_COMMIT_REF_NAME" | grep -qE "$BRANCH_PATTERN"; then
    echo "✅ Branch name valid: $CI_COMMIT_REF_NAME"
  else
    echo "❌ Invalid branch name: $CI_COMMIT_REF_NAME"
  fi
'
```

### Scenario 2: Test Commit Message Before Committing

Validate your commit message format:

```bash
# Test your proposed commit message
export TEST_MSG="feat(fr-03): add drag and drop for cone positioning"
docker run --rm -e TEST_MSG="$TEST_MSG" alpine:latest sh -c '
  apk add --no-cache bash grep > /dev/null 2>&1
  TYPES="feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style"
  SCOPES="fr-0[1-9]|qa|devops|docs|adr"
  PATTERN="^(${TYPES})\((${SCOPES})\)!?: [a-z].{0,70}[^.]$"
  if echo "$TEST_MSG" | grep -qE "$PATTERN"; then
    echo "✅ Commit message valid"
  else
    echo "❌ Invalid commit message"
    echo "Expected: type(scope): description"
  fi
'
```

### Scenario 3: Test Full Workflow

Test a complete workflow from branch creation to merge:

```bash
# 1. Test branch name
./test-ci-pipeline.sh branch-name

# 2. Create actual branch (if test passed)
cd ..
git checkout -b feat/devops/test-pipeline

# 3. Make changes
echo "# Test" >> TEST.md
git add TEST.md

# 4. Test commit message before committing
export TEST_MSG="test(devops): validate ci pipeline locally"
cd ci-testing
docker run --rm -e TEST_MSG="$TEST_MSG" alpine:latest sh -c '
  apk add --no-cache bash grep > /dev/null 2>&1
  TYPES="feat|fix|hotfix|spike|docs|test|chore|revert"
  SCOPES="fr-0[1-9]|qa|devops|docs|adr"
  PATTERN="^(${TYPES})\((${SCOPES})\)!?: [a-z].{0,70}[^.]$"
  echo "$TEST_MSG" | grep -qE "$PATTERN"
'

# 5. If valid, commit
cd ..
git commit -m "$TEST_MSG"

# 6. Push and create MR
git push origin feat/devops/test-pipeline
```

### Scenario 4: Batch Test Multiple Branch Names

Test multiple branch name variations:

```bash
# Create test file
cat > test-branches.txt << EOF
feat/fr-03/cone-editor
fix/fr-01/adapter-timeout
hotfix/fr-02/null-pointer-fix
docs/docs/workflow-guide
test/qa/ms3-acceptance
chore/devops/update-ci
feature/invalid-type
feat/invalid/scope
feat/fr-10/invalid-scope-number
EOF

# Test all
while read branch; do
  docker run --rm -e CI_COMMIT_REF_NAME="$branch" alpine:latest sh -c '
    apk add --no-cache bash grep > /dev/null 2>&1
    BRANCH_PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$"
    if echo "$CI_COMMIT_REF_NAME" | grep -qE "$BRANCH_PATTERN"; then
      echo "✅ $CI_COMMIT_REF_NAME"
    else
      echo "❌ $CI_COMMIT_REF_NAME"
    fi
  '
done < test-branches.txt
```

---

## Troubleshooting

### Issue: Docker not found

**Error:**
```
bash: docker: command not found
```

**Solution:**
```bash
# Install Docker Desktop for macOS
# Download from: https://www.docker.com/products/docker-desktop

# Verify installation
docker --version
```

### Issue: Permission denied

**Error:**
```
permission denied while trying to connect to the Docker daemon socket
```

**Solution:**
```bash
# Ensure Docker Desktop is running
open -a Docker

# Wait for Docker to start (check menu bar icon)
```

### Issue: Volume mount fails

**Error:**
```
Error response from daemon: Mounts denied
```

**Solution:**
```bash
# In Docker Desktop:
# Settings → Resources → File Sharing
# Add: /Users/I565686/Library/CloudStorage/OneDrive-SAPSE/Desktop/emarsys_projects
```

### Issue: Script not executable

**Error:**
```
bash: ./test-ci-pipeline.sh: Permission denied
```

**Solution:**
```bash
chmod +x test-ci-pipeline.sh
```

### Issue: Tests pass locally but fail on GitLab

**Possible causes:**
1. **Different environment variables** - GitLab sets specific CI variables
2. **Git history differences** - Commit message validation uses `git log`
3. **Line ending differences** - Windows vs Unix line endings

**Solution:**
```bash
# Test with actual git commit message
docker run --rm -v "$PWD/..:/project" -w /project alpine:latest sh -c '
  apk add --no-cache git bash grep > /dev/null 2>&1
  git log -1 --pretty=format:%s
'
```

---

## Integration with GitLab

After local testing passes, verify on GitLab:

```bash
# 1. Push your branch
git push origin feat/fr-XX/your-feature

# 2. Watch pipeline in GitLab UI
# Navigate to: CI/CD → Pipelines

# 3. Check job logs if any fail
# Click on failed job → View logs

# 4. Fix issues locally and push again
git commit --amend  # Fix commit message if needed
git push origin feat/fr-XX/your-feature --force-with-lease
```

---

## Quick Reference

**Test all validations:**
```bash
./test-ci-pipeline.sh
```

**Test specific validation:**
```bash
./test-ci-pipeline.sh branch-name
./test-ci-pipeline.sh commit-message
```

**Test custom branch name:**
```bash
export TEST_BRANCH="feat/fr-03/my-feature"
docker run --rm -e CI_COMMIT_REF_NAME="$TEST_BRANCH" alpine:latest sh -c '
  apk add -q bash grep
  PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$"
  echo "$CI_COMMIT_REF_NAME" | grep -qE "$PATTERN" && echo "✅ Valid" || echo "❌ Invalid"
'
```

**Test custom commit message:**
```bash
export TEST_MSG="feat(fr-03): add cone editor"
docker run --rm -e TEST_MSG="$TEST_MSG" alpine:latest sh -c '
  apk add -q bash grep
  PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style)\((fr-0[1-9]|qa|devops|docs|adr)\)!?: [a-z].{0,70}[^.]$"
  echo "$TEST_MSG" | grep -qE "$PATTERN" && echo "✅ Valid" || echo "❌ Invalid"
'
```

---

**Document Version:** 1.0
**Last Updated:** 2026-04-06
**Maintained By:** DevOps (Gordan Pendic)
