# Changelog

All notable changes to this project will be documented in this format.

## [0.1.1] - 2026-11-22

### Added
- **Generation task domain-aware search**: Detects Stable Diffusion, ComfyUI, Qwen-Image, Video, Audio, 3D generation tasks and auto-builds GitHub-first search queries
- **Resource presentation & download confirmation**: Presents found models/LoRAs/workflows with metadata (version compatibility, VRAM requirements, license), asks user where to download
- **Cooldown deduplication**: Same-domain search suggestions respect a configurable cooldown (default 5 minutes)
- **Extended systemPrompt norms**: Generation-task specific research norms injected into system prompt (rules 5-9 in RESEARCH_NORM)
- **Configurable `generationTools` list**: Customize which tools trigger domain-aware search
- **New config options**: `enableGenerationSearch`, `generationSearchCooldownMs`, `generationTools`

### Changed
- `detectGenerationDomain()` now covers 6 domains with keyword-based detection + tool-name fallback
- `buildSearchQueries()` extracts prompt keywords and model/LoRA names for targeted searches
- Agent state now tracks `lastGenerationSearch` for cooldown logic
- `RESEARCH_NORM` extended with generation-task specific rules (5-9)

### Testing
- Added 10 new mock unit tests covering domain detection, query building, cooldown, state isolation

## [0.1.0] - 2026-08-14

### Added
- Initial release: lightweight research-first assistant for DSH
- Soft nudge (`intensity: remind`) for editing without investigation
- Blocked-research detection (investigation tool failures)
- Failure streak reminder (community feedback after N failures)
- Research norm injection via `systemPrompt.section`
- Turn-based investigation flag reset via `agent/pre-step`
- Zero dsh package imports (symlink-loadable without pnpm)
- 19 mock unit tests in `test/smoke.mjs`
- MIT license