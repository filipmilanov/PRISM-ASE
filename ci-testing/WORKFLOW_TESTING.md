# PRISM - Complete Workflow Testing Guide

This guide walks through the complete GitLab workflow from feature development to milestone release, with local testing at each step.

## Table of Contents

1. [Workflow Overview](#workflow-overview)
2. [Scenario 1: Feature Development (feat/ branch)](#scenario-1-feature-development-feat-branch)
3. [Scenario 2: Bug Fix (fix/ branch)](#scenario-2-bug-fix-fix-branch)
4. [Scenario 3: Milestone Release (release/ branch)](#scenario-3-milestone-release-release-branch)
5. [Local Testing Commands](#local-testing-commands)
6. [Common Issues and Solutions](#common-issues-and-solutions)

---

## Workflow Overview

```
┌─────────────────────────────────────────────────────────────┐
│                    PRISM Git Workflow                        │
└─────────────────────────────────────────────────────────────┘

                         master (protected)
                            │
                            │
    ┌───────────────────────┼───────────────────────┐
    │                       │                       │
    │ Milestone 1           │ Milestone 2           │ Milestone 3...
    │                       │                       │
release/ms1              release/ms2            release/ms3
    │                       │                       │
    ├─ feat/fr-01/adapter   ├─ feat/fr-05/sectors  ├─ ...
    ├─ feat/fr-02/params    ├─ fix/fr-04/waypoint  │
    ├─ fix/fr-01/timeout    ├─ ...                 │
    └─ ...                  │                       │
                            │                       │
    Squash merge ──────────►│                       │
    (per feature)           │                       │
                            │                       │
    Merge commit ───────────►                       │
    (release → master)      │                       │
    Tagged: ms1-viability   │                       │
                            │                       │
                     Tagged: ms2-edit-apply         │
                                                    │
                                             Tagged: ms3-must-have
```

**Key Points:**
- Regular branches (feat/, fix/, etc.) → **Squash merge**
- Release branches (release/ms*) → **Merge commit**
- Master is protected, no direct pushes
- Milestone tags on master after release merge

---

## Scenario 1: Feature Development (feat/ branch)

### The Flow

**Story:** You're implementing the cone editor feature (FR-03)

```
1. Create feature branch from master
2. Make changes and commit (WIP commits are OK)
3. Test branch name locally ✓
4. Test commit message locally ✓
5. Push to GitLab
6. Create MR using Default.md template
7. GitLab CI validates (branch name, commit, builds, tests)
8. Request review from adjacent role teammate
9. Address feedback
10. Get approval
11. Rebase onto latest master
12. Edit squash commit message
13. Squash merge to master
14. DON'T delete branch
```

### Local Testing Step-by-Step

#### Step 1: Setup and Branch Creation

```bash
# Navigate to project
cd /Users/I565686/Library/CloudStorage/OneDrive-SAPSE/Desktop/emarsys_projects/26ss-ase-pr-qse-07

# Ensure you're on latest master
git checkout master
git pull origin master

# Test your proposed branch name BEFORE creating it
export TEST_BRANCH="feat/fr-03/cone-crud-workflow"
docker run --rm -e CI_COMMIT_REF_NAME="$TEST_BRANCH" alpine:latest sh -c '
  apk add --no-cache bash grep > /dev/null 2>&1
  PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$"
  if echo "$CI_COMMIT_REF_NAME" | grep -qE "$PATTERN"; then
    echo "✅ Branch name valid: $CI_COMMIT_REF_NAME"
  else
    echo "❌ Invalid branch name: $CI_COMMIT_REF_NAME"
    exit 1
  fi
'

# If valid, create branch
git checkout -b feat/fr-03/cone-crud-workflow
```

#### Step 2: Make Changes

```bash
# Create or edit files
echo "// Cone editor implementation" > src/cone-editor.tsx

# Stage changes
git add src/cone-editor.tsx
```

#### Step 3: Test Commit Message BEFORE Committing

```bash
# Test your proposed commit message
export TEST_MSG="feat(fr-03): add cone create and delete interactions"
docker run --rm -e TEST_MSG="$TEST_MSG" alpine:latest sh -c '
  apk add --no-cache bash grep > /dev/null 2>&1
  TYPES="feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style"
  SCOPES="fr-0[1-9]|qa|devops|docs|adr"
  PATTERN="^(${TYPES})\((${SCOPES})\)!?: [a-z].{0,70}[^.]$"
  if echo "$TEST_MSG" | grep -qE "$PATTERN"; then
    echo "✅ Commit message valid: $TEST_MSG"
  else
    echo "❌ Invalid commit message: $TEST_MSG"
    exit 1
  fi
'

# If valid, commit
git commit -m "feat(fr-03): add cone create and delete interactions"
```

#### Step 4: Additional Commits (WIP is OK)

```bash
# You can make WIP commits - they'll be squashed later
git add src/cone-editor-tests.tsx
git commit -m "test(fr-03): add unit tests for cone editor"

git add docs/cone-editor.md
git commit -m "docs(fr-03): document cone editor api"
```

#### Step 5: Run Full Local Validation

```bash
# Test all validations before pushing
cd ci-testing
./test-ci-pipeline.sh

# Or test specific ones
./test-ci-pipeline.sh branch-name
./test-ci-pipeline.sh commit-message
```

#### Step 6: Push to GitLab

```bash
cd ..
git push origin feat/fr-03/cone-crud-workflow
```

#### Step 7: Create MR on GitLab

**In GitLab UI:**
1. Navigate to repository
2. Click **"Create merge request"** button
3. Select **"Default"** template from dropdown
4. Fill out template:
   ```markdown
   ## Description
   Implements cone CRUD operations with touch-friendly UI

   ## Type and Scope
   **Type:** [x] feat
   **Scope:** [x] fr-03

   ## Related Issues
   Closes #42
   Milestone: MS1

   ## Changes Made
   - Add cone create/delete/move functionality
   - Implement undo/redo stack
   - Add touch event handlers

   ## Testing Performed
   [x] Unit tests added
   [x] Manual testing performed

   ## Merge Strategy
   [x] Squash merge (DEFAULT)

   ## Pre-Merge Checklist
   [x] Branch name follows convention
   [x] All commit messages valid
   [x] Final squash commit message prepared
   [x] Branch NOT marked for deletion
   ```
5. Assign reviewer from **adjacent role** (e.g., if you're UI/UX, assign to DevOps)
6. Submit MR

#### Step 8: Watch GitLab CI Pipeline

GitLab automatically runs `.gitlab-ci.yml`:
- ✅ Validates branch name
- ✅ Validates commit messages
- ✅ Validates MR title
- ✅ Runs builds
- ✅ Runs tests

#### Step 9: Address Review Feedback

```bash
# Make requested changes
git add src/cone-editor.tsx
git commit -m "fix(fr-03): address review feedback on touch handlers"

# Push changes
git push origin feat/fr-03/cone-crud-workflow

# Reply to review comments in GitLab UI
```

#### Step 10: Before Merge - Rebase on Master

```bash
# Update with latest master
git fetch origin
git rebase origin/master

# If conflicts, resolve them
# Then push (force-with-lease is safe after rebase)
git push origin feat/fr-03/cone-crud-workflow --force-with-lease
```

#### Step 11: Merge (After Approval)

**In GitLab MR UI:**
1. Ensure **"Squash commits"** is CHECKED
2. Edit squash commit message:
   ```
   feat(fr-03): add cone create and delete interactions

   - Implement cone CRUD operations with touch support
   - Add undo/redo stack for cone operations
   - Add unit tests for cone editor
   - Update API documentation

   Closes #42
   Reviewed-by: Thomas Pintaric
   ```
3. Ensure **"Delete source branch"** is UNCHECKED
4. Click **"Merge"**

---

## Scenario 2: Bug Fix (fix/ branch)

### The Flow

**Story:** Parameter validation has a bug causing null pointer errors

```
1. Create fix branch from master
2. Fix the bug and add test
3. Test locally
4. Push and create MR with Default.md
5. Fast review (bugs are usually simpler)
6. Squash merge to master
```

### Local Testing

```bash
# Test branch name
export TEST_BRANCH="fix/fr-02/null-parameter-validation"
./ci-testing/test-ci-pipeline.sh branch-name

# Create branch
git checkout master
git pull origin master
git checkout -b fix/fr-02/null-parameter-validation

# Fix bug
vim src/validation.ts
vim src/validation.test.ts

# Test commit message
export TEST_MSG="fix(fr-02): handle null values in parameter validation"
docker run --rm -e TEST_MSG="$TEST_MSG" alpine:latest sh -c '
  apk add --no-cache bash grep > /dev/null 2>&1
  PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style)\((fr-0[1-9]|qa|devops|docs|adr)\)!?: [a-z].{0,70}[^.]$"
  echo "$TEST_MSG" | grep -qE "$PATTERN" && echo "✅ Valid" || echo "❌ Invalid"
'

# Commit
git add src/validation.ts src/validation.test.ts
git commit -m "fix(fr-02): handle null values in parameter validation"

# Test validation
cd ci-testing && ./test-ci-pipeline.sh && cd ..

# Push
git push origin fix/fr-02/null-parameter-validation

# Create MR using Default.md template
# Same process as feature branch
```

---

## Scenario 3: Milestone Release (release/ branch)

### The Flow

**Story:** Completing Milestone 1 with FR-01 implemented

```
┌─────────────────────────────────────────────────────────────┐
│              Milestone 1 Release Workflow                    │
└─────────────────────────────────────────────────────────────┘

1. Create release/ms1 from master (at start of milestone)
2. Feature branches target release/ms1 (not master)
3. Features get squash merged into release/ms1
4. At milestone end, create MR: release/ms1 → master
5. Use Release.md template
6. Get 2 approvals (Team Coordinator + 1)
7. MERGE COMMIT (NOT squash)
8. Tag milestone on master
9. Create GitLab Release
```

### Detailed Steps

#### Phase 1: Start Milestone 1

```bash
# At beginning of MS1
cd /Users/I565686/Library/CloudStorage/OneDrive-SAPSE/Desktop/emarsys_projects/26ss-ase-pr-qse-07

# Create release branch from master
git checkout master
git pull origin master
git checkout -b release/ms1

# Push release branch
git push origin release/ms1
```

#### Phase 2: Feature Development (targets release/ms1)

```bash
# Create feature branch from release/ms1
git checkout release/ms1
git pull origin release/ms1
git checkout -b feat/fr-01/ros2-adapter

# Implement feature
echo "# ROS2 Adapter" > src/adapter.py
git add src/adapter.py
git commit -m "feat(fr-01): implement ros2 configuration adapter"

# Push
git push origin feat/fr-01/ros2-adapter

# Create MR in GitLab UI:
# Source: feat/fr-01/ros2-adapter
# Target: release/ms1  ← NOTE: NOT master!
# Template: Default.md
# Merge strategy: Squash ✓

# After approval, squash merge into release/ms1
```

#### Phase 3: Multiple Features During Milestone

```bash
# Feature 2
git checkout release/ms1
git pull origin release/ms1
git checkout -b feat/fr-01/zenoh-router
# ... implement, commit, push, MR → release/ms1

# Feature 3
git checkout release/ms1
git pull origin release/ms1
git checkout -b feat/fr-02/parameter-panel
# ... implement, commit, push, MR → release/ms1

# Bug fix during milestone
git checkout release/ms1
git pull origin release/ms1
git checkout -b fix/fr-01/adapter-timeout
# ... fix, commit, push, MR → release/ms1
```

#### Phase 4: End of Milestone - Create Release MR

```bash
# Ensure release/ms1 has all features
git checkout release/ms1
git pull origin release/ms1

# Test branch name (should pass for release/)
export TEST_BRANCH="release/ms1"
docker run --rm -e CI_COMMIT_REF_NAME="$TEST_BRANCH" alpine:latest sh -c '
  apk add --no-cache bash grep > /dev/null 2>&1
  # release/ branches are allowed
  if echo "$CI_COMMIT_REF_NAME" | grep -qE "^release/"; then
    echo "✅ Release branch valid"
  else
    echo "❌ Invalid"
  fi
'

# View all commits that will be in the release
git log master..release/ms1 --oneline

# Push release branch
git push origin release/ms1
```

**Create MR in GitLab UI:**
1. Source: `release/ms1`
2. Target: `master`
3. Template: **"Release"** (not Default!)
4. Fill out Release.md template:

```markdown
## Milestone Release MR

**Release Version:** MS1
**Release Date:** 2026-04-15
**Release Tag:** ms1-viability

## Milestone Summary

**Milestone Objective:**
Verify integration viability between ROS2, Zenoh, and React

**Key Achievements:**
- FR-01 (ROS2 Configuration Bridge) implemented
- Parameter write confirmed on mock ROS2 server
- Basic cone-map visualization working
- Foxglove vs Rerun decision documented (chose Foxglove)
- CI/CD pipeline operational

## Functional Requirements Completed

### Must-Have Features
- [x] FR-01: ROS2 Configuration Bridge (80h)
  - Configuration Adapter Node implemented
  - Zenoh Router working
  - Parameter validation working
- [ ] FR-02: Parameter Panel (partial - 40% complete)
- [ ] FR-03: Cone-Map Editor (partial - 30% complete)

## Milestone-Specific Acceptance Criteria

### MS1: Integration Viability Verified
- [x] Foxglove vs Rerun technology decision made
- [x] Parameter write confirmed on mock ROS2 server
- [x] At least 20 cone markers stream into React
- [x] Basic visualization streaming works
- [x] Initial cone-map canvas prototype functional
- [x] CI/CD pipeline operational

## Testing Summary

**Unit Test Coverage:**
- Python (Adapter): 85%
- TypeScript (Router): 82%
- React App: 78%
- Overall: 82% ✓

**Integration Tests:**
- [x] Parameter write round-trip working
- [x] Zenoh message routing verified

**Known Issues:**
None blocking MS1 delivery

## Merge Strategy

- [x] **Merge commit** (REQUIRED for release/)
- UNCHECK "Squash commits"
- This preserves full history of MS1 features

## Pre-Merge Checklist

- [x] All planned features merged into release/ms1
- [x] At least 2 approvals (Team Coordinator + 1)
- [x] All CI/CD pipelines pass
- [x] Manual testing on tablet completed
- [x] Milestone presentation prepared
- [x] "Delete source branch" UNCHECKED

## Post-Merge Actions

Team Coordinator will:
1. Tag milestone on master: `ms1-viability`
2. Create GitLab Release
3. Notify sponsor/tutor
```

5. Assign reviewers: **Team Coordinator + 1 other**
6. CRITICAL: **UNCHECK "Squash commits"** (use merge commit)
7. Submit MR

#### Phase 5: After Merge - Tagging

**After MR is merged (Team Coordinator responsibility):**

```bash
# Pull merged changes
git checkout master
git pull origin master

# Test MR title format (for release MRs)
export MR_TITLE="release(qa): milestone 1 integration complete"
docker run --rm -e MR_TITLE="$MR_TITLE" alpine:latest sh -c '
  apk add --no-cache bash grep > /dev/null 2>&1
  PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|release)\((fr-0[1-9]|qa|devops|docs|adr)\)!?: [a-z].{0,100}$"
  echo "$MR_TITLE" | grep -qE "$PATTERN" && echo "✅ Valid" || echo "❌ Invalid"
'

# Create annotated tag
git tag -a ms1-viability -m "Milestone 1: Integration viability verified

- FR-01 (ROS2 Configuration Bridge) complete
- Foxglove vs Rerun decision: Foxglove
- Parameter write round-trip working
- Basic visualization streaming operational
- CI/CD pipeline established

Merge request: !12"

# Push tag
git push origin ms1-viability

# Verify tag
git tag -l -n9 ms1-viability
```

**Create GitLab Release (in UI):**
1. Navigate to: Repository → Tags
2. Find `ms1-viability` tag
3. Click "Create release"
4. Add:
   - Release notes
   - Demo video link
   - Known issues
   - Links to milestone artifacts

---

## Local Testing Commands

### Quick Reference

```bash
# Test everything
cd ci-testing
./test-ci-pipeline.sh

# Test specific category
./test-ci-pipeline.sh branch-name
./test-ci-pipeline.sh commit-message
./test-ci-pipeline.sh mr-title
./test-ci-pipeline.sh no-direct-push

# Test proposed branch name
export TEST_BRANCH="feat/fr-03/my-feature"
docker run --rm -e CI_COMMIT_REF_NAME="$TEST_BRANCH" alpine:latest sh -c '
  apk add --no-cache bash grep > /dev/null 2>&1
  PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$"
  echo "$CI_COMMIT_REF_NAME" | grep -qE "$PATTERN" && echo "✅" || echo "❌"
'

# Test proposed commit message
export TEST_MSG="feat(fr-03): add feature"
docker run --rm -e TEST_MSG="$TEST_MSG" alpine:latest sh -c '
  apk add --no-cache bash grep > /dev/null 2>&1
  PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style)\((fr-0[1-9]|qa|devops|docs|adr)\)!?: [a-z].{0,70}[^.]$"
  echo "$TEST_MSG" | grep -qE "$PATTERN" && echo "✅" || echo "❌"
'

# Test proposed MR title
export MR_TITLE="feat(fr-03): implement cone interactions"
docker run --rm -e MR_TITLE="$MR_TITLE" alpine:latest sh -c '
  apk add --no-cache bash grep > /dev/null 2>&1
  PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|release)\((fr-0[1-9]|qa|devops|docs|adr)\)!?: [a-z].{0,100}$"
  echo "$MR_TITLE" | grep -qE "$PATTERN" && echo "✅" || echo "❌"
'

# Simulate direct push to master (should fail)
docker run --rm -e CI_COMMIT_BRANCH="master" -e CI_PIPELINE_SOURCE="push" alpine:latest sh -c '
  if [ "$CI_COMMIT_BRANCH" = "master" ] && [ "$CI_PIPELINE_SOURCE" = "push" ]; then
    echo "❌ Would be blocked by GitLab CI"
    exit 1
  fi
'
```

### Pre-Commit Hook (Optional)

Create `.git/hooks/commit-msg` to validate locally:

```bash
cat > .git/hooks/commit-msg << 'EOF'
#!/bin/bash

COMMIT_MSG=$(cat "$1")

TYPES="feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style"
SCOPES="fr-0[1-9]|qa|devops|docs|adr"
PATTERN="^(${TYPES})\((${SCOPES})\)!?: [a-z].{0,70}[^.]$"

if ! echo "$COMMIT_MSG" | grep -qE "$PATTERN"; then
  echo "❌ ERROR: Commit message does not follow Conventional Commits"
  echo ""
  echo "Current message: $COMMIT_MSG"
  echo ""
  echo "Expected format: type(scope): description"
  echo "Example: feat(fr-03): add cone editor"
  exit 1
fi

echo "✅ Commit message valid"
EOF

chmod +x .git/hooks/commit-msg
```

---

## Common Issues and Solutions

### Issue 1: Branch Name Fails Validation

**Symptom:**
```
❌ ERROR: Branch name 'feature/cone-editor' does not follow conventions
```

**Solution:**
```bash
# Wrong: feature/cone-editor (wrong type)
# Wrong: feat/cone-editor (missing scope)
# Wrong: feat/fr-03/ConeEditor (has uppercase)
# Right: feat/fr-03/cone-editor

# Rename your branch
git branch -m feat/fr-03/cone-editor

# If already pushed
git push origin --delete feature/cone-editor
git push origin feat/fr-03/cone-editor
```

### Issue 2: Commit Message Fails Validation

**Symptom:**
```
❌ ERROR: Commit message "Added cone editor" doesn't follow format
```

**Solution:**
```bash
# Wrong: "Added cone editor" (no type/scope, wrong tense)
# Wrong: "feat: add cone editor" (missing scope)
# Wrong: "feat(fr-03): Add cone editor" (uppercase)
# Right: "feat(fr-03): add cone editor"

# Amend your last commit
git commit --amend -m "feat(fr-03): add cone editor"

# If already pushed, force push
git push origin feat/fr-03/cone-editor --force-with-lease
```

### Issue 3: Accidentally Pushed to Master

**Symptom:**
```
❌ ERROR: Direct push to master detected
```

**Solution:**
```bash
# This should be blocked by GitLab, but if it somehow happens:

# 1. Create feature branch from your commit
git checkout -b feat/fr-03/emergency-fix

# 2. Reset master to remote state (WARNING: destructive)
git checkout master
git reset --hard origin/master

# 3. Push feature branch and create MR
git checkout feat/fr-03/emergency-fix
git push origin feat/fr-03/emergency-fix
```

### Issue 4: Used Squash for Release Branch

**Symptom:**
```
Release history lost - only 1 commit visible
```

**Solution:**
```bash
# Prevention: Always UNCHECK "Squash commits" for release/ branches

# If it happened:
# 1. Revert the squashed commit
git revert <squash-commit-hash>

# 2. Re-merge with merge commit
git merge --no-ff release/ms1
```

### Issue 5: Deleted Release Branch

**Symptom:**
```
Cannot trace milestone history
```

**Solution:**
```bash
# Prevention: Always UNCHECK "Delete source branch"

# Recovery:
# Check if branch exists in remote
git ls-remote --heads origin

# If branch deleted, restore from tag
git checkout -b release/ms1 ms1-viability
git push origin release/ms1
```

### Issue 6: Wrong Template Used

**Symptom:**
```
Used Default.md for release/ branch (or vice versa)
```

**Solution:**
- **Before merge:** Edit MR description in GitLab UI, select correct template
- **After merge:** Update release notes and documentation manually

---

## Workflow Validation Checklist

Before pushing any branch, verify:

```bash
# 1. Branch name valid?
./ci-testing/test-ci-pipeline.sh branch-name

# 2. Last commit message valid?
git log -1 --pretty=format:%s | grep -qE "^(feat|fix|hotfix|spike|docs|test|chore|revert)\((fr-0[1-9]|qa|devops|docs|adr)\)!?: [a-z]"

# 3. All validations pass?
./ci-testing/test-ci-pipeline.sh

# 4. Not on master?
git branch --show-current | grep -v "^master$"

# If all pass, push!
git push origin $(git branch --show-current)
```

---

## Summary

**Regular Feature/Fix:**
1. Branch: `feat/fr-XX/description` or `fix/fr-XX/description`
2. Target: `master` (or `release/msX` during milestone)
3. Template: `Default.md`
4. Merge: **Squash**
5. Approvals: 1
6. Delete branch: NO

**Milestone Release:**
1. Branch: `release/ms1`
2. Target: `master`
3. Template: `Release.md`
4. Merge: **Merge commit** (NOT squash)
5. Approvals: 2 (Team Coordinator + 1)
6. Delete branch: NO
7. Post-merge: Tag + GitLab Release

**Local Testing:**
- Use `./ci-testing/test-ci-pipeline.sh` before every push
- Test branch names before creating branches
- Test commit messages before committing
- Verify full workflow with Docker commands

---

**Document Version:** 1.0
**Last Updated:** 2026-04-06
**Maintained By:** DevOps (Gordan Pendic)
