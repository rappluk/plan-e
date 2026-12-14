# Phase 6: TEACCH Accessibility, Intelligent AI Symbol Search, E2E Suite & Seed CLI

> ← [Implementation Plan Overview](../../implementation_plan.md) | Previous: [Phase 5](phase-5.md)

**Goal:** Complete TEACCH accessibility polish, implement **offline-capable Intelligent / AI-assisted Symbol Search**, add an opt-in `ddev exec npm run seed` script, and run full air-gapped verification.

## Proposed Changes (Phase 6)
- #### [NEW] `server/src/services/intelligentSymbolSearch.ts` (Air-Gapped Compatible)
  - Typo-tolerant fuzzy matching (Damerau-Levenshtein + German umlaut normalization) combined with contextual + frequency scoring.
  - **AI-Powered Synonym & Semantic Search Exploration/Integration:**
    - Support local/air-gapped semantic synonym expansion (e.g., bundled German concept clusters/embeddings or optional local Ollama/ONNX endpoint at setup/import time) so natural queries like *"draußen bewegen"* or *"Durst"* surface *"Spaziergang"* or *"Nachmittagspause"* even without exact tag matches.
    - Configurable at library authoring/import time so zero external internet access is required during daily facility operation.
- #### [MODIFY] `client/src/pages/PlanDisplayPage.tsx` & Media Enhancements
  - Dormant `speakLabel(text, lang)` Web Speech API hook respecting `display.language`, refined contrast/collapsing options, and midnight rollover polish.
  - **Client-Side Interactive Face Cropper + Auto-Resize:** Square pan/zoom cropper with automatic `512×512` downscaling for tablet camera person photo uploads.
- #### [NEW] `server/src/scripts/seedDemo.ts` (`ddev exec npm run seed`)
  - Explicit opt-in CLI script populating realistic staff, clients, duties with history, templates, and multi-language displays for demonstrations.

## Phase 6 Verification
- Run `ddev exec npm run typecheck && ddev exec npm test && ddev exec npm run build` and verify single-port production serving (`ddev exec npm start`) with zero external network calls.
