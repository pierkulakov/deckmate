---
area: performance
title: Performance and budgets
---
## Requirements
- Set a budget per user action before optimizing: p95 and p99 latency, throughput, memory, and error rate at a defined load.
- Define an SLO for each user-facing operation with a measurement window and an error budget; a spent budget gates risky changes.
- Profile production-shaped traffic and data before changing code; name the bottleneck with evidence from the profile.
- Change one thing per experiment and re-measure on the same dataset, hardware, and network.
- Assert the budgets in CI on a stable scenario, so a regression fails the build instead of reaching users.
- Track memory retained per request and per session against the process ceiling; a leak is a defect, not tuning.
## Area questions
- Which actions keep users waiting, and at what latency does each start to feel broken?
- What are p50, p95, and p99 today per action, measured where: client, edge, or service?
- What is the peak load shape: requests per second, concurrency, data volume, and growth rate?
- Which memory is retained per request or session, and what is the ceiling before the process is killed?
- Which regressions page someone immediately, and which only trend on a dashboard?
- What hardware, network, and dataset size was each budget set on, and does production match them?
## References
- Google SRE, Service Level Objectives — define SLIs, SLOs, and error budgets before choosing work ([Google](https://sre.google/sre-book/service-level-objectives/)).
- web.dev, Core Web Vitals — study the user-centric metrics, their thresholds, and 75th-percentile measurement ([web.dev](https://web.dev/articles/vitals)).
- Chrome DevTools, Performance — record a trace, read the flame chart, and attribute time before editing code ([Chrome docs](https://developer.chrome.com/docs/devtools/performance)).
- Lighthouse CI — run performance assertions and budgets against every change in CI ([GitHub](https://github.com/GoogleChrome/lighthouse-ci)).
## Warning signs
- Optimization starts with no profile and no budget; "faster" has no number attached.
- Only averages are reported; a p95 regression hides behind a healthy mean.
- Measurements come from empty datasets, idle hardware, or a network unlike production.
- Users report the slowdown before any dashboard or build does.
- Memory grows with request volume, and restarts are the mitigation.
## How to verify
- Show a profile before and after each change from the same scenario, dataset, and hardware, with the bottleneck named.
- Load-test the real peak and report p50, p95, and p99 per action against the budgets.
- Inject a slowdown and demonstrate that the CI assertion fails on it.
