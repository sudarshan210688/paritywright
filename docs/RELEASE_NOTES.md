# ParityWright QA — Release notes

## v0.1.0 — 2026-12-12 (first release)

One journey. UI and tools, checked together.

### Features

- **Record:** journeys on the main page and in iframes, WebMCP tools and calls, assert mode, samples of read-only tools at Stop.
- **Map:** Gemma 4 in the browser (WebGPU) suggests a tool per step; OpenAI / Anthropic fallback; parity field picker with auto-pick.
- **Tests tab (Playwright):** UI, WebMCP, parity and contract specs; run selected or all; collapsible results; offline HTML report.
- **Agent tab (Chrome DevTools MCP):** Claude Code calls the page's WebMCP tools as an AI agent would; plan, result, MCP kit.
- Last test run and agent run kept with the recording.

### Fixes before release

- An assert on a frame's background no longer produces an empty selector.
- Text asserts compare the page as shown on screen.
- No 401 on the demo page (favicon request).
- The Gemma card no longer stays on "Reading from cache".

### Requirements

- Chrome 149 or newer (verified on 158) with the WebMCP flags on
- Node.js 22.12 or newer
- Playwright 1.66.0 in the workspace (test runs)
- chrome-devtools-mcp 1.16.0 and Claude Code (agent runs)

### Known limits

- Agent runs cover main-page tools only (Chrome DevTools MCP lists the main document's WebMCP tools).
- Cross-origin iframes need `allow="tools"` to register WebMCP tools.
- Only the latest recording is kept.

### Planned

- Agent runs for iframe tools: open each iframe as its own page.

License: MIT
