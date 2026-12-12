# ParityWright

**One journey. UI and tools, checked together.**

Chrome Web Store name: **ParityWright QA** — "Record browser journeys. Generate UI, WebMCP, parity and contract tests."

ParityWright is a Chrome extension that records a user journey once and splits it into:

| Output | What it proves |
|--------|----------------|
| UI spec | The journey works through the UI |
| WebMCP spec | The same journey works through the page's WebMCP tools |
| Parity spec | UI and WebMCP tools agree on state |
| Contract JSON + spec | Tool names and schemas have not drifted |
| DevTools MCP kit + agent run | An AI agent can complete the journey through WebMCP tools |

Step-to-tool mapping runs in the browser with Gemma (LiteRT-LM.js). OpenAI or Anthropic can be used as a fallback through the local backend.

## Technology stack

| Layer | Technology | Version |
|-------|------------|---------|
| Browser | Google Chrome (Manifest V3 extension, side panel) | 149+ (tested on 158) |
| WebMCP | Chrome `document.modelContext` (experimental flags) | Chrome 149+ |
| Extension UI | React · TypeScript (strict) | 18.3.1 · 7.0.2 |
| Build and styling | Vite · Tailwind CSS | 8.4.2 · 4.3.5 |
| Validation and export | Zod · fflate (zip) | 4.6.7 · 0.8.4 |
| In-browser model | LiteRT-LM.js (`@litert-lm/core`) running Gemma 4 E4B / E2B on WebGPU (CPU fallback) | 0.20.0 |
| Local backend | Node.js · Express · cors · dotenv | 22.12+ · 5.3.0 · 2.8.6 · 18.0.10 |
| Input checks | Ajv (JSON Schema) | 8.20.0 |
| Fallback models | OpenAI Chat Completions · Anthropic Messages API | Model set in `backend\.env` |
| Generated tests | Playwright (`@playwright/test`, `page.webmcp` / `frame.webmcp`) | 1.66.0 |
| Agent | Claude Code CLI (`claude -p`, JSON output) | Latest |
| Browser automation for the agent | Chrome DevTools MCP (`chrome-devtools-mcp`, WebMCP tools on: `list_webmcp_tools`, `execute_webmcp_tool`) | 1.16.0 |
| Project tests | Vitest · jsdom · tsx | 5.1.2 · 31.2.0 · 4.23.15 |

## Status

**v1.** Recording (main page and iframes), WebMCP capture, Gemma mapping with OpenAI/Anthropic fallback, the five exports, test runs (selected or all) with an HTML report, and agent runs. User guide: `docs/USER_GUIDE.md`. Release notes: `docs/RELEASE_NOTES.md`.

## Features

- Toolbar icon opens the ParityWright side panel.
- Header shows the local backend state: **Backend** (connected), **Offline** (not running) or **Unauthorized** (token missing or wrong).
- **Settings** (gear icon): backend URL, token, fallback model provider. Opens automatically on first run.
- **Record**, **Map**, **Tests** (Playwright) and **Agent** (Chrome DevTools MCP) tabs. Arrow keys move between tabs.

### Record tab

1. Open the page to test (for example WebMCP Playground) and click **Start recording**. ParityWright reloads the page once so it sees every WebMCP tool from the first script.
2. Use the page. Each action becomes a step with a Playwright locator, accessibility first: `getByRole` → `getByLabel` → `getByPlaceholder` → `getByText` → `getByTestId` → CSS.

| You do | Step |
|--------|------|
| Click a button, link or clickable element | `click` |
| Type in a field (grouped per field) | `fill` |
| Pick from a dropdown | `select` |
| Tick or untick a checkbox / radio | `check` / `uncheck` |
| Press Enter in a field | `press` |
| Page URL changes | `navigate` (start, link, history, form…) |
| **Assert mode**, then click an element | `assert` with the element's text; the page does not react to that click |

3. Steps and tools inside iframes are recorded too and marked **iframe**. Each child frame is remembered with the iframe that hosts it (its `title`, `name`, `id` or `src`, else its position), so the exports can find it again.
4. Passwords and other sensitive fields (card, CVV, OTP, PIN, token…) are stored as `{{SECRET}}`.
5. **WebMCP tools** lists every tool the page registers (`read` = read-only). Tools marked `*` were found by listing only (registered before ParityWright loaded, or declarative form tools): their calls are not captured.
6. **Tool calls** logs every call to a captured tool — from the DevTools WebMCP panel, an agent or the page — with its input and the step it followed.
7. **Stop** ends the recording. ParityWright then runs each read-only tool that needs no input once (for example `get_cart`) and lists the results under **Samples at stop**. These are not journey steps; they let the Map tab suggest parity fields and give the contract an example. The session is saved and survives closing the side panel.

### Map tab

1. After **Stop**, open **Map** and click **Map steps**. Gemma runs in the browser (WebGPU, no API key): Gemma 4 E4B (2.97 GB), or E2B (2.01 GB) if E4B can't load. The first run downloads the model once; after that it loads from the browser cache.
2. Each step gets a suggested WebMCP tool (or **No tool**), an input, a confidence score, a reason, and — for steps that only prepare data, such as picking a size — a "folded into step N" link.
3. Fix anything: change the tool, edit the input JSON (invalid JSON is flagged), then **Confirm** each row, or **Confirm all with a tool**.
4. If Gemma can't run (no WebGPU, download blocked) or its answer fails the checks twice, ParityWright asks OpenAI or Anthropic through the local backend instead (Settings → Fallback model provider). **Use OpenAI / Use Anthropic** skips Gemma.
5. **Timing** shows time to first token (Gemma) and total time per call.
   Gemma's context window, max output tokens and temperature are in **Settings → Gemma (in browser)**; the OpenAI and Anthropic limits are in `backend\.env` (see `docs/INSTALLATION.md` step 7).

6. Inputs are checked against each tool's input schema through the backend; errors show on the row and **Confirm** stays off until the input is fixed.
7. **Assert steps** always use **No tool**: an assert checks the page, it never calls a tool.
8. **Parity check** (assert steps): pick a read-only tool (for example `get_cart`). **Result field** lists the tool's result as `field = value` and picks the field whose value is in the asserted text by itself ("✓ Picked automatically: "1" is in the UI text "Items in cart: 1""). **Other…** lets you type a path. A field that doesn't exist, or a value that isn't in the asserted text, is flagged before you confirm. The parity spec then checks that the asserted element shows that value.

Page text (tool names, descriptions, results) is passed to the model as data only, inside escaped JSON blocks; nothing runs from the model's answer without your confirmation.

### Tests tab (Playwright)

**Download tests (.zip)** gives a zip with one folder named after the journey:

| File | What it proves |
|------|----------------|
| `<journey>.ui.spec.ts` | The journey works through the UI (masked fields read `PARITYWRIGHT_SECRET_<n>` env vars) |
| `<journey>.webmcp.spec.ts` | The page registers the tools, and the confirmed tool calls succeed in order, then state is read back |
| `<journey>.parity.spec.ts` | At each parity check, the UI shows what the read-only tool reports |
| `contract.json` + `contract.spec.ts` | No tool disappeared and no schema or annotation changed; recorded inputs still validate |
| `playwright.config.ts`, `tsconfig.json`, `README.md` | WebMCP-enabled config and run instructions |

Only **confirmed** mappings go into the WebMCP spec and agent plan. Expand any file to preview it. Export notes list anything left out; each tab shows the notes that concern it.

Steps inside an iframe use `page.locator('iframe[title="…"]').contentFrame()`; tools inside an iframe are called with `frame.webmcp` on that iframe (the spec finds it with a small `childFrame()` helper and waits until the tool is registered). The contract covers main-page and iframe tools.

**Choose what to run** has a checkbox per spec. **Run selected (n)** runs the ticked specs; **Run all tests** runs every spec. The backend writes the files to `WORKSPACE_DIR/<journey>/` and runs Playwright there. Results show a summary, then one row per output (UI, WebMCP, parity, contract) with pass/fail and time. Failed rows open to show each test and the error (with **Copy**); passed rows start folded. **Expand all / Collapse all** fold every row.

**Download report (.html)** saves one file that opens offline: journey, page, versions, the test summary, each output with its tests and full error, the parity checks, the last agent run and the export notes. The last test run and agent run are kept with the recording, so results and the report survive closing the panel.

### Agent tab (Chrome DevTools MCP)

A separate check from the tests. The Tests tab proves the journey works and stays stable (repeatable, free, main page and iframes). The Agent tab proves an AI agent can find and call the page's WebMCP tools on its own: Claude Code drives Chrome through Chrome DevTools MCP (results can vary between runs, uses Claude credits, main page only).

- **Agent plan** lists the confirmed main-page tool calls, in the order the agent will make them.
- **Start agent run** has Claude Code open the page through Chrome DevTools MCP (WebMCP tools only, no clicks or typing) and replay the plan. The result shows each step with OK or Failed, the final state, time and cost.
- **Download MCP kit (.zip)** gives `.mcp.json` (Chrome DevTools MCP with WebMCP tools on) and `replay-prompt.md`, to replay the journey yourself with Claude Code.
- **Download report (.html)** is the same report as on the Tests tab.

Or run the exported folder yourself:

```
npm init -y
npm i -D @playwright/test@1.66.0 ajv@8.20.0 @types/node
npx playwright install chromium
npx playwright test
```

## Known limits

- WebMCP is experimental in Chrome: it needs the flags in `docs/INSTALLATION.md` and a secure page (`https://`, `localhost`, `127.0.0.1`).
- A cross-origin iframe can only register WebMCP tools when its `<iframe>` has `allow="tools"`.
- Frames without a URL of their own (`about:blank`, `srcdoc`) are not recorded.
- Agent run covers main-page tools only: Chrome DevTools MCP lists the main frame's WebMCP tools. iframe calls stay in the Playwright specs. Planned: open each iframe's address as its own page so the agent can call its tools there.
- Gemma needs WebGPU for usable speed; without it, use the OpenAI or Anthropic fallback.
- Calls to tools registered before ParityWright loaded, and to declarative form tools, are not captured (the tools are still listed).
- Only read-only tools that need no input are sampled at Stop; for other tools, run them from the DevTools WebMCP panel while recording to get field suggestions.
- Parity checks compare text: a value that changes between runs (prices, dates, IDs) makes the parity spec flaky.

## Test pages

| Page | How to open | What it has |
|------|-------------|-------------|
| Fixture shop | Serve `extension/tests/fixtures/shop/index.html` from `http://localhost` | 6 WebMCP tools, 1 declarative form tool, product → bag journey |
| Embedded Widget Demo | `SERVE_FIXTURES=1` in `backend\.env`, then `http://127.0.0.1:4317/fixtures/embedded-widget-demo/` | 1 main-page tool, a same-origin cart iframe (2 tools) and a cross-origin reviews iframe (1 tool) |

## Project layout

```
extension/   Chrome extension (MV3, React side panel)
backend/     Local Node backend (127.0.0.1 only); backend/fixtures = dev test pages
docs/        README, INSTALLATION, USER_GUIDE (+ images/), RELEASE_NOTES
```

## Commands (from the repo root)

| Command | Does |
|---------|------|
| `npm install` | Installs both packages |
| `npm run build` | Builds the extension to `extension/dist` and the backend |
| `npm run typecheck` | TypeScript check, both packages |
| `npm test` | Unit tests, both packages |
| `npm run dev:backend` | Starts the backend with reload on change |

See `docs/INSTALLATION.md` to set it up.

## License

ParityWright is released under the MIT License: see `LICENSE` in the repo root. Dependencies keep their own licenses (MIT or Apache-2.0). The Gemma model is not part of this repo: the extension downloads it on first use, and it is covered by Google's Gemma Terms of Use.

© 2026 Sudarshan Ramanujam. MIT License.
