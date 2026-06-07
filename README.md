# PRISM - Advanced Software Engineering PR (2026s) - Group QSE-07

**PRISM** — A Configuration and Visualization Interface for the TUW Racing EDGE17 Formula Student Driverless Race Car

## Project Overview

PRISM is a web-based trackside configuration and visualization system that enables engineers to:
- View and edit autonomous driving parameters through a tablet interface
- Correct cone maps and racing paths between test runs
- Define sector-specific parameter overrides
- Save and load complete configuration snapshots
- Complete full reconfiguration cycles in under 20 minutes

**Target stakeholders:**
- TU Wien Racing driverless team (Head of Driverless, engineers, analysts)
- Formula Student competition operations
- Future team cohorts (knowledge transfer)

## Repository Structure

```
26ss-ase-pr-qse-07/
├── .gitlab/
│   ├── merge_request_templates/    # MR templates (Default, Release)
│   └── issue_templates/
├── ci-testing/                     # Local CI/CD validation and workflow documentation
│   ├── WORKFLOW_GUIDE.md           # Complete Git workflow and CI/CD guide
│   ├── WORKFLOW_QUICK_REFERENCE.md # Quick reference cheat sheet
│   └── test-ci-pipeline.sh         # Local validation tests
├── frontend/                       # React web application (3D visualization, telemetry, parameter tuning)
│   ├── src/components/three-d-visualization/  # Three.js live 3D scene with car and track cones
│   ├── src/components/telemetry-view/         # Rerun-based telemetry viewer with recording support
│   ├── src/components/connection/             # Parameter tuning and sim control panels
│   ├── src/components/ros-topics/             # ROS topic monitoring
│   └── src/zenoh/                             # Zenoh browser client and protocol layer
├── simulator/                      # Dockerized FSDS 2.2.0 simulator stack with ROS 2 control services
├── ros2-dv-stack/                  # ROS 2 Kilted path-following stack (FR-01)
├── run-prism-demo.sh               # One-command demo launcher (simulator + DV stack + frontend)
├── .gitlab-ci.yml                  # CI/CD pipeline configuration
└── README.md                       # This file
```

## Quick Start

### For Team Members

1. **Clone the repository:**
   ```bash
   git clone ssh://git@reset.inso-world.com:2222/2026ss-ase-pr-group/26ss-ase-pr-qse-07.git
   cd 26ss-ase-pr-qse-07
   ```

2. **Run the PRISM demo (optional):**
   ```bash
   ./run-prism-demo.sh
   ```
   This starts the full stack: FSDS simulator, ROS 2 DV stack, and the frontend dev server.
   Add `--visual-output` for X11 rendering, `--skip-building-images` to reuse existing Docker images,
   `--frontend container` to run the Vite dev server in a Docker container on the shared bridge network,
   or `--frontend none` to skip the frontend entirely.

3. **Expose FSDS from WSL to the LAN (Windows only, optional):**
   When FSDS runs inside WSL and another machine must connect with
   `./run-prism-demo.sh --remote-fsds <windows-host-ip>`, Windows has to expose
   the FSDS Zenoh and RPC ports (`7447` and `41451`) from WSL to the LAN.

   Run this from an elevated Windows PowerShell session:
   ```powershell
   Set-ExecutionPolicy -Scope Process Bypass
   .\simulator\scripts\enable-fsds-wsl-lan.ps1
   ```

   The script uses WSL mirrored networking when supported and falls back to
   `netsh interface portproxy` otherwise. By default it limits firewall access
   to the `Private` Windows Firewall profile and `LocalSubnet` remote addresses.

   Useful variants:
   ```powershell
   # Force NAT/portproxy mode, useful when mirrored networking is unavailable.
   .\simulator\scripts\enable-fsds-wsl-lan.ps1 -Mode PortProxy -DistroName Ubuntu

   # Apply mirrored networking and restart WSL immediately.
   .\simulator\scripts\enable-fsds-wsl-lan.ps1 -Mode Mirrored -RestartWsl

   # Remove firewall rules, portproxy entries, and networkingMode=mirrored.
   .\simulator\scripts\enable-fsds-wsl-lan.ps1 -Undo -RestartWsl
   ```

   Use `-FirewallProfile Any` only when the Windows network profile cannot be
   changed to `Private`. Use `-RemoteAddress` to narrow or widen the allowed
   source addresses explicitly.

4. **Read the workflow documentation:**
   - 📖 [WORKFLOW_GUIDE.md](ci-testing/WORKFLOW_GUIDE.md) - Complete Git workflow, CI/CD pipeline, and development practices
   - 📖 [WORKFLOW_QUICK_REFERENCE.md](ci-testing/WORKFLOW_QUICK_REFERENCE.md) - Quick reference cheat sheet

5. **Create a feature branch:**
   ```bash
   git checkout -b feat/your-feature-name
   ```

6. **Make changes, commit, and push:**
   ```bash
   git add .
   git commit -m "feat(component): description of change"
   git push origin feat/your-feature-name
   ```

7. **Create a Merge Request:**
   - Go to GitLab repository
   - Click "Create merge request"
   - Use the **Default** MR template
   - Assign reviewer from adjacent role
   - Wait for approval and merge

## Git Workflow Summary

### Branch Naming Convention

All branches must follow: `type/description-in-kebab-case`

**Valid types:**
- `feat/` - New features
- `fix/` - Bug fixes
- `hotfix/` - Critical production fixes
- `docs/` - Documentation updates
- `test/` - Test additions/updates
- `chore/` - Build/tooling changes
- `spike/` - Experimental work
- `revert/` - Revert previous changes
- `release/` - Milestone integration branches

**Examples:**
- `feat/cone-map-editor`
- `fix/parameter-validation`
- `docs/api-documentation`
- `release/ms1`

### Commit Message Format

All commits must follow [Conventional Commits](https://www.conventionalcommits.org/):

```
type(scope): description

[optional body]
[optional footer]
```

**Examples:**
```
feat(cone-editor): add drag-and-drop positioning
fix(validation): handle null parameter values
docs(api): update parameter endpoint documentation
```

### Merge Strategies

- **Squash merge** (default) - For feat/fix/docs/test/chore branches
- **Merge commit** (release only) - For release/ms* branches to preserve history

### 4-Eyes Principle

Every merge request requires **at least one approval** from a team member, preferably from an **adjacent role** for cross-training.

**Role pairings:**
- Team Coordinator ↔ Test Lead
- Test Lead ↔ Technical Architect
- Technical Architect ↔ UI/UX Expert
- DevOps ↔ Web Technologies Expert
- ROS/Robotics Expert ↔ Team Coordinator
- Web Technologies Expert ↔ DevOps

## CI/CD Pipeline

The `.gitlab-ci.yml` pipeline automatically validates:

✅ **Branch naming** - Enforces type/description format
✅ **Commit messages** - Enforces Conventional Commits
✅ **Build checks** - All components must build successfully
✅ **Unit tests** - Requires >80% code coverage
✅ **Integration tests** - Cross-component functionality

**Pipeline must pass before merge is allowed.**

## Project Team

| Name | Main Role | Backup Role | GitLab Username |
|------|-----------|-------------|----------------|
| Valentin Ennser | Team Coordinator | Test Lead | @valentin.ennser |
| Aleksandr Kalinin | Test Lead | Technical Architect | @aleksandr.kalinin |
| Filip Milanov | Technical Architect | UI/UX Expert | @filip.milanov |
| Gordan Pendic | DevOps | Web Technologies Expert | @gordan.pendic |
| Thomas Pintaric | ROS/Robotics Expert | Team Coordinator | @thomas.pintaric |
| Jurgen Shqypi | Web Technologies Expert | DevOps | @jurgen.shqypi |

## Architecture Overview

PRISM uses a three-tier architecture:

1. **Configuration Adapter Node** (on vehicle)
   - Python/rclpy
   - Validates parameter writes
   - Exposes HTTP API
   - Only component that touches ROS2 runtime

2. **Zenoh Router** (on field laptop)
   - TypeScript/Node.js
   - Protocol translation and mediation
   - Subscribes to Foxglove visualization streams
   - Translates UI operations to HTTP requests

3. **React Web Application** (tablet browser)
   - JavaScript/React SPA
   - Parameter panel, cone-map editor, path editor
   - Sector definition and snapshot management
   - 3D visualization and telemetry overlay

**Key principle:** Only the Adapter Node touches ROS2 runtime — web layer never manipulates internal driverless-stack files.

## Known Limitations

### Rerun Visualization

**Blueprint (Layout) Loading Limitation:**
- The Rerun Web Viewer does not support programmatic blueprint loading via JavaScript API
- Blueprints can only be loaded at viewer initialization with an HTTP URL, not dynamically changed
- Blob URLs, data URLs, and `viewer.open()` method do not work for blueprint files (.rbl)
- **Workaround:** Users must manually save and load blueprints using Rerun's built-in UI:
  - Save: Click Rerun logo → "Save blueprint..." → Download .rbl file
  - Load: Click + icon (next to "Sources") → Select .rbl file
- This is a fundamental limitation of the Rerun web viewer architecture (v0.32.1)
- **Tracking Issue:** https://github.com/rerun-io/rerun/issues/12803

## Milestones

| Milestone | Due Date | Key Deliverables |
|-----------|----------|------------------|
| **MS1** | Week 4 | Integration viability verified, Foxglove vs Rerun decision |
| **MS2** | Week 8 | Full edit-and-apply cycle working with recorded data |
| **MS3** | Week 11 | Must-Have features complete, 20-min workflow validated |
| **MS4** | Week 13 | Should-Have features integrated, UAT passed |
| **MS5** | Week 15 | Final delivery, documentation, demo video |

## Documentation

- **Project Wiki:** [26ss-ase-pr-qse-07.wiki](../26ss-ase-pr-qse-07.wiki/)
- **Project Proposal:** `[ASE QSE-07] Project Proposal (1).pdf`
- **Presentation:** `Proposal Presentation (20.03.2026).pdf`
- **Git Workflow & CI/CD:** [WORKFLOW_GUIDE.md](ci-testing/WORKFLOW_GUIDE.md)
- **Quick Reference:** [WORKFLOW_QUICK_REFERENCE.md](ci-testing/WORKFLOW_QUICK_REFERENCE.md)

## Contributing

1. Read [WORKFLOW_GUIDE.md](ci-testing/WORKFLOW_GUIDE.md) for complete workflow guide
2. Create feature branch following naming convention: `type/scope/description`
3. Make changes and commit with Conventional Commits format
4. Push branch and create Merge Request with appropriate MR template (Default or Release)
5. Request review from adjacent role team member
6. Address feedback and obtain approval
7. Merge with appropriate strategy (squash or merge commit)

## License

This is an academic project for TU Wien Advanced Software Engineering course.

**Sponsor:** TU Wien Racing (TUWR) - Driverless Team
**Academic Supervisor:** TU Wien Faculty of Informatics

---

## Quick Links

- 🌐 [Project Wiki](../26ss-ase-pr-qse-07.wiki/)
- 📊 [Project Contract](https://reset.inso-world.com/repo/2026ss-ase-pr-group/26ss-ase-pr-qse-07/-/wikis/Project-Contract)
- 📖 [Complete CI/CD Workflow Guide](ci-testing/WORKFLOW_GUIDE.md) - Git workflow, CI/CD pipeline, and development practices
- 📋 [Quick CI/CD Reference](ci-testing/WORKFLOW_QUICK_REFERENCE.md) - Cheat sheet for branch naming, commits, and testing
---

**Team Size:** 6 students
**Total Effort:** 900 hours
