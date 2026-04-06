## Milestone Release MR

**Release Version:** <!-- e.g., MS1, MS2, MS3, MS4, MS5 -->

**Release Date:** <!-- YYYY-MM-DD -->

**Release Tag:** <!-- e.g., ms1-viability, ms2-edit-apply, ms3-must-have, ms4-should-have, ms5-final-delivery -->

---

## Milestone Summary
<!-- High-level summary of what this milestone delivers -->

**Milestone Objective:**
<!-- From project contract - what is the primary goal of this milestone? -->

**Key Achievements:**
-
-
-

---

## Functional Requirements Completed
<!-- Check all FRs completed in this milestone -->

### Must-Have Features (FR-01 to FR-06)
- [ ] **FR-01:** ROS2 Configuration Bridge (80h)
  - Configuration Adapter Node (Python/rclpy)
  - Bridge Server / Zenoh Router (TypeScript/Node.js)
  - Parameter validation and HTTP API
- [ ] **FR-02:** Parameter Viewing & Editing Panel (28h)
  - Schema-driven parameter forms
  - Pure Pursuit parameter group
- [ ] **FR-03:** Interactive Cone-Map Editor (45h)
  - Select, move, create, delete cones
  - Touch-friendly 2D canvas
  - Undo/redo support
- [ ] **FR-04:** Racing-Path & Velocity Editor (32h)
  - Waypoint manipulation
  - Velocity profile editing
  - Color gradient visualization
- [ ] **FR-05:** Sector Definition & Per-Sector Override (28h)
  - Sector definition by waypoint ranges
  - Localized parameter overrides
- [ ] **FR-06:** Configuration Snapshot Save/Load (20h)
  - RunConfiguration serialization
  - JSON import/export
  - Snapshot management UI

### Should-Have Features (FR-07 to FR-09)
- [ ] **FR-07:** Embedded 3D Visualization (40h)
  - Foxglove/Rerun integration
  - 3D scene rendering
  - Vehicle model overlay
- [ ] **FR-08:** Real-Time Telemetry Overlay (25h)
  - Live position/speed display
  - Steering angle visualization
  - Test Mode streaming
- [ ] **FR-09:** Configuration Diff View (20h)
  - Side-by-side snapshot comparison
  - Parameter change highlighting
  - Cone-map diff visualization

---

## Milestone-Specific Acceptance Criteria

### MS1: Integration Viability Verified
- [ ] Foxglove vs Rerun technology decision made and documented
- [ ] Parameter write confirmed on mock ROS2 server
- [ ] At least 20 cone markers stream into React page from recorded/synthetic data
- [ ] Basic visualization streaming works end-to-end
- [ ] Initial cone-map canvas prototype functional
- [ ] CI/CD pipeline operational
- [ ] ROS2 integration viability verified (or fallback to Rerun planned)

### MS2: Full Edit-and-Apply Cycle Working
- [ ] FR-01 (ROS2 Configuration Bridge) complete
- [ ] FR-02 (Parameter Panel) complete
- [ ] FR-03 (Cone-Map Editor) mostly complete
- [ ] FR-04 (Racing-Path Editor) mostly complete
- [ ] FR-06 (Snapshot Save/Load) begun
- [ ] User can edit cones, path, and Pure Pursuit parameters
- [ ] Parameter write round-trip measured and meets NFR-1 (<3 seconds)
- [ ] Full edit-and-apply cycle works with recorded/synthetic AutoX data

### MS3: Must-Have Features Complete
- [ ] All six Must-Have features (FR-01 to FR-06) functionally complete
- [ ] Sector override implementation working (FR-05)
- [ ] Snapshot export/import operational (FR-06)
- [ ] Touch operability verified on 10-inch tablet
- [ ] **20-minute reconfiguration workflow validated:**
  - Load RunConfiguration
  - Correct 2 cones, add 1 cone
  - Edit 3 path waypoints and target velocities
  - Define 2 sectors with parameter overrides
  - Save and export new snapshot
  - **Total time: < 20 minutes (target), < 15 minutes (stretch)**

### MS4: Should-Have Features Integrated
- [ ] 3D viewer integrated (FR-07)
- [ ] Telemetry overlay functional (FR-08)
- [ ] Configuration diff view complete (FR-09)
- [ ] End-to-end acceptance test passed (20-minute workflow)
- [ ] Novice usability test conducted (non-driverless TUWR member)

### MS5: Final Delivery
- [ ] All committed features stable and tested
- [ ] Bug fixing and final polish complete
- [ ] Documentation complete (architecture, API, deployment)
- [ ] Demo video recorded (3-5 minutes)
- [ ] ADRs finalized
- [ ] Review report prepared
- [ ] Could-Have features delivered (if buffer permits)

---

## Issues Closed
<!-- Link all issues resolved in this milestone -->

Closes #
Closes #
Closes #

---

## Testing Summary

### Test Coverage
**Unit Tests:**
- Python (Configuration Adapter): XX% coverage
- TypeScript (Zenoh Router): XX% coverage
- TypeScript (React App): XX% coverage
- **Overall coverage:** XX% (target: >80%)

**Integration Tests:**
- [ ] Parameter write round-trip (Adapter ↔ Zenoh ↔ React)
- [ ] Snapshot serialization/deserialization
- [ ] Cone-map CRUD operations
- [ ] Path waypoint manipulation
- [ ] Sector override resolution

**End-to-End Tests:**
- [ ] 20-minute reconfiguration workflow
- [ ] Competition Mode (snapshot-based workflow)
- [ ] Test Mode (live streaming workflow)

### Known Issues
<!-- List any known issues or limitations in this release -->

| Issue # | Description | Severity | Workaround | Planned Fix |
|---------|-------------|----------|------------|-------------|
| #XX | Description | Low/Medium/High | Workaround if any | MS# or Future |

### Non-Functional Requirements Status
- [ ] **NFR-1:** Parameter write round-trip < 3 seconds → **Measured: X.XX seconds**
- [ ] **NFR-2:** Cone-map rendering at 30fps with 200 cones → **Measured: XX fps**
- [ ] **NFR-3:** RunConfiguration export < 5 seconds → **Measured: X.XX seconds**
- [ ] **NFR-4:** Touch-operable on 10-inch tablet → **Verified: Yes/No**

---

## Deliverables Checklist

### Software Modules
- [ ] Configuration Adapter Node (Python/rclpy) - working, tested, documented
- [ ] Zenoh Router (TypeScript/Node.js) - working, tested, documented
- [ ] React Web Application - working, tested, documented

### Quality Assurance
- [ ] Unit tests (>80% coverage)
- [ ] Integration tests (all scenarios pass)
- [ ] E2E tests (workflow validation)
- [ ] User Acceptance Test performed (if MS4/MS5)

### Documentation & Artifacts
- [ ] Project Wiki updated (architecture, API docs, deployment guide)
- [ ] C4 Architecture Diagrams current
- [ ] Domain Model documented
- [ ] Test Plan and coverage reports
- [ ] Demo Video recorded (if required for this milestone)
- [ ] Milestone Presentation prepared
- [ ] ADRs created/updated (if applicable)

---

## Deployment Notes
<!-- Any special deployment considerations or migration steps -->

**Prerequisites:**
-

**Deployment Steps:**
1.
2.
3.

**Configuration Changes:**
-

**Database Migrations:** (if applicable)
-

**Rollback Plan:**
-

---

## Merge Strategy
<!-- CRITICAL: Release branches MUST use merge commit, NOT squash -->

- [ ] **Merge commit** (REQUIRED for release/ branches)
- [x] Preserve full integration history for audit and milestone review
- [x] All feature MRs already squashed into this release branch
- [x] This merge commit will be tagged with milestone tag

**Important:**
- Release branches preserve the full history of all feature integrations during the milestone
- DO NOT squash release branches - use merge commit
- The merge commit on master becomes the target for the milestone tag

---

## Pre-Merge Checklist

### Release Branch Integrity
- [ ] All planned feature MRs merged into `release/msX` branch
- [ ] Branch rebased onto latest `master` (if no conflicts)
- [ ] No merge conflicts with `master`
- [ ] All commits in release branch follow naming conventions

### Review and Approval
- [ ] At least **TWO approvals** received (heightened review for releases)
- [ ] Team Coordinator approval received (Valentin Ennser)
- [ ] Technical Architect or Test Lead approval received
- [ ] All review comments addressed

### Quality Gates
- [ ] All CI/CD pipelines pass ✅
  - Branch naming validation
  - Commit message validation
  - All builds successful
  - All unit tests pass (>80% coverage)
  - All integration tests pass
  - Security scans complete
- [ ] Manual testing on target hardware completed (tablet + field laptop)
- [ ] Milestone acceptance criteria verified (see above)

### Documentation
- [ ] Milestone presentation slides prepared
- [ ] Demo prepared (or demo video recorded)
- [ ] Release notes drafted
- [ ] Known issues documented
- [ ] Migration guide prepared (if breaking changes)

### Stakeholder Communication
- [ ] Sponsor notification prepared
- [ ] Tutor notification prepared (if required)
- [ ] Team notified of release timeline

### Branch Retention
- [ ] **"Delete source branch" option is UNCHECKED**
  - Release branches must be retained for academic evaluation
  - Preserves milestone integration history

---

## Post-Merge Actions

### Immediate (Within 1 hour)
- [ ] **Tag the milestone on master:**
  ```bash
  git checkout master
  git pull origin master
  git tag -a <milestone-tag> -m "Milestone X: <description>"
  git push origin <milestone-tag>
  ```
  **Milestone tags:**
  - MS1: `ms1-viability`
  - MS2: `ms2-edit-apply`
  - MS3: `ms3-must-have`
  - MS4: `ms4-should-have`
  - MS5: `ms5-final-delivery`

- [ ] Create GitLab Release from tag (in UI):
  - Settings → Repository → Tags → <milestone-tag> → "Create release"
  - Include release notes, demo video link, known issues

### Within 24 hours
- [ ] Update project wiki with milestone status
- [ ] Update project board / close milestone in GitLab
- [ ] Notify sponsor and tutor of milestone completion
- [ ] Schedule milestone review meeting (if not already scheduled)
- [ ] Archive milestone artifacts (presentation, demo video, test reports)

### Within 1 week
- [ ] Conduct retrospective meeting
- [ ] Document lessons learned
- [ ] Update risk register (if applicable)
- [ ] Plan next milestone work

---

## Breaking Changes
<!-- If this milestone introduces breaking changes, describe them -->

- [ ] This milestone introduces breaking changes

**Breaking Changes Description:**
<!-- If checked above, explain what breaks and migration path -->

---

## Milestone Statistics

**Planned Effort:** XX hours (from project contract)
**Actual Effort:** XX hours
**Variance:** +/- XX hours

**Features Planned:** X
**Features Completed:** X
**Features Deferred:** X (if any)

**Issues Opened:** X
**Issues Closed:** X
**Issues Remaining:** X

---

## Tagging Authority

Per Git Workflow Conventions 9.2:
- **Team Coordinator (Valentin Ennser)** is responsible for creating and pushing milestone tags
- Tag should be created promptly after this MR is merged
- Tag annotation should reference this MR and milestone summary

---

## 📖 References

- **Git Workflow Conventions:** Section 3.3 (Merge Strategy), Section 4 (Tag Naming), Section 9.2 (Tagging Responsibility)
- **Project Contract:** Section 11 (Working Structure), Milestone definitions
- **Milestone Plan:** [Project Proposal Section 2.11](link-to-wiki)

---

**Release Manager:** @{author_username}
**Required Approvers:** @valentin.ennser (Team Coordinator) + 1 additional
**Milestone:** <!-- MS1, MS2, MS3, MS4, or MS5 -->
**Target Tag:** <!-- ms1-viability, ms2-edit-apply, ms3-must-have, ms4-should-have, ms5-final-delivery -->
**Branch:** `release/msX` → `master`
