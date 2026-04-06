# PRISM Git Workflow - Quick Reference

## 📋 Three Main Workflows

### 1️⃣ Feature Development (feat/)

```
┌─────────────────────────────────────────────────────┐
│  master ──┐                                          │
│           │                                          │
│           └─► feat/fr-03/cone-editor                │
│                   │                                  │
│                   ├─ commit 1 (WIP)                 │
│                   ├─ commit 2 (fix)                 │
│                   └─ commit 3 (docs)                │
│                        │                             │
│                        │ SQUASH MERGE                │
│                        ▼                             │
│  master ◄──────── 1 commit only                     │
│                                                      │
│  Template: Default.md                               │
│  Approvals: 1                                       │
│  Delete branch: NO                                  │
└─────────────────────────────────────────────────────┘
```

**Test locally:**
```bash
# 1. Test branch name
export TEST_BRANCH="feat/fr-03/cone-editor"
./ci-testing/test-ci-pipeline.sh branch-name

# 2. Test commit message
export TEST_MSG="feat(fr-03): add cone editor"
./ci-testing/test-ci-pipeline.sh commit-message

# 3. Run all tests
./ci-testing/test-ci-pipeline.sh
```

### 2️⃣ Bug Fix (fix/)

```
┌─────────────────────────────────────────────────────┐
│  master ──┐                                          │
│           │                                          │
│           └─► fix/fr-02/null-validation             │
│                   │                                  │
│                   └─ commit (fix + test)            │
│                        │                             │
│                        │ SQUASH MERGE                │
│                        ▼                             │
│  master ◄──────── 1 commit                          │
│                                                      │
│  Template: Default.md                               │
│  Approvals: 1                                       │
│  Delete branch: NO                                  │
└─────────────────────────────────────────────────────┘
```

**Same as feature, but:**
- Use `fix/` prefix
- Usually faster review
- Still squash merge

### 3️⃣ Milestone Release (release/)

```
┌───────────────────────────────────────────────────────────┐
│  master ──┐                                                │
│           │                                                │
│           └─► release/ms1                                  │
│                   │                                        │
│                   ├─► feat/fr-01/adapter (squash merge)   │
│                   ├─► feat/fr-02/params (squash merge)    │
│                   └─► fix/fr-01/timeout (squash merge)    │
│                        │                                   │
│                        │ MERGE COMMIT (preserve history!)  │
│                        ▼                                   │
│  master ◄──────── merge commit ──► TAG: ms1-viability    │
│                                                            │
│  Template: Release.md                                     │
│  Approvals: 2 (Team Coordinator + 1)                     │
│  Delete branch: NO                                        │
│  Post-merge: Tag + GitLab Release                        │
└───────────────────────────────────────────────────────────┘
```

**Critical differences:**
- ⚠️ Use `Release.md` template
- ⚠️ UNCHECK "Squash commits" (use merge commit)
- ⚠️ Need 2 approvals
- ⚠️ Tag milestone after merge

---

## 🚀 GitLab CI/CD Pipeline Stages

When you push to GitLab or create a Merge Request, the pipeline runs through 3 stages:

```
┌─────────────────────────────────────────────────────────────────┐
│                    GitLab CI/CD Pipeline                        │
└─────────────────────────────────────────────────────────────────┘

Stage 1: VALIDATE (blocking)
├─ validate:branch-name .................... ✅ type/scope/description
├─ validate:commit-message ................. ✅ Conventional Commits
├─ validate:mr-title ....................... ✅ MR title format
└─ validate:no-direct-push-to-master ....... ✅ No direct push to master
                    │
                    │ All must pass ✅
                    ▼
Stage 2: BUILD (blocking)
├─ build:configuration-adapter ............. 🔨 Python/ROS2 component
├─ build:zenoh-router ...................... 🔨 TypeScript/Node.js component
└─ build:react-app ......................... 🔨 React web application
                    │
                    │ All must pass ✅
                    ▼
Stage 3: TEST (mixed)
├─ test:unit-python ........................ ✅ Python tests (>80% coverage) [blocking]
├─ test:unit-typescript .................... ✅ TypeScript tests (>80%) [blocking]
├─ test:integration ........................ ✅ Cross-component tests [blocking]
└─ test:e2e ................................ ⚠️  End-to-end tests [advisory]
                    │
                    │ Unit + integration must pass ✅
                    ▼
            ✅ Pipeline Success
            Ready to merge (with approval)
```

**Legend:**
- ✅ **Blocking** - Must pass for MR to merge
- ⚠️ **Advisory** - Doesn't block merge (allow_failure: true)

---

## 🧪 Local CI Testing Cheat Sheet

### Before Creating Branch

```bash
# Test your proposed branch name
export TEST_BRANCH="feat/fr-03/my-feature"
docker run --rm -e CI_COMMIT_REF_NAME="$TEST_BRANCH" alpine:latest sh -c '
  apk add -q bash grep
  BRANCH_PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|release)/(fr-0[1-9]|qa|devops|docs|adr)/[a-z0-9-]+$"
  if echo "$CI_COMMIT_REF_NAME" | grep -qE "$BRANCH_PATTERN"; then
    echo "✅ Valid branch name"
  else
    echo "❌ Invalid branch name"
    exit 1
  fi
'
```

### Before Committing

```bash
# Test your proposed commit message
export TEST_MSG="feat(fr-03): add cone editor"
docker run --rm -e TEST_MSG="$TEST_MSG" alpine:latest sh -c '
  apk add -q bash grep
  COMMIT_PATTERN="^(feat|fix|hotfix|spike|docs|test|chore|revert|build|ci|perf|refactor|style)\\((fr-0[1-9]|qa|devops|docs|adr)\\)!?: [a-z].{0,70}[^.]$"
  if echo "$TEST_MSG" | grep -qE "$COMMIT_PATTERN"; then
    echo "✅ Valid commit message"
  else
    echo "❌ Invalid commit message"
    exit 1
  fi
'
```

### Local CI Pipeline Simulation of Workflow correctness

```bash
# Run all comprehensive validations (runs predefined test suite)
cd ci-testing
./test-ci-pipeline.sh

# Expected output:
# Total Tests: 22
# ✅ Passed: 22
# ❌ Failed: 0
```

---

## 📝 Branch Naming Reference

| Type | Scope | Description | Example |
|------|-------|-------------|---------|
| `feat` | `fr-01` to `fr-09` | New feature | `feat/fr-03/cone-editor` |
| `fix` | `fr-01` to `fr-09` | Bug fix | `fix/fr-02/null-check` |
| `hotfix` | `fr-01` to `fr-09` | Urgent fix | `hotfix/fr-01/crash` |
| `docs` | `docs` | Documentation | `docs/docs/api-guide` |
| `test` | `qa` | Tests | `test/qa/e2e-workflow` |
| `chore` | `devops` | CI/tooling | `chore/devops/update-ci` |
| `spike` | any scope | Investigation | `spike/fr-07/foxglove-eval` |
| `revert` | any scope | Revert change | `revert/fr-03/undo-feature` |
| `release` | N/A | Milestone | `release/ms1` |

**Valid scopes:** `fr-01`, `fr-02`, `fr-03`, `fr-04`, `fr-05`, `fr-06`, `fr-07`, `fr-08`, `fr-09`, `qa`, `devops`, `docs`, `adr`

---

## 💬 Commit Message Reference

**Format:** `type(scope): description`

**Rules:**
- ✅ Description starts with **lowercase**
- ✅ Use **imperative mood** ("add" not "added")
- ✅ **No period** at end
- ✅ Max **72 characters** total
- ⚠️ Breaking change: add `!` after scope

**Examples:**
```bash
✅ feat(fr-03): add cone drag and drop
✅ fix(fr-02): handle null parameter values
✅ docs(docs): update workflow documentation
✅ test(qa): add e2e workflow test
✅ chore(devops): update ci pipeline
✅ feat(fr-01)!: change adapter api signature  # Breaking change

❌ Added cone editor              # No type/scope, wrong tense
❌ feat: add cone editor          # Missing scope
❌ feat(fr-03): Add cone editor   # Uppercase
❌ feat(fr-03): add cone editor.  # Period at end
```

---

## 🚦 Merge Strategy Decision Tree

```
Is this a release/ branch?
│
├─ YES → Use MERGE COMMIT
│         ├─ Use Release.md template
│         ├─ UNCHECK "Squash commits"
│         ├─ Need 2 approvals
│         └─ Tag after merge
│
└─ NO → Use SQUASH MERGE
          ├─ Use Default.md template
          ├─ CHECK "Squash commits"
          ├─ Need 1 approval
          └─ Edit squash commit message
```

---

## ⚠️ Common Mistakes

| ❌ Mistake | ✅ Correct |
|-----------|----------|
| `feature/cone-editor` | `feat/fr-03/cone-editor` |
| `feat/cone-editor` | `feat/fr-03/cone-editor` |
| `feat/FR-03/cone-editor` | `feat/fr-03/cone-editor` |
| `feat(fr-03): Add feature` | `feat(fr-03): add feature` |
| `feat: add feature` | `feat(fr-03): add feature` |
| Release branch squashed | Release branch merge commit |
| Branch deleted after merge | Branch kept after merge |
| Default.md for release | Release.md for release |

---

## 📂 Files & Documentation

```
26ss-ase-pr-qse-07/
├── .gitlab-ci.yml                      # CI/CD pipeline
├── .gitlab/
│   └── merge_request_templates/
│       ├── Default.md                  # For feat/fix/docs/test/etc.
│       └── Release.md                  # For release/msX only
├── ci-testing/
│   ├── README.md                       # Quick start
│   ├── WORKFLOW_TESTING.md             # Complete workflow guide
│   ├── CI_LOCAL_TESTING.md             # Local testing guide
│   ├── test-ci-pipeline.sh             # Validation tests
│   └── simulate-workflow.sh            # Interactive simulator
├── WORKFLOW_GUIDE.md                   # Complete workflow guide
└── WORKFLOW_QUICK_REFERENCE.md         # This file - quick cheat sheet
```

---

## 🎯 Pre-Push Checklist

Before every `git push`:

```bash
□ Branch name follows type/scope/description format
□ All commits follow Conventional Commits format
□ Ran ./ci-testing/test-ci-pipeline.sh (all pass)
□ Not pushing directly to master
□ Ready to create MR with correct template
```

---

## 🔗 Quick Links

- **Test all validations:** `./ci-testing/test-ci-pipeline.sh`
- **Simulate workflow:** `./ci-testing/simulate-workflow.sh`
- **Workflow guide:** `ci-testing/WORKFLOW_TESTING.md`
- **CI testing guide:** `ci-testing/CI_LOCAL_TESTING.md`
- **Conventional Commits:** https://www.conventionalcommits.org/

---

**Version:** 1.0
**Last Updated:** 2026-04-06
**Maintained By:** DevOps (Gordan Pendic)
