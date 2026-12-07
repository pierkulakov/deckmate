---
id: ci
title: "Verify CI: %PARENT_TITLE%"
roleId: qa
dependsOn: [changelog]
effort: 2
priority: null
---

Run required CI checks against the release candidate. Done when all checks pass for the recorded revision.

- [ ] Run required checks on the release revision
- [ ] Resolve failures, rerun checks and record passing results
