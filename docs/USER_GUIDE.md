# ParityWright user guide

Dec 12, 2026 · Sudarshan Ramanujam

| Item | Detail |
| --- | --- |
| Product | ParityWright Chrome extension and local backend |
| Store name | ParityWright QA |
| Tagline | One journey. UI and tools, checked together. |
| Version | 0.1.0 |
| Platform | Windows 10/11, Google Chrome 149 or newer (verified on 158), Node.js 22.12 or newer |
| Owner | Sudarshan Ramanujam |
| Tech stack | See 1.3 Technology stack |

- [1. Overview](#1-overview)
  - [1.1 Components](#11-components)
  - [1.2 Typical flow](#12-typical-flow)
  - [1.3 Technology stack](#13-technology-stack)
- [2. Installation](#2-installation)
  - [Requirements](#requirements)
  - [2.1 Turn on WebMCP in Chrome](#21-turn-on-webmcp-in-chrome)
  - [2.2 Install the project packages](#22-install-the-project-packages)
  - [2.3 Configure the backend](#23-configure-the-backend)
  - [2.4 Start the backend](#24-start-the-backend)
  - [2.5 Build and load the extension](#25-build-and-load-the-extension)
  - [2.6 Connect the extension to the backend](#26-connect-the-extension-to-the-backend)
  - [2.7 Install Playwright in the workspace (for running tests)](#27-install-playwright-in-the-workspace-for-running-tests)
  - [2.8 Install Claude Code (for agent runs)](#28-install-claude-code-for-agent-runs)
  - [2.9 Fallback model keys (optional)](#29-fallback-model-keys-optional)
  - [2.10 Model limits](#210-model-limits)
  - [Gemma: no setup needed](#gemma-no-setup-needed)
- [3. Side panel and Settings](#3-side-panel-and-settings)
  - [3.1 Header and status chip](#31-header-and-status-chip)
  - [3.2 Settings: connection](#32-settings-connection)
  - [3.3 Settings: Gemma (in browser)](#33-settings-gemma-in-browser)
  - [3.4 Tabs and footer](#34-tabs-and-footer)
- [4. Record tab](#4-record-tab)
  - [4.1 Before you start](#41-before-you-start)
  - [4.2 Buttons](#42-buttons)
  - [4.3 Journey card and steps](#43-journey-card-and-steps)
  - [4.4 WebMCP tools and tool calls](#44-webmcp-tools-and-tool-calls)
- [5. Map tab](#5-map-tab)
  - [5.1 Gemma card](#51-gemma-card)
  - [5.2 Step rows](#52-step-rows)
  - [5.3 Parity check (assert steps)](#53-parity-check-assert-steps)
- [6. Tests tab (Playwright)](#6-tests-tab-playwright)
  - [6.1 Choose and run](#61-choose-and-run)
  - [6.2 Test results](#62-test-results)
  - [6.3 HTML report](#63-html-report)
  - [6.4 Files and export notes](#64-files-and-export-notes)
- [7. Agent tab (Chrome DevTools MCP)](#7-agent-tab-chrome-devtools-mcp)
  - [7.1 Tests tab or Agent tab](#71-tests-tab-or-agent-tab)
  - [7.2 Plan and run](#72-plan-and-run)
- [8. Walkthrough on the Embedded Widget Demo](#8-walkthrough-on-the-embedded-widget-demo)
  - [8.1 Prepare](#81-prepare)
  - [8.2 Record](#82-record)
  - [8.3 Map](#83-map)
  - [8.4 Run the tests](#84-run-the-tests)
  - [8.5 Run the agent](#85-run-the-agent)
- [9. Running the exported tests manually](#9-running-the-exported-tests-manually)
- [10. Troubleshooting](#10-troubleshooting)
- [11. Known limits, security and open items](#11-known-limits-security-and-open-items)
  - [11.1 Known limits](#111-known-limits)
  - [11.2 Security](#112-security)
  - [11.3 Open items](#113-open-items)

## 1. Overview

ParityWright records one user journey on a web page and turns it into five kinds of automated tests. It also captures every WebMCP tool the page registers and every call made to those tools during the recording.

| **Output** | **What it proves** |
| --- | --- |
| UI spec | The journey works by clicking and typing through the page |
| WebMCP spec | The same journey works by calling the page's WebMCP tools |
| Parity spec | The page shows the same value that a read-only tool reports |
| Contract (JSON + spec) | No tool disappeared and no input schema or annotation changed |
| DevTools MCP kit + Agent run | An AI agent (Claude Code) can complete the journey through the WebMCP tools |

### 1.1 Components

| **Component** | **Role** |
| --- | --- |
| Side panel (extension) | Record, Map, Tests and Agent tabs, plus Settings |
| Gemma (in the browser) | Suggests the WebMCP tool for each recorded step. Runs on your GPU; no API key |
| Local backend (`127.0.0.1:4317`) | Checks tool inputs, calls the OpenAI or Anthropic fallback model, runs the Playwright tests and the Claude Code agent run |

### 1.2 Typical flow

1. **Record** the journey in the side panel.
2. **Map** each step to a WebMCP tool with Gemma, then confirm the suggestions.
3. **Check** the recording two ways: Playwright tests on the **Tests** tab, and an agent run on the **Agent** tab (Claude Code through Chrome DevTools MCP).

### 1.3 Technology stack

| **Layer** | **Technology** | **Version** |
| --- | --- | --- |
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

## 2. Installation

Install once, in the order below. Steps 2.1 to 2.6 are required. Steps 2.7 to 2.9 enable test runs, agent runs and the fallback model; 2.10 lists the model limits you can tune.

### Requirements

| **Item** | **Requirement** |
| --- | --- |
| Operating system | Windows 10 or 11 (macOS and Linux also work) |
| Google Chrome | 149 or newer |
| Node.js | 22.12 or newer; check with `node -v` |
| GPU | WebGPU support for Gemma; without it, use the fallback model |
| Claude Code account | Pro, Max, Team, Enterprise or Console (Agent run only) |

### 2.1 Turn on WebMCP in Chrome

1. Open `chrome://flags/#enable-webmcp-testing` and set it to **Enabled**.
2. Open `chrome://flags/#devtools-webmcp-support` and set it to **Enabled**. This adds a WebMCP panel under DevTools → Application.
3. Click **Relaunch**.

> **Note:** WebMCP works only on secure pages: `https://`, `http://localhost` or `http://127.0.0.1`.

### 2.2 Install the project packages

```
cd D:\ParityWright
npm install
```

**Expected result:** packages are installed into `D:\ParityWright\node_modules` with no errors.

### 2.3 Configure the backend

```
copy backend\.env.example backend\.env
```

Open `backend\.env` in a text editor and set these keys:

| **Key** | **Value** |
| --- | --- |
| `TOKEN` | Any random text of 12+ characters. The extension uses the same value. |
| `WORKSPACE_DIR` | Folder where tests are written and run. Default `D:\ParityWright-workspace`. |
| `EXTENSION_ID` | Leave as `lmldndimffpkfbmekmkglenbjkmelgld`. |
| `PORT` | Leave `4317` unless the port is taken. |
| `SERVE_FIXTURES` | `1` serves the Embedded Widget Demo test page (development only); otherwise `0`. |

The backend refuses to start while `TOKEN` is empty or still `change-me`.

### 2.4 Start the backend

```
cd D:\ParityWright
npm run dev:backend
```

**Expected result:**

```
[paritywright] backend listening on http://127.0.0.1:4317
[paritywright] accepting calls from chrome-extension://lmldndimffpkfbmekmkglenbjkmelgld
```

Keep this window open. To check the backend from another PowerShell window:

```
curl.exe -H "x-token: <your token>" http://127.0.0.1:4317/health
```

It returns `{"ok":true,"version":"0.1.0","playwright":…,"claudeCli":…}`. `"playwright": null` is normal until step 2.7, and `"claudeCli": null` until step 2.8.

### 2.5 Build and load the extension

```
cd D:\ParityWright
npm run build
```

The build compiles the source in `extension\` into `extension\dist`. Chrome can load only `dist`.

1. Open `chrome://extensions` and turn on **Developer mode** (top right).
2. Click **Load unpacked** and select `D:\ParityWright\extension\dist`, not `extension`.
3. Check that the ID is `lmldndimffpkfbmekmkglenbjkmelgld`.
4. Pin **ParityWright** from the puzzle icon, then click its icon to open the side panel.

After a code change, run `npm run build` and click the reload icon on the ParityWright card in `chrome://extensions`.

### 2.6 Connect the extension to the backend

On first run the side panel opens on **Settings**.

1. **Token:** paste the `TOKEN` value from `backend\.env`.
2. **Backend URL:** keep `http://127.0.0.1:4317`.
3. Click **Save**, then **Test connection**.
4. Close Settings with the **×** in the dark header.

**Expected result:** the header chip reads **Backend** with a green dot.

![Settings after Save: the Backend chip is green and the status reads Saved.](images/figure-01.png)

*Figure 1. Settings after Save: the Backend chip is green and the status reads Saved.*

### 2.7 Install Playwright in the workspace (for running tests)

```
mkdir D:\ParityWright-workspace
cd D:\ParityWright-workspace
npm init -y
npm i -D @playwright/test@1.66.0 ajv@8.20.0 @types/node
npx playwright install chromium
```

Restart the backend (Ctrl+C, then `npm run dev:backend`).

**Expected result:** Settings → Local backend shows **Playwright in workspace: 1.66.0**.

To run tests on your installed Chrome instead of Playwright's Chromium:

```
$env:PARITYWRIGHT_CHANNEL="chrome"; npm run dev:backend
```

### 2.8 Install Claude Code (for agent runs)

```
irm https://claude.ai/install.ps1 | iex
```

1. Open a new PowerShell window, run `claude` and log in through the browser.
2. Run `claude --version`; it prints a version such as `2.1.339 (Claude Code)`.
3. Restart the backend.

**Expected result:** Settings → Local backend shows the Claude Code version. If `claude` is not on PATH, set `CLAUDE_BIN` in `backend\.env` to the full path of `claude.exe`.

### 2.9 Fallback model keys (optional)

The fallback runs only when Gemma can't run, when Gemma answers badly twice, or when you click **Use OpenAI / Use Anthropic**. Set the keys in `backend\.env` and restart the backend; keys never reach the extension.

| **Provider** | **Keys** |
| --- | --- |
| OpenAI (Chat Completions) | `OPENAI_API_KEY`, `OPENAI_MODEL` |
| Anthropic (Messages) | `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` |

### 2.10 Model limits

Fallback limits live in `backend\.env`. `none` leaves the setting out of the request; an empty value uses the default.

| **Key** | **Default** | **Range** | **Notes** |
| --- | --- | --- | --- |
| `OPENAI_MAX_TOKENS` | `8192` | 256–200000 or `none` | Sent as `max_completion_tokens`; includes reasoning tokens |
| `OPENAI_TEMPERATURE` | `none` | 0–2 or `none` | Newer OpenAI models accept only their default temperature |
| `ANTHROPIC_MAX_TOKENS` | `8192` | 256–200000 | Required by the Anthropic API; always sent |
| `ANTHROPIC_TEMPERATURE` | `0` | 0–1 or `none` | 0 gives repeatable answers |
| `LLM_TIMEOUT_MS` | `120000` | 10000–600000 | Time limit for one fallback call |

Gemma's limits are set in the extension under **Settings → Gemma (in browser)** (see 3.3). If a model runs out of tokens before answering, the Map tab names the setting to raise.

### Gemma: no setup needed

Gemma runs inside Chrome on your GPU. The first **Map steps** downloads Gemma 4 E4B (2.97 GB) from Hugging Face, or E2B (2.01 GB) if E4B can't load; later runs read it from the browser cache. Check that `chrome://gpu` shows **WebGPU: Hardware accelerated**.

![chrome://gpu on a machine where Gemma runs: WebGPU is hardware accelerated.](images/figure-02.png)

*Figure 2. chrome://gpu on a machine where Gemma runs: WebGPU is hardware accelerated.*

To change Gemma's limits (context window, max output tokens, temperature), open the side panel, click the gear icon and use **Settings → Gemma (in browser)**, then click **Save**. The values apply on the next **Map steps**; see 3.3 for defaults and ranges.

## 3. Side panel and Settings

The side panel has a dark header, three tabs and a footer. It works on the browser tab that was active when you opened it.

### 3.1 Header and status chip

- **Logo and name:** ParityWright, "One journey. UI and tools, checked together."
- **Status chip:** the backend connection, checked every 10 seconds.
- **Gear icon:** opens Settings. While Settings is open it becomes **×**, which closes Settings.

| **Chip** | **Meaning** | **Action** |
| --- | --- | --- |
| Backend (green) | Connected; token accepted | None |
| Checking | First check still running | Wait a moment |
| Offline | Backend not reachable | Start it with `npm run dev:backend` |
| Unauthorized | Token missing or wrong | Copy `TOKEN` from `backend\.env` into Settings |

### 3.2 Settings: connection

| **Field or button** | **Purpose** |
| --- | --- |
| Backend URL | Where the local backend runs. Default `http://127.0.0.1:4317`. |
| Token | The `TOKEN` from `backend\.env`. **Show** reveals it. |
| Fallback model provider | OpenAI or Anthropic, used when Gemma can't run. Keys stay in `backend\.env`. |
| Save | Stores the settings in the extension and shows "Saved." |
| Test connection | Calls the backend's `/health` now and shows the result. |
| Local backend card | Backend version, **Playwright in workspace** and **Claude Code CLI** versions, or "not found". |

### 3.3 Settings: Gemma (in browser)

The Gemma card sets the in-browser model's limits. Click **Save** after a change.

| **Field** | **Default** | **Range** | **Effect** |
| --- | --- | --- | --- |
| Context window (tokens) | 8192 | 2048–32768 | Room for prompt and answer. Larger needs more GPU memory; a change reloads the model |
| Max output tokens | 4096 | 256–16384 | Longest answer per call; must be smaller than the context window |
| Temperature | empty | 0–2 | Empty uses the model's own setting; 0 gives the same answer every time |

![The Gemma (in browser) card in Settings.](images/figure-03.png)

*Figure 3. The Gemma (in browser) card in Settings.*

### 3.4 Tabs and footer

- **Record:** start and stop a recording; see steps, WebMCP tools, tool calls and the samples taken at Stop.
- **Map:** match each step to a WebMCP tool, check inputs, confirm, add parity checks.
- **Tests:** choose and run the Playwright specs, read the results, download the tests or an HTML report.
- **Agent:** see the agent plan, start an agent run through Chrome DevTools MCP and read its result.

Left and right arrow keys move between tabs. The footer shows the extension version (`v0.1.0`) and the backend address.

## 4. Record tab

The Record tab captures the journey: every action becomes a step, and every WebMCP tool and tool call on the page is logged.

### 4.1 Before you start

Open the page to test in the **same browser tab** the side panel belongs to. The page must be `https://`, `localhost` or `127.0.0.1`. On a `chrome://` page or a new tab, Start recording shows "Open an http(s) page in this tab first."

![Record tab before the first recording, with the message shown on a non-web tab.](images/figure-04.png)

*Figure 4. Record tab before the first recording, with the message shown on a non-web tab.*

### 4.2 Buttons

| **Button** | **Shown** | **Action** |
| --- | --- | --- |
| Start recording | No recording yet | Reloads the page once so every WebMCP tool is captured, then records |
| Stop | While recording | Ends and saves the recording |
| Assert mode | While recording | Your next click on the page becomes an **assert** step. The page does not react to that click |
| New recording | After Stop | Starts a fresh recording and replaces the saved one |

### 4.3 Journey card and steps

The journey card shows the journey name, the host and the state, for example "recording 1:23" or "stopped · 5 steps". Click the name to rename it; the name becomes the export folder and file names. Each step row shows the number, the action and the Playwright locator. Steps recorded inside an iframe are marked **IFRAME**.

| **Action on the page** | **Step recorded** |
| --- | --- |
| Click a button, link or clickable element | `click` |
| Type in a field (one step per field) | `fill` |
| Pick from a dropdown | `select` |
| Tick or untick a checkbox or radio | `check` / `uncheck` |
| Press Enter in a field | `press` |
| Page URL changes | `navigate` (start, link, history, form) |
| Assert mode, then click an element | `assert` with the element's text |

Locators are chosen accessibility first: `getByRole`, `getByLabel`, `getByPlaceholder`, `getByText`, `getByTestId`, then CSS. Passwords and other sensitive fields (card, CVV, OTP, PIN, token) are stored as `{{SECRET}}`.

![Recording the Embedded Widget Demo: two steps inside iframes and four WebMCP tools.](images/figure-05.png)

*Figure 5. Recording the Embedded Widget Demo: two steps inside iframes and four WebMCP tools.*

### 4.4 WebMCP tools and tool calls

**WebMCP tools** lists every tool the page registers. `read` marks a read-only tool, `iframe` a tool inside an iframe, and `*` a tool found by listing only, whose calls are not captured.

**Tool calls** lists every call to a captured tool, with its input and the step it followed. A green dot means success; red means an error. To make a call yourself, open DevTools → Application → WebMCP, pick a tool and run it.

**Samples at stop** appears after you click **Stop**: ParityWright runs each read-only tool that needs no input once (for example `get_cart`) and shows its result. Samples are not journey steps. They give the parity check (5.3) fields to pick from and the contract an example.

![DevTools → Application → WebMCP lists the page tools under Available tools.](images/figure-06.png)

*Figure 6. DevTools → Application → WebMCP lists the page tools under Available tools.*

> **Note:** The recording is saved in the extension and survives closing the side panel. Only the latest recording is kept; download the tests from the Tests tab to keep a journey.

## 5. Map tab

The Map tab pairs each recorded step with the WebMCP tool that does the same thing, so the journey can also run through tools. Stop the recording before mapping.

### 5.1 Gemma card

| **Button** | **Action** |
| --- | --- |
| Download and map | First run only: downloads Gemma into the browser cache, then maps |
| Map steps | Maps every step with Gemma |
| Map again | Re-runs the mapping and replaces the current suggestions |
| Use OpenAI / Use Anthropic | Skips Gemma and uses the fallback model through the backend |
| Cancel | Stops a running download or mapping |

| **State** | **Shown on the card** |
| --- | --- |
| Downloading | "Downloading Gemma 4 E4B · 7% (221 MB of 2.97 GB)", then "Loading Gemma…" |
| Ready | Green **Ready** badge and "Gemma 4 E4B · WebGPU" (or E2B, or CPU) |
| Mapping | "Mapping with Gemma…"; **Cancel** appears |
| Done | "Mapped N steps." |

![First run: Gemma downloading (left) and ready on WebGPU (right).](images/figure-07.png)

*Figure 7. First run: Gemma downloading (left) and ready on WebGPU (right).*

If Gemma can't run or its answer fails the checks twice, ParityWright switches to the fallback model automatically. **Timing** shows the time to first token and the total time per call.

### 5.2 Step rows

| **Part of the row** | **Meaning** |
| --- | --- |
| Tool dropdown | Suggested tool, or **No tool**. Lists only tools from the step's frame; `read` marks read-only tools |
| Confidence | The model's confidence, 0 to 1 |
| Reason · model | Why the tool was chosen, and by which model (gemma, openai, anthropic, edited) |
| Folded into step N | The step only prepares data for a later step; its value goes into that step's input |
| Missing | Required inputs the model could not fill; Confirm stays off until you add them |
| Input | The tool input as JSON; edit freely. Schema errors from the backend appear under it |
| Confirm | Accepts the row. Only confirmed rows go into the WebMCP spec and the agent plan |

![Mapped rows: add\_to\_cart with its input, and get\_reviews with {} because it takes no input.](images/figure-08.png)

*Figure 8. Mapped rows: add\_to\_cart with its input, and get\_reviews with {} because it takes no input.*

**Confirm all with a tool** confirms every row that has a tool and a valid input.

**Assert rows** always use **No tool**: an assert checks the page and never calls a tool, so its tool dropdown is locked. Its read-only tool goes in the **Parity check** (5.3).

### 5.3 Parity check (assert steps)

1. On an assert row, pick a read-only tool under **Parity check**, for example `get_cart`.
2. **Result field** lists the tool's result as `field = value` and picks the field whose value is in the asserted text: "✓ Picked automatically: "1" is in the UI text "Items in cart: 1"".
3. To use another field, pick it from the list, or choose **Other…** and type a path such as `structuredContent.item_count`.
4. Click **Confirm**.

The values come from a call recorded during the journey, or from the sample taken at Stop (4.4). A path that doesn't exist, or a value that isn't in the asserted text, shows a warning before you confirm, and the export notes repeat it. The parity spec then checks that, after this step, the asserted element contains the value the tool reports.

![Parity check: get\_cart picked, and item\_count found in the asserted text.](images/figure-09.png)

*Figure 9. Parity check: get\_cart picked, and item\_count found in the asserted text.*

> **Note:** Page text is sent to the model as data only. Nothing the model suggests is used until you confirm it.

## 6. Tests tab (Playwright)

The **Tests** tab runs the Playwright specs built from the recording and the confirmed mappings. They check that the journey works through the UI and through the WebMCP tools, that the two agree, and that the tools' contract has not changed. Runs give the same result every time, cost nothing, and cover the main page and iframes.

### 6.1 Choose and run

- **Choose what to run:** one checkbox per spec (UI, WebMCP, parity, contract). All are ticked at first.
- **Run selected (n):** runs the ticked specs. **Run all tests:** runs every spec.
- **Download tests (.zip):** the spec files and config in one folder named after the journey.
- **Download report (.html):** one offline file with the results (6.3).

Runs need the backend and Playwright in the workspace (2.7). The backend writes the files to `WORKSPACE_DIR\<journey>\` and runs Playwright there. One run at a time; a run stops after 5 minutes (`RUN_TIMEOUT_MS`).

![Tests tab: a checkbox per spec, Run selected and Run all tests.](images/figure-10.png)

*Figure 10. Tests tab: a checkbox per spec, Run selected and Run all tests.*

### 6.2 Test results

- A banner shows "N of M passed" and the total time, under "Last run at … · N of M spec file(s)".
- One row per output with Pass or Fail and its time. Click a row to open it: each test, and for a failure the full error with **Copy**.
- Failed rows open by themselves; passed rows start folded. **Expand all** and **Collapse all** fold every row.
- The last run is kept with the recording, so it is still there after closing the side panel. A new recording clears it.

![Test results: four outputs passed, rows folded, with Expand all and Collapse all.](images/figure-11.png)

*Figure 11. Test results: four outputs passed, rows folded, with Expand all and Collapse all.*

### 6.3 HTML report

**Download report (.html)**, on the Tests or the Agent tab, saves one file that opens offline in any browser. It contains:

- the journey, page, recording time and versions (Chrome, Playwright, Claude Code, ParityWright);
- the test summary and one row per output, with each output's tests and full error;
- the parity checks: step, asserted text, read-only tool and result field;
- the last agent run, if any: each step, the final state, time and cost;
- the export notes.

![The HTML report: journey details and the test summary.](images/figure-12.png)

*Figure 12. The HTML report: journey details and the test summary.*

### 6.4 Files and export notes

| **File** | **Purpose** |
| --- | --- |
| `<journey>.ui.spec.ts` | Replays the clicks and typing; masked fields read `PARITYWRIGHT_SECRET_<n>` |
| `<journey>.webmcp.spec.ts` | Checks the tools are registered, calls each confirmed tool, reads state back |
| `<journey>.parity.spec.ts` | Page text matches the tool result at each parity check |
| `contract.json` | Snapshot of every tool: name, schema, annotations, sample calls |
| `contract.spec.ts` | Fails if a tool disappears, its schema changes or an input stops validating |
| `playwright.config.ts` | Starts Chromium with WebMCP enabled |
| `tsconfig.json`, `README.md` | Type-check settings and manual run instructions |

Open any file row to preview it. Steps inside an iframe use `page.locator('iframe[title="…"]').contentFrame()`; tools inside an iframe are called with `frame.webmcp` on that iframe.

Amber export notes list anything left out and why. Each tab shows the notes that concern it:

- **No parity checks set:** add one on an assert step to get the parity spec.
- **Parity check on step N will fail:** the result field is missing from the tool's result, or its value is not in the asserted text. Fix it in the Map tab (5.3).
- **Calls inside iframes left out of the agent plan** (Agent tab): Chrome DevTools MCP lists main-page tools only; the Playwright specs still test them.
- **Iframe could not be located while recording:** the export finds it by `src`. Give the iframe a `title` for a stable locator.

## 7. Agent tab (Chrome DevTools MCP)

The **Agent** tab is a separate check from the tests. Claude Code opens the recorded page in Chrome through Chrome DevTools MCP and calls the page's WebMCP tools the way an AI agent would. It answers a different question: can an agent find and use this page's tools on its own?

### 7.1 Tests tab or Agent tab

|  | Tests tab | Agent tab |
| --- | --- | --- |
| Runs with | Playwright | Claude Code + Chrome DevTools MCP |
| Checks | UI and tools work, agree, and the contract holds | An AI agent can find and call the tools |
| Result | Same every run | Can vary between runs |
| Cost | Free | Uses Claude credits |
| Covers | Main page and iframes | Main page only |
| Best for | Regression and CI | Agent readiness of the page |

### 7.2 Plan and run

Needs the backend, Claude Code (2.8) and at least one confirmed main-page tool call in the Map tab.

- **Agent plan:** the confirmed main-page tool calls, in the order the agent makes them, with each input and the step it came from.
- **Start agent run:** Claude Code opens the page through Chrome DevTools MCP and calls those tools. It may only list and run WebMCP tools and open pages; it does not click or type. Needs the backend and Claude Code (2.8).
- **Result:** "Agent run passed" or "failed", N of M steps, the time and cost, each step with OK or Failed, and the final state (folded).
- **Download MCP kit (.zip):** `.mcp.json` (Chrome DevTools MCP with WebMCP tools on) and `replay-prompt.md`, to replay the journey yourself (section 9).
- **Download report (.html):** the same report as on the Tests tab.

Calls inside iframes are not in the plan: Chrome DevTools MCP lists main-page tools only. The Playwright specs still test them.

![Agent tab on Windows: plan get\_store\_info, Start agent run, and the passed run with its step and final state.](images/figure-13.png)

*Figure 13. Agent tab on Windows: the plan, Start agent run, and a passed run with its step and final state.*

## 8. Walkthrough on the Embedded Widget Demo

This walkthrough uses the Embedded Widget Demo, a test page served by the backend, and ends with every Playwright output passing and a passing agent run. Allow about 10 minutes, plus the one-time Gemma download.

### 8.1 Prepare

1. In `backend\.env` set `SERVE_FIXTURES=1`, then restart the backend.
2. Install Playwright in the workspace (2.7).
3. Install Claude Code for the agent run (2.8).
4. In the side panel's tab, open `http://127.0.0.1:4317/fixtures/embedded-widget-demo/`.

The page has one main-page tool (`get_store_info`), a same-site cart iframe (`add_to_cart`, `get_cart`) and a cross-site reviews iframe (`get_reviews`).

### 8.2 Record

1. **Record** tab → **Start recording**. The page reloads.
2. In the cart, set **Quantity** to 2 and click **Add to cart**.
3. In the reviews box, click **Show reviews**.
4. Click **Assert mode** in the panel, then click **Items in cart: 2** on the page.
5. Click **Stop**.

**Expected result:** about five steps (four marked IFRAME) and four WebMCP tools.

### 8.3 Map

1. **Map** tab → **Map steps** (or **Use OpenAI**).
2. Check: Add to cart → `add_to_cart` with `{"variant_id": "nova-x1-128", "quantity": 2}`; Show reviews → `get_reviews` with `{}`; the Quantity step folded into Add to cart; the assert row shows **No tool**.
3. Click **Confirm all with a tool**.
4. On the assert row, pick `get_cart` under **Parity check**. **Result field** picks `structuredContent.item_count` by itself ("✓ Picked automatically").

### 8.4 Run the tests

1. **Tests** tab: the card shows 4 spec files, 2 confirmed tool calls and 1 parity check.
2. Click **Run all tests**. **Expected result:** "4 of 4 passed".
3. Click **Download report (.html)** to keep the results, and **Download tests (.zip)** to keep the specs.

### 8.5 Run the agent

1. **Map** tab: on step 1 (navigate), pick `get_store_info` with `{}` and confirm it. It is the page's only main-page tool; the other calls are inside iframes.
2. **Agent** tab: the plan shows `get_store_info` from step 1.
3. Click **Start agent run**. **Expected result:** "Agent run passed · 1 of 1 steps", with the store name and both widgets in the final state.

## 9. Running the exported tests manually

Unzip the export, open PowerShell in the folder, then run:

```
npm init -y
npm i -D @playwright/test@1.66.0 ajv@8.20.0 @types/node
npx playwright install chromium
npx playwright test
```

On your installed Chrome:

```
$env:PARITYWRIGHT_CHANNEL="chrome"; npx playwright test
```

If the UI spec has masked fields, set each value first, for example `$env:PARITYWRIGHT_SECRET_1="my-password"`.

Agent replay from the same folder:

```
claude -p (Get-Content replay-prompt.md -Raw) --mcp-config .mcp.json
```

## 10. Troubleshooting

| **Problem** | **Resolution** |
| --- | --- |
| "Failed to load extension … Could not load javascript 'recorder.js'" | The source folder was loaded. Run `npm run build` and load `extension\dist` |
| Side panel shows only Settings | Click the × in the dark header |
| "Open an http(s) page in this tab first" | Open the page in the panel's tab, then Start recording (Figure 4) |
| Chip shows Offline | Start the backend: `npm run dev:backend` |
| Chip shows Unauthorized | Paste `TOKEN` from `backend\.env` into Settings and Save |
| Test page shows `{"error":"unauthorized"}` | Set `SERVE_FIXTURES=1` in `backend\.env` and restart the backend |
| WebMCP tools list stays empty | Turn on the Chrome flags (2.1), use https, localhost or 127.0.0.1, reload the page |
| Tools in a cross-origin iframe are missing | The `<iframe>` needs `allow="tools"` (Figure 14) |
| Page actions are not recorded | Reload the page after installing or reloading the extension |
| Running tests: "Playwright is not installed in WORKSPACE\_DIR" | Complete 2.7, then restart the backend |
| A test run fails at `browserType.launch` | Run `npx playwright install chromium` in the workspace, or use `PARITYWRIGHT_CHANNEL=chrome` |
| Agent tab: "Claude Code CLI not found" | Complete 2.8, or set `CLAUDE_BIN` to the full path of `claude.exe` |
| Map: Gemma unavailable | Check `chrome://gpu` for WebGPU, or set up the fallback model (2.9) |
| Map: model hit the token limit | Raise the limit named in the message (2.10 or 3.3) |
| Parity check: "No field … appears in the asserted text" | Re-record the assert on the text that shows the value (for example Items in cart: 1), or pick the field from the list |
| Parity check: "… has no field at this path" | Result field takes a path such as structuredContent.item\_count, not a value: pick it from the list (5.3) |
| Agent tab: Start agent run is greyed out | The plan is empty: confirm main-page tool rows in the Map tab. Calls inside iframes are tested by the Playwright specs only |

## 11. Known limits, security and open items

### 11.1 Known limits

- WebMCP is experimental in Chrome: it needs the flags in 2.1 and a secure page.
- A cross-origin iframe can register WebMCP tools only when its `<iframe>` tag has `allow="tools"`.
- Frames without their own address (`about:blank`, `srcdoc`) are not recorded.
- Agent runs cover main-page tools only: Chrome DevTools MCP lists the main document's WebMCP tools. Calls inside iframes are tested by the Playwright specs.
- Gemma needs WebGPU for usable speed; otherwise use the fallback model.
- Calls to tools found by listing only (`*`) are not captured.
- Only read-only tools that need no input are sampled at Stop; run other tools from the DevTools WebMCP panel while recording to get field suggestions.
- Parity checks compare text: a value that changes between runs (prices, dates, IDs) makes the parity spec flaky.
- Only the latest recording is kept, with its last test run and agent run.

![The reviews iframe comes from localhost, a different site from 127.0.0.1, so its \<iframe> carries allow="tools".](images/figure-14.png)

*Figure 14. The reviews iframe comes from localhost, a different site from 127.0.0.1, so its \<iframe> carries allow="tools".*

### 11.2 Security

- The backend listens on `127.0.0.1` only and requires the token on every call.
- It accepts browser calls only from the ParityWright extension.
- Test runs and agent runs write only flat `.ts`, `.json` and `.md` files into `WORKSPACE_DIR\<journey>\`.
- Never share or commit `backend\.env`. Keep `SERVE_FIXTURES=0` outside development.

### 11.3 Open items

- **Agent runs for iframe tools.** The agent would open each iframe's own address as a page through Chrome DevTools MCP and call its tools there, with the plan grouped by page. Opened this way, a widget starts fresh (for example, an empty cart), and a widget that needs its parent page may not work, so these results would be marked "frame opened on its own". Until then, iframe calls are tested on the Tests tab only.

---

© 2026 Sudarshan Ramanujam. MIT License.
