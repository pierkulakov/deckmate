---
area: api
title: HTTP and RPC API design
---
## Requirements
- Document every endpoint as a contract in a machine-readable spec: method, path, parameters, status codes, error types, and side effects.
- Treat published names and fields as frozen: adding optional elements is compatible; removing, renaming, or tightening validation is a version change.
- Make the version explicit before a breaking change ships, and keep the old version until telemetry shows no caller traffic.
- Follow RFC 9110 method semantics: reads through safe methods, declared idempotency for retries of state-changing calls.
- Return errors as problem details with a stable type, a human-readable detail, and the offending parameter named.
- Use cursor pagination for large ordered collections and expose the next link instead of page arithmetic.
## Area questions
- Who consumes the API, which client versions are live today, and how long must each old version keep working?
- Which changes count as breaking for these consumers, and where is the compatibility policy written?
- What are the request rate and payload per endpoint at peak, and which calls need idempotency keys or de-duplication?
- How are errors classified: status, error type, retryability, correlation id, and where do they surface in logs?
- How is a deprecation announced, and what traffic measurement proves an old version is unused?
- What is the p95 latency budget per endpoint at the largest real dataset, and which pagination holds it?
## References
- RFC 9110 — verify safe and idempotent methods and status code semantics before inventing local rules ([IETF](https://www.rfc-editor.org/rfc/rfc9110)).
- RFC 9457 — adopt problem details for errors: type, title, status, detail, and instance ([IETF](https://www.rfc-editor.org/rfc/rfc9457)).
- RFC 8288 — use Web Linking with the Link header and the next relation to make pagination discoverable ([IETF](https://www.rfc-editor.org/rfc/rfc8288)).
- OpenAPI Specification — describe paths, parameters, and responses so the contract is diffable and testable ([OpenAPI](https://spec.openapis.org/oas/latest.html)).
- Microsoft REST API guidelines — study versioning, error payloads, paging, and consistency across a large API surface ([Microsoft](https://github.com/microsoft/api-guidelines)).
## Warning signs
- A field rename ships without a version bump because "all callers are internal".
- Sending the same state-changing request twice creates two records; retry behavior after a timeout is undocumented.
- Errors arrive as a success status with a message body, or as 500 with no stable type, parameter, or correlation id.
- Offset paging skips or repeats rows on production-sized data; responses embed an entire growing collection.
- Deprecation lives in chat only: no announcement, no removal date, no traffic check.
## How to verify
- Replay the previous client version against the current API unchanged: every documented call must still succeed.
- Send each state-changing call twice and compare the records; walk every error path and validate the payload against the spec.
- Load the largest real dataset and measure p95 per paginated endpoint against the budget.
