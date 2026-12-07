---
area: security
title: Application security
---
## Requirements
- Verify the design against the OWASP ASVS chapters for authentication, session management, authorization, and encoding and sanitization.
- Decide access server-side on every request; client UI state is never the authorization decision.
- Check object-level authorization for every identifier the client can influence; a missing check is a defect, not a hardening idea.
- Give sessions expiry, rotation on re-authentication and privilege change, and invalidation on logout.
- Keep secrets out of code, history, logs, client bundles, and error messages; rotate what was exposed and record the rotation.
- Know every dependency: version, license, known vulnerabilities, and the shortest path to a fixed version.
## Area questions
- Which data and actions are sensitive, who may perform each one, and where in code is that enforced?
- How are users authenticated, and how are sessions issued, renewed, and revoked, including recovery flows?
- Which identifiers arrive from the client, and what proves the caller may act on each one?
- Where do secrets live, who and what can read them, and what is the procedure after a leak?
- Which dependencies parse untrusted input, and how fast can a vulnerable version be replaced?
- What is the incident path: what is logged, what alerts, and who responds to which signal?
## References
- OWASP ASVS — verify each requirement of the chapters above against the published edition ([OWASP](https://owasp.org/www-project-application-security-verification-standard/)).
- NIST SP 800-63B — check password length, blocklists, and verifier handling against the digital identity guidance ([NIST](https://pages.nist.gov/800-63-4/sp800-63b.html)).
- OWASP Session Management Cheat Sheet — session id properties, renewal, and logout ([OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)).
- OWASP Secrets Management Cheat Sheet — storage, rotation, and leakage paths for secrets ([OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html)).
- OWASP Dependency-Check — map the dependency list to published vulnerabilities ([OWASP](https://owasp.org/www-project-dependency-check/)).
- OWASP Top 10 — name findings with the risk categories reviewers already know ([OWASP](https://owasp.org/www-project-top-ten/)).
## Warning signs
- Authorization is enforced in the UI or only at login; object ids from the client reach storage unchecked.
- Sessions never expire or survive logout; the same session id persists after re-authentication or a role change.
- Secrets sit in the repository, CI logs, or error messages, and no rotation procedure exists.
- Validation differs per endpoint; the same field is encoded at one boundary and concatenated into a query at another.
- Nobody can list the dependency versions in the build; a published vulnerability does not map to a release.
## How to verify
- Attack authorization with two accounts: call every endpoint holding the other account's object ids and record each response.
- Walk the ASVS chapters above: each requirement is met, marked not applicable with a reason, or a tracked finding.
- Run the recovery and logout flows; confirm expiry, rotation, and revocation in the session store, not in the UI.
