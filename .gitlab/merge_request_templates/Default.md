## Description
<!-- Brief description of what this MR does -->

## Type and Scope
<!-- Select the type and scope that applies to this MR -->

**Type:** <!-- Check one -->
- [ ] `feat` - New feature implementation
- [ ] `fix` - Bug fix (normal milestone cadence)
- [ ] `hotfix` - Urgent production fix (expedited)
- [ ] `spike` - Time-boxed investigation/feasibility work
- [ ] `docs` - Documentation-only work
- [ ] `test` - Automated tests, test harness, verification
- [ ] `chore` - Maintenance work (CI, dependencies)
- [ ] `revert` - Undo previous merged commit (use sparingly)

**Scope:** <!-- Check one or specify -->
- [ ] `fr-01` - ROS2 Configuration Bridge (Adapter Node + Bridge Server)
- [ ] `fr-02` - Parameter Viewing & Editing Panel (28h)
- [ ] `fr-03` - Interactive Cone-Map Editor (45h)
- [ ] `fr-04` - Racing-Path & Velocity Editor (32h)
- [ ] `fr-05` - Sector Definition & Per-Sector Override (28h)
- [ ] `fr-06` - Configuration Snapshot Save/Load (20h)
- [ ] `fr-07` - Embedded 3D Visualization (40h - Should-Have)
- [ ] `fr-08` - Real-Time Telemetry Overlay (25h - Should-Have)
- [ ] `fr-09` - Configuration Diff View (20h - Should-Have)
- [ ] `qa` - Cross-cutting QA, acceptance testing, NFR verification
- [ ] `devops` - CI/CD, deployment, infrastructure
- [ ] `docs` - Project documentation (not feature-specific)
- [ ] `adr` - Architecture Decision Records

## Related Issues and Work Items
<!-- Link to related GitLab issues, WBS items, or milestone work -->

Closes #<!-- issue number -->
Relates to #<!-- issue number -->

**WBS Reference:** <!-- e.g., WBS-2.4.3 (optional) -->
**Milestone:** <!-- MS1, MS2, MS3, MS4, or MS5 -->

## Changes Made
<!-- Bullet list of key changes in this MR -->

**Summary:**
-
-
-

**Architecture/Design Decisions:**
<!-- Any ADRs created or architectural choices made? -->

**Breaking Changes:**
<!-- If this introduces breaking changes, describe them here -->
- [ ] This MR introduces breaking changes (explain below)

<!-- If checked, describe the breaking change and migration path -->

## Testing Performed
<!-- How was this tested? Include test scenarios, data used, environments -->

**Test Coverage:**
- [ ] Unit tests added/updated
- [ ] Integration tests added/updated
- [ ] E2E tests added/updated (if applicable)
- [ ] Manual testing performed

**Test Summary:**
<!-- Describe testing approach and results -->

**Test Data Used:**
<!-- e.g., Recorded ROS2 bag files, synthetic data, mock data -->

**Environments Tested:**
- [ ] Local development
- [ ] CI/CD pipeline
- [ ] Test environment
- [ ] Field laptop + tablet (if applicable)

## Non-Functional Requirements (NFRs)
<!-- If this MR affects NFRs, verify compliance -->

- [ ] **NFR-1:** Parameter write round-trip < 3 seconds (if applicable)
- [ ] **NFR-2:** Cone-map rendering at 30fps with 200 cones (if applicable)
- [ ] **NFR-3:** RunConfiguration export < 5 seconds (if applicable)
- [ ] **NFR-4:** Touch-operable on 10-inch tablet (if applicable)

## Screenshots/Demo
<!-- If applicable, add screenshots, diagrams, or demo video links -->

**Before:**
<!-- Screenshot or description of current behavior -->

**After:**
<!-- Screenshot or description of new behavior -->

## Merge Strategy
<!-- CRITICAL: Select correct strategy based on branch type -->

**Branch Type → Merge Method:**
- [x] **Squash merge** (DEFAULT for feat/fix/hotfix/docs/test/chore/spike/revert)
  - Collapses all commits into one semantic commit on master
  - Final squash commit message MUST follow Conventional Commits format
  - Edit squash message before merging to include proper type(scope): summary
- [ ] **Merge commit** (REQUIRED for release/ branches ONLY)
  - Preserves full integration history for milestone review and audit
  - Used for release/ms* branches to retain all feature integration commits

**Important:** If this is a `release/` branch, UNCHECK squash and use merge commit!

## Pre-Merge Checklist
<!-- ALL items must be checked before requesting final approval -->

### Branch and Commit Hygiene
- [ ] Branch name follows convention: `<type>/<scope>/<description>`
  - Valid types: feat, fix, hotfix, spike, docs, test, chore, revert, release
  - Valid scopes: fr-01 to fr-09, qa, devops, docs, adr
  - Example: `feat/fr-03/cone-crud-workflow`
- [ ] All commit messages follow Conventional Commits format
  - Format: `type(scope): lowercase summary`
  - Example: `feat(fr-03): add cone delete with undo support`
- [ ] Final squash commit message prepared (edit before merge)
  - Must follow: `type(scope): summary` with body if needed
  - Include `Closes #XX` and `Reviewed-by:` lines

### Review and Approval
- [ ] Branch rebased onto latest `master` (use "Rebase" button or local rebase)
- [ ] At least **ONE approval** received (4-eyes principle)
- [ ] Reviewer is from **adjacent role** (preferred for cross-training)
  - Team Coordinator ↔ Test Lead
  - Test Lead ↔ Technical Architect
  - Technical Architect ↔ UI/UX Expert
  - DevOps ↔ Web Technologies Expert
  - ROS/Robotics Expert ↔ Team Coordinator
  - Web Technologies Expert ↔ DevOps
- [ ] All review comments addressed

### Pipeline and Quality
- [ ] All CI/CD pipelines pass ✅
  - Branch naming validation
  - Commit message validation
  - Build checks
  - Unit tests (>80% coverage)
  - Integration tests
  - Security scans
- [ ] No merge conflicts with `master`
- [ ] Code follows project conventions and style guides

### Documentation
- [ ] Code comments added where logic isn't self-evident
- [ ] API documentation updated (if applicable)
- [ ] Project wiki updated (if applicable)
- [ ] ADR created/updated (if architectural decision made)

### Branch Retention
- [ ] **"Delete source branch" option is UNCHECKED**
  - Branches must be retained for academic evaluation traceability
  - Do NOT delete merged branches per Git Workflow Conventions 9.1

## Review Focus Areas
<!-- Guide reviewers to specific areas that need attention -->

**Please focus review on:**
-
-

**Known limitations/trade-offs:**
-

**Areas where I'm uncertain:**
-

## DevOps Approval (if applicable)
<!-- If this MR touches devops scope, DevOps role approval is REQUIRED -->

- [ ] This MR affects infrastructure, CI/CD, deployment, or environments
- [ ] DevOps role (Gordan Pendic) has reviewed and approved

**Note:** Per Git Workflow Conventions 2.2, `chore/devops/*` branches require review and approval from the designated DevOps role.

---

## 🔒 4-Eyes Principle (Required)

This MR requires at least **ONE approval** from a team member (not the author) before merging.

**Preferred:** Request review from a team member in an **adjacent role** to support cross-training and reduce bus factor.

## 📋 Post-Merge Actions
<!-- Actions to take after this MR is merged -->

- [ ] Update project board/milestone status
- [ ] Notify stakeholders (if applicable)
- [ ] Deploy to test environment (if applicable)
- [ ] Update sprint/milestone tracking
- [ ] Create follow-up issues (if needed)

---

## 📖 References

- **Git Workflow Conventions:** [Git Workflow Conventions (Proposal) v1.0.0](link-to-wiki)
- **Project Contract:** [Project Contract Section 11](link-to-wiki)
- **Functional Requirements:** [Project Contract Section 8](link-to-wiki)
- **Conventional Commits:** https://www.conventionalcommits.org/

---

**MR Author:** @{author_username}
**Assigned Reviewers:** @{reviewer_usernames}
**Target Milestone:** <!-- MS1, MS2, MS3, MS4, or MS5 -->
**Branch:** `{source_branch}` → `master`
