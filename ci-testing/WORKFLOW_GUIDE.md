# PRISM - Git Workflow & GitLab CI/CD Guide

Complete guide for Git workflow conventions, GitLab CI/CD pipeline, and development practices for the PRISM project.

**Version:** 2.0
**Last Updated:** 2026-04-06
**Maintained By:** DevOps (Gordan Pendic)

---

## Authoritative Reference

This document implements the conventions defined in:

**📖 [Git Workflow Conventions (Proposal) v1.0.0](https://reset.inso-world.com/repo/2026ss-ase-pr-group/26ss-ase-pr-qse-07/-/wikis/Git-Workflow-Conventions)**
*by Thomas Pintaric (2026-03-26)*

Where this implementation guide and the wiki proposal differ, the wiki document is authoritative. This guide provides practical implementation details, CI/CD automation, and local testing tools based on those conventions.

---

## Table of Contents

1. [Branch Naming Convention](#1-branch-naming-convention)
2. [Branch Types & Merge Strategies](#2-branch-types--merge-strategies)
3. [Commit Message Format](#3-commit-message-format)
4. [Merge Request Workflow](#4-merge-request-workflow)
5. [GitLab CI/CD Pipeline](#5-gitlab-cicd-pipeline)
6. [Local Testing](#6-local-testing)
7. [Workflow Examples](#7-workflow-examples)
8. [4-Eyes Principle](#8-4-eyes-principle)
9. [Troubleshooting](#9-troubleshooting)

---

## 1. Branch Naming Convention

All branches MUST follow this naming pattern:

```
type/scope/description-in-kebab-case
```

### Valid Types
- `feat` - New feature development
- `fix` - Bug fixes
- `hotfix` - Critical production fixes
- `docs` - Documentation only
- `test` - Test additions/updates
- `chore` - Build/tooling changes
- `spike` - Experimental/POC work
- `revert` - Revert previous changes
- `release` - Milestone integration

### Valid Scopes
- `fr-01` to `fr-09` - Functional requirements (FR-01: ROS2 Bridge, FR-02: Parameters, FR-03: Cone Editor, etc.)
- `qa` - Cross-cutting QA, acceptance testing
- `devops` - CI/CD, deployment, infrastructure
- `docs` - Project documentation
- `adr` - Architecture Decision Records

### Examples
```bash
feat/fr-03/cone-crud-workflow
fix/fr-02/null-parameter-validation
hotfix/fr-01/adapter-crash
docs/docs/workflow-guide
test/qa/ms3-acceptance
chore/devops/update-ci
release/ms1
```

### Alternative Formats (Also Accepted)
- **GitLab-native:** `123-cone-crud-workflow` (issue ID + description)
- **Hybrid:** `feat/123-fr-03-cone-delete-undo` (type/issue/FR/description)

---

## 2. Branch Types & Merge Strategies

| Type | Purpose | Target | Merge Strategy | Lifespan |
|------|---------|--------|----------------|----------|
| `feat/` | New feature | master or release/msX | **Squash** | 1-2 weeks |
| `fix/` | Bug fix | master or release/msX | **Squash** | 1-3 days |
| `hotfix/` | Urgent fix | master | **Squash** | <1 day |
| `docs/` | Documentation | master | **Squash** | 1-3 days |
| `test/` | Tests | master or release/msX | **Squash** | 1-3 days |
| `chore/` | Tooling | master | **Squash** | 1-3 days |
| `spike/` | POC/Exploration | master | **Squash** | 1-5 days |
| `revert/` | Undo changes | master | **Squash** | <1 day |
| `release/` | Milestone | master | **Merge commit** | 2-4 weeks |

### Squash Merge (Default)
**Used for:** All branches EXCEPT `release/`

**Purpose:**
- Collapses all WIP commits into one semantic commit
- Keeps master history clean
- Makes `git log` readable and `git bisect` effective

**How to:**
1. Ensure "Squash commits" is CHECKED in MR
2. Edit squash commit message before merging
3. Merge the MR

### Merge Commit (Release Branches Only)
**Used for:** `release/msX` branches only

**Purpose:**
- Preserves full integration history for milestone audit
- Merge commit becomes target for milestone tags

**How to:**
1. **UNCHECK** "Squash commits" in MR
2. Use merge commit message with milestone summary
3. After merge, tag: `git tag -a ms1 -m "Milestone 1"`

---

## 3. Commit Message Format

All commits merged to master MUST follow **Conventional Commits** format.

### Format

```
type(scope): description

[optional body]

[optional footer]
```

### Type
- `feat` - New feature
- `fix` - Bug fix
- `hotfix` - Urgent fix
- `docs` - Documentation
- `style` - Formatting
- `refactor` - Code refactoring
- `perf` - Performance improvement
- `test` - Tests
- `build` - Build system
- `ci` - CI/CD changes
- `chore` - Maintenance
- `revert` - Revert commit

### Scope
Use the same scopes as branch names: `fr-01` to `fr-09`, `qa`, `devops`, `docs`, `adr`

### Description Rules
- Use **imperative mood**: "add feature" not "added feature"
- Start with **lowercase**
- **No period** at end
- Max **72 characters** (including type and scope)

### Examples

**Simple commit:**
```
feat(fr-03): add drag-and-drop positioning
```

**Commit with body:**
```
fix(fr-02): handle null parameter values

- Add null checks before type validation
- Return descriptive error messages
- Add unit tests for null cases

Closes #128
```

**Breaking change:**
```
feat(fr-01)!: change adapter configuration schema

BREAKING CHANGE: Parameter write endpoint now requires reason field.
Update all API clients.

Closes #156
```

---

## 4. Merge Request Workflow

### MR Templates

Two templates available in `.gitlab/merge_request_templates/`:

#### Default.md
**Use for:** `feat/`, `fix/`, `hotfix/`, `docs/`, `test/`, `chore/`, `spike/`, `revert/`

**Key sections:**
- Type and scope selection
- Related issues (`Closes #XX`)
- Testing performed
- Merge strategy: **Squash** ✓
- Pre-merge checklist
- 4-eyes principle reminder

#### Release.md
**Use for:** `release/msX` branches only

**Key sections:**
- Milestone summary
- FR completion tracking
- Acceptance criteria per milestone
- Test coverage and NFRs
- Merge strategy: **Merge commit** (NOT squash) ⚠️
- Post-merge tagging workflow

### Required Approvals

**Standard MRs:**
- Minimum **1 approval** (4-eyes principle)
- Reviewer from **adjacent role** (preferred)
- Author cannot approve own MR

**Release MRs:**
- Minimum **2 approvals**
- Team Coordinator approval required
- At least one from Technical Architect or Test Lead

### Pre-Merge Checklist

**Before every merge:**
- [ ] Branch name follows convention
- [ ] All commits follow Conventional Commits (or will be squashed)
- [ ] All CI/CD pipelines pass
- [ ] At least required approvals received
- [ ] Branch rebased onto latest master
- [ ] Squash commit message edited (for squash merge)
- [ ] **"Delete source branch" is UNCHECKED** ⚠️

**Why keep branches?**
- Academic evaluation traceability
- Milestone integration history preserved
- Team can review past work

---

## 5. GitLab CI/CD Pipeline

### Pipeline Stages

The `.gitlab-ci.yml` defines 3 stages:

```
validate → build → test
```

### 1. Validate Stage

**Jobs:**
- `validate:branch-name` - Enforces type/scope/description format
- `validate:commit-message` - Enforces Conventional Commits
- `validate:mr-title` - Validates MR title format
- `validate:no-direct-push-to-master` - Blocks direct pushes

**Blocking:** Yes - MR cannot merge if validation fails

### 2. Build Stage

**Jobs:**
- `build:configuration-adapter` - Python/rclpy component (FR-01)
- `build:zenoh-router` - TypeScript/Node.js component (FR-01)
- `build:react-app` - React web application (FR-02 to FR-09)

**Blocking:** Yes - MR cannot merge if builds fail

**Current status:** Placeholder jobs (TODO - implement actual build steps)

### 3. Test Stage

**Jobs:**
- `test:unit-python` - Python unit tests (>80% coverage target)
- `test:unit-typescript` - TypeScript unit tests (>80% coverage target)
- `test:integration` - Cross-component integration tests
- `test:e2e` - End-to-end workflow tests (allow_failure: true)
- `test:ms3-workflow-acceptance` - 20-minute workflow test (allow_failure: true)

**Blocking:** Unit and integration tests must pass; E2E tests are advisory

**Current status:** Placeholder jobs (TODO - implement actual tests)

### What's Enforced vs Advisory

✅ **Enforced (blocks merge):**
- Branch naming convention
- Commit message format
- Build success
- Unit and integration tests

⚠️ **Advisory (doesn't block merge):**
- E2E tests (allow_failure: true)
- MS3 acceptance test (allow_failure: true)

⚠️ **Requires discipline (Free tier limitation):**
- 4-eyes principle (1 approval)
- Adjacent role reviewer preference
- Squash vs merge commit selection
- Branch retention (don't delete)

---

## 6. Local Testing

### Quick Start

Test all validations before pushing:

```bash
cd ci-testing
./test-ci-pipeline.sh
```

**Expected output:**
```
Total Tests: 22
✅ Passed: 22
❌ Failed: 0
```

### Test Individual Validations

```bash
# Test branch name
./test-ci-pipeline.sh branch-name

# Test commit message
./test-ci-pipeline.sh commit-message

# Test MR title
./test-ci-pipeline.sh mr-title

# Test master protection
./test-ci-pipeline.sh no-direct-push
```

### Test Before Creating Branch

```bash
export TEST_BRANCH="feat/fr-03/cone-editor"
docker run --rm -e CI_COMMIT_REF_NAME="$TEST_BRANCH" alpine:latest sh -c '
  apk add -q bash grep
  PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$"
  echo "$CI_COMMIT_REF_NAME" | grep -qE "$PATTERN" && echo "✅" || echo "❌"
'
```

### Test Before Committing

```bash
export TEST_MSG="feat(fr-03): add cone editor"
docker run --rm -e TEST_MSG="$TEST_MSG" alpine:latest sh -c '
  apk add -q bash grep
  PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style)\((fr-0[1-9]|qa|devops|docs|adr)\)!?: [a-z].{0,70}[^.]$"
  echo "$TEST_MSG" | grep -qE "$PATTERN" && echo "✅" || echo "❌"
'
```

### Interactive Workflow Simulator

```bash
cd ci-testing
./simulate-workflow.sh

# Options:
# 1. Feature Development
# 2. Bug Fix
# 3. Milestone Release
# 4. Quick validation test
```

---

## 7. Workflow Examples

### Feature Development

```bash
# 1. Create feature branch from master
git checkout master
git pull origin master
git checkout -b feat/fr-03/cone-editor

# 2. Make changes and commit (WIP commits are OK)
git add .
git commit -m "feat(fr-03): add cone create and delete interactions"

# 3. Test locally
cd ci-testing && ./test-ci-pipeline.sh && cd ..

# 4. Push to remote
git push origin feat/fr-03/cone-editor

# 5. Create MR on GitLab
# - Use Default.md template
# - Ensure "Squash commits" is CHECKED
# - Request review from adjacent role
# - Submit MR

# 6. Address review feedback
git add .
git commit -m "fix(fr-03): address review comments"
git push origin feat/fr-03/cone-editor

# 7. Before merge, rebase onto master
git fetch origin
git rebase origin/master
git push origin feat/fr-03/cone-editor --force-with-lease

# 8. After approval, merge via GitLab UI
# - Edit squash commit message
# - Ensure "Delete source branch" is UNCHECKED
# - Click "Merge"
```

### Bug Fix

```bash
# 1. Create fix branch
git checkout master
git pull origin master
git checkout -b fix/fr-02/null-validation

# 2. Fix bug and add test
git add .
git commit -m "fix(fr-02): handle null parameter values"

# 3. Test locally
cd ci-testing && ./test-ci-pipeline.sh && cd ..

# 4. Push and create MR
git push origin fix/fr-02/null-validation

# 5. After approval, squash merge to master
```

### Milestone Release

```bash
# Phase 1: Start milestone (at MS1 start)
git checkout master
git pull origin master
git checkout -b release/ms1
git push origin release/ms1

# Phase 2: Feature development (targets release/ms1)
git checkout release/ms1
git checkout -b feat/fr-01/adapter
# ... develop ...
git push origin feat/fr-01/adapter
# Create MR: feat/fr-01/adapter → release/ms1 (squash merge)

# Phase 3: End of milestone - Release MR
git checkout release/ms1
git pull origin release/ms1
git push origin release/ms1
# Create MR: release/ms1 → master
# - Use Release.md template
# - UNCHECK "Squash commits" (use merge commit)
# - Request 2 approvals
# - Submit MR

# Phase 4: After merge - Tag milestone
git checkout master
git pull origin master
git tag -a ms1-viability -m "Milestone 1: Integration viability verified

- FR-01 (ROS2 Configuration Bridge) complete
- Foxglove vs Rerun decision: Foxglove
- CI/CD pipeline established

Merge request: !12"

git push origin ms1-viability

# Create GitLab Release from tag in UI
```

---

## 8. 4-Eyes Principle

### Review Assignment Preference

Prefer reviewers from **adjacent roles** for cross-training:

| Your Role | Preferred Reviewer |
|-----------|-------------------|
| Team Coordinator | Test Lead |
| Test Lead | Technical Architect |
| Technical Architect | UI/UX Expert |
| DevOps | Web Technologies Expert |
| ROS/Robotics Expert | Team Coordinator |
| Web Technologies Expert | DevOps |

### As Author
- Assign at least one reviewer before marking MR ready
- Respond to all review comments
- Re-request review after addressing feedback

### As Reviewer
- Review within 24 hours of assignment
- Check:
  - Code correctness and quality
  - Test coverage
  - Documentation updates
  - Security implications
  - Alignment with architecture
- Approve only when all concerns addressed

---

## 9. Troubleshooting

### Branch Name Validation Fails

**Error:**
```
Branch name 'feature/my-feature' does not follow convention
```

**Solution:**
```bash
# Wrong formats:
feature/my-feature    # Wrong type
feat/my-feature       # Missing scope
feat/fr-03/MyFeature  # Has uppercase

# Correct format:
feat/fr-03/my-feature

# Rename branch:
git branch -m feat/fr-03/my-feature
git push origin --delete feature/my-feature
git push origin feat/fr-03/my-feature
```

### Commit Message Validation Fails

**Error:**
```
Commit message "Added feature" doesn't follow format
```

**Solution:**
```bash
# Wrong formats:
"Added feature"           # No type/scope, wrong tense
"feat: add feature"       # Missing scope
"feat(fr-03): Add feature" # Uppercase

# Correct format:
"feat(fr-03): add feature"

# Amend commit:
git commit --amend -m "feat(fr-03): add feature"
git push origin feat/fr-03/my-feature --force-with-lease
```

### Accidentally Pushed to Master

**Error:**
```
Direct push to master detected
```

**Solution:**
```bash
# Should be blocked by GitLab, but if it happens:

# 1. Create feature branch from your commit
git checkout -b feat/fr-03/emergency-fix

# 2. Reset master (coordinate with team first!)
git checkout master
git reset --hard origin/master

# 3. Push feature branch and create MR
git checkout feat/fr-03/emergency-fix
git push origin feat/fr-03/emergency-fix
```

### Rebase Conflicts

**Error:**
```
Conflicts during git rebase origin/master
```

**Solution:**
```bash
# 1. Identify conflicting files
git status

# 2. Resolve conflicts in editor

# 3. Mark as resolved
git add <conflicted-file>

# 4. Continue rebase
git rebase --continue

# 5. If too complex, abort and use merge
git rebase --abort
git merge origin/master
```

### Pipeline Fails on CI but Passes Locally

**Possible causes:**
1. Different environment variables
2. Git history differences
3. Line ending differences (Windows vs Unix)

**Solution:**
```bash
# Ensure using Unix line endings
git config core.autocrlf input

# Test with exact commit message from git
cd ci-testing
./test-ci-pipeline.sh commit-message
```

---

## Quick Reference

### Branch Naming Cheat Sheet
```bash
feat/fr-03/cone-editor     ✅
fix/fr-02/null-check       ✅
hotfix/fr-01/crash         ✅
docs/docs/api-guide        ✅
test/qa/e2e-workflow       ✅
chore/devops/update-ci     ✅
release/ms1                ✅

feature/cone-editor        ❌ Wrong type
feat/cone-editor           ❌ Missing scope
feat/FR-03/cone-editor     ❌ Uppercase scope
```

### Commit Message Cheat Sheet
```bash
feat(fr-03): add cone editor       ✅
fix(fr-02): handle null values     ✅
docs(docs): update api guide       ✅
test(qa): add e2e tests            ✅
feat(fr-01)!: breaking change      ✅

Added feature                      ❌ No format
feat: add feature                  ❌ No scope
feat(fr-03): Add feature           ❌ Uppercase
feat(fr-03): add feature.          ❌ Period
```

### Merge Strategy Decision
```
Is this a release/ branch?
├─ YES → MERGE COMMIT (UNCHECK squash)
│         Need 2 approvals
│         Tag after merge
│
└─ NO → SQUASH MERGE (CHECK squash)
          Need 1 approval
          Edit squash commit message
```

---

## Documentation Files

```
26ss-ase-pr-qse-07/
├── WORKFLOW_GUIDE.md                    # This file (complete guide)
├── WORKFLOW_QUICK_REFERENCE.md          # Quick cheat sheet
├── .gitlab-ci.yml                       # CI/CD pipeline
├── .gitlab/merge_request_templates/
│   ├── Default.md                       # Standard MR template
│   └── Release.md                       # Release MR template
└── ci-testing/
    ├── README.md                        # Testing quick start
    ├── CI_LOCAL_TESTING.md              # Detailed testing guide
    ├── WORKFLOW_TESTING.md              # Step-by-step scenarios
    ├── test-ci-pipeline.sh              # Automated tests
    └── simulate-workflow.sh             # Interactive simulator
```

---

**Pipeline Failures:**
- Check pipeline logs in GitLab UI
- Consult `.gitlab-ci.yml` comments

---

## References

- **[Git Workflow Conventions (Proposal) v1.0.0](https://reset.inso-world.com/repo/2026ss-ase-pr-group/26ss-ase-pr-qse-07/-/wikis/Git-Workflow-Conventions)** - Authoritative workflow specification by Thomas Pintaric
- [Conventional Commits](https://www.conventionalcommits.org/) - Commit message format specification
- [Git Branching Strategies](https://git-scm.com/book/en/v2/Git-Branching-Branching-Workflows) - Git branching documentation
- [GitLab Flow](https://docs.gitlab.com/ee/topics/gitlab_flow.html) - GitLab workflow guidance

---

**This document consolidates:**
- Previous `GIT_WORKFLOW.md`
- Previous `GITLAB_SETUP.md`
- Updated for current CI/CD configuration (3 stages: validate, build, test)
- Security stage removed per project scope
