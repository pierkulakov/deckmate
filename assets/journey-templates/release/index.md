---
deckmate: journey-template
schema: 1
id: release
title: Release
description: Prepare, publish and verify a release.
locales:
  ru:
    title: Выпуск
    description: Подготовить, опубликовать и проверить выпуск.
category: Software
tags: [Software]
author: Deckmate
updated: 2026-11-22
roles:
  - { id: code, title: Coding }
  - { id: qa, title: QA }
zones: []
steps: [steps/freeze.md, steps/changelog.md, steps/ci.md, steps/publish.md, steps/smoke.md]
---
