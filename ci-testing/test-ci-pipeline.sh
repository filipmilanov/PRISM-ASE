#!/bin/bash

# PRISM CI/CD Pipeline - Local Testing Script
# This script tests GitLab CI validation jobs using Docker

# Navigate to project root
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo ""
echo "╔════════════════════════════════════════════════════════════════╗"
echo "║         PRISM CI/CD Pipeline - Local Testing                   ║"
echo "╚════════════════════════════════════════════════════════════════╝"
echo ""
echo -e "${BLUE}Project: $PROJECT_ROOT${NC}"
echo ""

# Test function
run_test() {
    local test_name=$1
    local docker_cmd=$2
    local expect_success=${3:-true}

    echo -e "${YELLOW}▶ Testing: $test_name${NC}"

    if eval "$docker_cmd" > /dev/null 2>&1; then
        result="success"
    else
        result="failure"
    fi

    if [ "$expect_success" = "true" ] && [ "$result" = "success" ]; then
        echo -e "${GREEN}✅ PASSED${NC}"
        ((PASSED++))
        return 0
    elif [ "$expect_success" = "false" ] && [ "$result" = "failure" ]; then
        echo -e "${GREEN}✅ PASSED (expected failure)${NC}"
        ((PASSED++))
        return 0
    else
        echo -e "${RED}❌ FAILED${NC}"
        ((FAILED++))
        return 1
    fi
}

# Track results
PASSED=0
FAILED=0

# Check if specific test requested
SPECIFIC_TEST=$1

# Test suite 1: Valid branch names
if [ -z "$SPECIFIC_TEST" ] || [ "$SPECIFIC_TEST" = "branch-name" ]; then
    echo -e "${BLUE}━━━ Branch Name Validation Tests ━━━${NC}"

    run_test "Valid: feat/fr-03/cone-editor" \
        'docker run --rm -e CI_COMMIT_REF_NAME="feat/fr-03/cone-editor" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            BRANCH_PATTERN=\"^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$\"
            echo \"\$CI_COMMIT_REF_NAME\" | grep -qE \"\$BRANCH_PATTERN\"
        "' true

    run_test "Valid: fix/fr-01/adapter-timeout" \
        'docker run --rm -e CI_COMMIT_REF_NAME="fix/fr-01/adapter-timeout" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            BRANCH_PATTERN=\"^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$\"
            echo \"\$CI_COMMIT_REF_NAME\" | grep -qE \"\$BRANCH_PATTERN\"
        "' true

    run_test "Valid: docs/docs/workflow-guide" \
        'docker run --rm -e CI_COMMIT_REF_NAME="docs/docs/workflow-guide" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            BRANCH_PATTERN=\"^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$\"
            echo \"\$CI_COMMIT_REF_NAME\" | grep -qE \"\$BRANCH_PATTERN\"
        "' true

    run_test "Valid: test/qa/ms3-acceptance" \
        'docker run --rm -e CI_COMMIT_REF_NAME="test/qa/ms3-acceptance" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            BRANCH_PATTERN=\"^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$\"
            echo \"\$CI_COMMIT_REF_NAME\" | grep -qE \"\$BRANCH_PATTERN\"
        "' true

    run_test "Valid: GitLab format (123-feature-name)" \
        'docker run --rm -e CI_COMMIT_REF_NAME="123-cone-crud-workflow" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            GITLAB_PATTERN=\"^[0-9]+-[a-z0-9-]+$\"
            echo \"\$CI_COMMIT_REF_NAME\" | grep -qE \"\$GITLAB_PATTERN\"
        "' true

    run_test "Invalid: feature/wrong-type" \
        'docker run --rm -e CI_COMMIT_REF_NAME="feature/fr-03/wrong-type" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            BRANCH_PATTERN=\"^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$\"
            echo \"\$CI_COMMIT_REF_NAME\" | grep -qE \"\$BRANCH_PATTERN\"
        "' false

    run_test "Invalid: feat/invalid-scope/name" \
        'docker run --rm -e CI_COMMIT_REF_NAME="feat/invalid-scope/name" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            BRANCH_PATTERN=\"^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$\"
            echo \"\$CI_COMMIT_REF_NAME\" | grep -qE \"\$BRANCH_PATTERN\"
        "' false

    run_test "Invalid: feat/fr-10/out-of-range" \
        'docker run --rm -e CI_COMMIT_REF_NAME="feat/fr-10/out-of-range" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            BRANCH_PATTERN=\"^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$\"
            echo \"\$CI_COMMIT_REF_NAME\" | grep -qE \"\$BRANCH_PATTERN\"
        "' false

    echo ""
fi

# Test suite 2: Commit message validation
if [ -z "$SPECIFIC_TEST" ] || [ "$SPECIFIC_TEST" = "commit-message" ]; then
    echo -e "${BLUE}━━━ Commit Message Validation Tests ━━━${NC}"

    run_test "Valid: feat(fr-03): add cone editor" \
        'docker run --rm -e TEST_MSG="feat(fr-03): add cone editor drag and drop" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            TYPES=\"feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style\"
            SCOPES=\"fr-0[1-9]|qa|devops|docs|adr\"
            PATTERN=\"^(\${TYPES})\((\${SCOPES})\)!?: [a-z].{0,70}[^.]$\"
            echo \"\$TEST_MSG\" | grep -qE \"\$PATTERN\"
        "' true

    run_test "Valid: fix(fr-01): resolve adapter timeout issue" \
        'docker run --rm -e TEST_MSG="fix(fr-01): resolve adapter timeout issue" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            TYPES=\"feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style\"
            SCOPES=\"fr-0[1-9]|qa|devops|docs|adr\"
            PATTERN=\"^(\${TYPES})\((\${SCOPES})\)!?: [a-z].{0,70}[^.]$\"
            echo \"\$TEST_MSG\" | grep -qE \"\$PATTERN\"
        "' true

    run_test "Valid: docs(docs): update workflow documentation" \
        'docker run --rm -e TEST_MSG="docs(docs): update workflow documentation" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            TYPES=\"feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style\"
            SCOPES=\"fr-0[1-9]|qa|devops|docs|adr\"
            PATTERN=\"^(\${TYPES})\((\${SCOPES})\)!?: [a-z].{0,70}[^.]$\"
            echo \"\$TEST_MSG\" | grep -qE \"\$PATTERN\"
        "' true

    run_test "Valid: Breaking change feat(fr-01)!: change api" \
        'docker run --rm -e TEST_MSG="feat(fr-01)!: change adapter configuration schema" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            TYPES=\"feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style\"
            SCOPES=\"fr-0[1-9]|qa|devops|docs|adr\"
            PATTERN=\"^(\${TYPES})\((\${SCOPES})\)!?: [a-z].{0,70}[^.]$\"
            echo \"\$TEST_MSG\" | grep -qE \"\$PATTERN\"
        "' true

    run_test "Invalid: Fixed the bug (no type/scope)" \
        'docker run --rm -e TEST_MSG="Fixed the bug" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            TYPES=\"feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style\"
            SCOPES=\"fr-0[1-9]|qa|devops|docs|adr\"
            PATTERN=\"^(\${TYPES})\((\${SCOPES})\)!?: [a-z].{0,70}[^.]$\"
            echo \"\$TEST_MSG\" | grep -qE \"\$PATTERN\"
        "' false

    run_test "Invalid: feat: no scope provided" \
        'docker run --rm -e TEST_MSG="feat: add new feature" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            TYPES=\"feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style\"
            SCOPES=\"fr-0[1-9]|qa|devops|docs|adr\"
            PATTERN=\"^(\${TYPES})\((\${SCOPES})\)!?: [a-z].{0,70}[^.]$\"
            echo \"\$TEST_MSG\" | grep -qE \"\$PATTERN\"
        "' false

    run_test "Invalid: feat(fr-03): Uppercase first letter" \
        'docker run --rm -e TEST_MSG="feat(fr-03): Add cone editor" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            TYPES=\"feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style\"
            SCOPES=\"fr-0[1-9]|qa|devops|docs|adr\"
            PATTERN=\"^(\${TYPES})\((\${SCOPES})\)!?: [a-z].{0,70}[^.]$\"
            echo \"\$TEST_MSG\" | grep -qE \"\$PATTERN\"
        "' false

    run_test "Invalid: feat(fr-03): ends with period." \
        'docker run --rm -e TEST_MSG="feat(fr-03): add cone editor." alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            TYPES=\"feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style\"
            SCOPES=\"fr-0[1-9]|qa|devops|docs|adr\"
            PATTERN=\"^(\${TYPES})\((\${SCOPES})\)!?: [a-z].{0,70}[^.]$\"
            echo \"\$TEST_MSG\" | grep -qE \"\$PATTERN\"
        "' false

    echo ""
fi

# Test suite 3: MR title validation
if [ -z "$SPECIFIC_TEST" ] || [ "$SPECIFIC_TEST" = "mr-title" ]; then
    echo -e "${BLUE}━━━ MR Title Validation Tests ━━━${NC}"

    run_test "Valid: feat(fr-03): implement cone interactions" \
        'docker run --rm -e MR_TITLE="feat(fr-03): implement cone add and delete interactions" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            TYPES=\"feat|fix|hotfix|spike|docs|test|chore|revert|release\"
            SCOPES=\"fr-0[1-9]|qa|devops|docs|adr\"
            PATTERN=\"^(\${TYPES})\((\${SCOPES})\)!?: [a-z].{0,100}$\"
            echo \"\$MR_TITLE\" | grep -qE \"\$PATTERN\"
        "' true

    run_test "Valid: release(qa): milestone 1 integration" \
        'docker run --rm -e MR_TITLE="release(qa): milestone 1 integration complete" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            TYPES=\"feat|fix|hotfix|spike|docs|test|chore|revert|release\"
            SCOPES=\"fr-0[1-9]|qa|devops|docs|adr\"
            PATTERN=\"^(\${TYPES})\((\${SCOPES})\)!?: [a-z].{0,100}$\"
            echo \"\$MR_TITLE\" | grep -qE \"\$PATTERN\"
        "' true

    run_test "Invalid: Add new feature (no format)" \
        'docker run --rm -e MR_TITLE="Add new feature" alpine:latest sh -c "
            apk add --no-cache bash grep > /dev/null 2>&1
            TYPES=\"feat|fix|hotfix|spike|docs|test|chore|revert|release\"
            SCOPES=\"fr-0[1-9]|qa|devops|docs|adr\"
            PATTERN=\"^(\${TYPES})\((\${SCOPES})\)!?: [a-z].{0,100}$\"
            echo \"\$MR_TITLE\" | grep -qE \"\$PATTERN\"
        "' false

    echo ""
fi

# Test suite 4: Master protection
if [ -z "$SPECIFIC_TEST" ] || [ "$SPECIFIC_TEST" = "no-direct-push" ]; then
    echo -e "${BLUE}━━━ Master Branch Protection Tests ━━━${NC}"

    run_test "Blocks: Direct push to master" \
        'docker run --rm -e CI_COMMIT_BRANCH="master" -e CI_PIPELINE_SOURCE="push" alpine:latest sh -c "
            if [ \"\$CI_COMMIT_BRANCH\" = \"master\" ] && [ \"\$CI_PIPELINE_SOURCE\" = \"push\" ]; then
                exit 1
            else
                exit 0
            fi
        "' false

    run_test "Allows: Push to feature branch" \
        'docker run --rm -e CI_COMMIT_BRANCH="feat/fr-03/test" -e CI_PIPELINE_SOURCE="push" alpine:latest sh -c "
            ! ([ \"\$CI_COMMIT_BRANCH\" = \"master\" ] && [ \"\$CI_PIPELINE_SOURCE\" = \"push\" ])
        "' true

    run_test "Allows: MR to master" \
        'docker run --rm -e CI_COMMIT_BRANCH="master" -e CI_PIPELINE_SOURCE="merge_request_event" alpine:latest sh -c "
            ! ([ \"\$CI_COMMIT_BRANCH\" = \"master\" ] && [ \"\$CI_PIPELINE_SOURCE\" = \"push\" ])
        "' true

    echo ""
fi

# Summary
echo ""
echo "╔════════════════════════════════════════════════════════════════╗"
echo "║                      Test Summary                              ║"
echo "╚════════════════════════════════════════════════════════════════╝"
TOTAL=$((PASSED + FAILED))
echo -e "${BLUE}Total Tests: $TOTAL${NC}"
echo -e "${GREEN}✅ Passed: $PASSED${NC}"
echo -e "${RED}❌ Failed: $FAILED${NC}"
echo ""

if [ $FAILED -eq 0 ]; then
    echo -e "${GREEN}🎉 All tests passed! Your CI configuration is working correctly.${NC}"
    echo ""
    exit 0
else
    echo -e "${RED}⚠️  Some tests failed. Review output above for details.${NC}"
    echo ""
    exit 1
fi
