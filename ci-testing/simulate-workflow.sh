#!/bin/bash

# PRISM - Interactive Workflow Simulator
# This script walks you through the complete workflow with validation

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m'

echo ""
echo "╔════════════════════════════════════════════════════════════════╗"
echo "║         PRISM Git Workflow - Interactive Simulator             ║"
echo "╚════════════════════════════════════════════════════════════════╝"
echo ""

# Function to pause for user
pause() {
    echo ""
    read -p "Press ENTER to continue..."
    echo ""
}

# Function to validate branch name
validate_branch() {
    local branch=$1
    docker run --rm -e CI_COMMIT_REF_NAME="$branch" alpine:latest sh -c '
        apk add --no-cache bash grep > /dev/null 2>&1
        PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$"
        echo "$CI_COMMIT_REF_NAME" | grep -qE "$PATTERN"
    ' > /dev/null 2>&1
}

# Function to validate commit
validate_commit() {
    local msg=$1
    docker run --rm -e TEST_MSG="$msg" alpine:latest sh -c '
        apk add --no-cache bash grep > /dev/null 2>&1
        PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style)\((fr-0[1-9]|qa|devops|docs|adr)\)!?: [a-z].{0,70}[^.]$"
        echo "$TEST_MSG" | grep -qE "$PATTERN"
    ' > /dev/null 2>&1
}

# Menu
echo -e "${CYAN}Select workflow scenario to simulate:${NC}"
echo ""
echo "1. Feature Development (feat/ branch → master)"
echo "2. Bug Fix (fix/ branch → master)"
echo "3. Milestone Release (release/msX → master)"
echo "4. Quick validation test"
echo "5. Exit"
echo ""
read -p "Enter choice [1-5]: " choice

case $choice in
    1)
        echo ""
        echo -e "${BLUE}━━━ Scenario 1: Feature Development ━━━${NC}"
        echo ""

        # Step 1
        echo -e "${YELLOW}Step 1: Propose branch name${NC}"
        read -p "Enter branch name (e.g., feat/fr-03/cone-editor): " BRANCH_NAME

        if validate_branch "$BRANCH_NAME"; then
            echo -e "${GREEN}✅ Branch name valid!${NC}"
        else
            echo -e "${RED}❌ Branch name invalid!${NC}"
            echo "Expected format: type/scope/description"
            echo "Example: feat/fr-03/cone-editor"
            exit 1
        fi
        pause

        # Step 2
        echo -e "${YELLOW}Step 2: Propose commit message${NC}"
        read -p "Enter commit message: " COMMIT_MSG

        if validate_commit "$COMMIT_MSG"; then
            echo -e "${GREEN}✅ Commit message valid!${NC}"
        else
            echo -e "${RED}❌ Commit message invalid!${NC}"
            echo "Expected format: type(scope): description"
            echo "Example: feat(fr-03): add cone editor"
            exit 1
        fi
        pause

        # Step 3
        echo -e "${YELLOW}Step 3: Commands to execute${NC}"
        echo ""
        echo "# Create and checkout branch"
        echo -e "${GREEN}git checkout master${NC}"
        echo -e "${GREEN}git pull origin master${NC}"
        echo -e "${GREEN}git checkout -b $BRANCH_NAME${NC}"
        echo ""
        echo "# Make changes and commit"
        echo -e "${GREEN}git add .${NC}"
        echo -e "${GREEN}git commit -m \"$COMMIT_MSG\"${NC}"
        echo ""
        echo "# Test locally"
        echo -e "${GREEN}cd ci-testing && ./test-ci-pipeline.sh && cd ..${NC}"
        echo ""
        echo "# Push to GitLab"
        echo -e "${GREEN}git push origin $BRANCH_NAME${NC}"
        echo ""
        pause

        # Step 4
        echo -e "${YELLOW}Step 4: Create MR in GitLab UI${NC}"
        echo ""
        echo "1. Click 'Create merge request'"
        echo "2. Select 'Default' template"
        echo "3. Fill out template sections"
        echo "4. Ensure 'Squash commits' is CHECKED ✓"
        echo "5. Ensure 'Delete source branch' is UNCHECKED"
        echo "6. Assign reviewer from adjacent role"
        echo "7. Submit MR"
        pause

        # Step 5
        echo -e "${YELLOW}Step 5: After approval, merge${NC}"
        echo ""
        echo "1. Rebase on master: git rebase origin/master"
        echo "2. Edit squash commit message in MR UI"
        echo "3. Click 'Merge' button"
        echo "4. Branch remains (not deleted)"
        echo ""
        echo -e "${GREEN}✅ Feature merged to master!${NC}"
        ;;

    2)
        echo ""
        echo -e "${BLUE}━━━ Scenario 2: Bug Fix ━━━${NC}"
        echo ""
        echo "Similar to feature development, but:"
        echo "  - Use fix/ prefix"
        echo "  - Usually simpler/faster review"
        echo "  - Still squash merge"
        echo ""
        echo "Example branch: fix/fr-02/null-validation"
        echo "Example commit: fix(fr-02): handle null parameter values"
        ;;

    3)
        echo ""
        echo -e "${BLUE}━━━ Scenario 3: Milestone Release ━━━${NC}"
        echo ""

        echo -e "${YELLOW}Phase 1: Start Milestone${NC}"
        echo ""
        echo "git checkout master"
        echo "git pull origin master"
        echo "git checkout -b release/ms1"
        echo "git push origin release/ms1"
        pause

        echo -e "${YELLOW}Phase 2: Feature Development (targets release/ms1)${NC}"
        echo ""
        echo "git checkout release/ms1"
        echo "git checkout -b feat/fr-01/adapter"
        echo "# ... develop ..."
        echo "git push origin feat/fr-01/adapter"
        echo ""
        echo "Create MR: feat/fr-01/adapter → release/ms1"
        echo "Use Default.md template"
        echo "Squash merge into release/ms1 ✓"
        pause

        echo -e "${YELLOW}Phase 3: End of Milestone - Release MR${NC}"
        echo ""
        echo "git checkout release/ms1"
        echo "git pull origin release/ms1"
        echo "git push origin release/ms1"
        echo ""
        echo "Create MR: release/ms1 → master"
        echo "Use Release.md template ⚠️"
        echo "UNCHECK 'Squash commits' (use merge commit) ⚠️"
        echo "Request 2 approvals ⚠️"
        pause

        echo -e "${YELLOW}Phase 4: After Merge - Tagging${NC}"
        echo ""
        echo "git checkout master"
        echo "git pull origin master"
        echo "git tag -a ms1-viability -m 'Milestone 1: Integration viability verified'"
        echo "git push origin ms1-viability"
        echo ""
        echo "Then create GitLab Release from tag in UI"
        echo ""
        echo -e "${GREEN}✅ Milestone 1 complete!${NC}"
        ;;

    4)
        echo ""
        echo -e "${BLUE}━━━ Quick Validation Test ━━━${NC}"
        echo ""

        echo "Testing valid examples..."
        echo ""

        # Test valid branch
        if validate_branch "feat/fr-03/cone-editor"; then
            echo -e "${GREEN}✅ feat/fr-03/cone-editor${NC}"
        fi

        # Test valid commit
        if validate_commit "feat(fr-03): add cone editor"; then
            echo -e "${GREEN}✅ feat(fr-03): add cone editor${NC}"
        fi

        echo ""
        echo "Testing invalid examples..."
        echo ""

        # Test invalid branch
        if ! validate_branch "feature/cone-editor"; then
            echo -e "${RED}❌ feature/cone-editor (wrong type)${NC}"
        fi

        # Test invalid commit
        if ! validate_commit "Added feature"; then
            echo -e "${RED}❌ Added feature (no format)${NC}"
        fi

        echo ""
        echo -e "${GREEN}Validation working correctly!${NC}"
        ;;

    5)
        echo "Exiting..."
        exit 0
        ;;

    *)
        echo "Invalid choice"
        exit 1
        ;;
esac

echo ""
echo "╔════════════════════════════════════════════════════════════════╗"
echo "║                  Simulation Complete                           ║"
echo "╚════════════════════════════════════════════════════════════════╝"
echo ""
echo "For detailed documentation, see:"
echo "  - WORKFLOW_TESTING.md"
echo "  - CI_LOCAL_TESTING.md"
echo "  - GIT_WORKFLOW.md"
echo "  - GITLAB_SETUP.md"
echo ""
