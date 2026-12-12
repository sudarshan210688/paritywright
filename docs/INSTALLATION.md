# Installation — ParityWright

## Requirements

- Windows 10/11, macOS or Linux
- Node.js 22.12 or newer (`node -v`)
- Google Chrome 149 or newer

## 0. Turn on WebMCP in Chrome

1. Open `chrome://flags/#enable-webmcp-testing` → **Enabled**.
2. Open `chrome://flags/#devtools-webmcp-support` → **Enabled** (adds the WebMCP panel under DevTools → Application).
3. Click **Relaunch**.

WebMCP only works on secure pages: `https://…`, `http://localhost` or `http://127.0.0.1`.

## 1. Install

```
cd D:\ParityWright
npm install
```

## 2. Configure the backend

```
copy backend\.env.example backend\.env
```

Open `backend\.env` and set:

| Key | Value |
|-----|-------|
| `TOKEN` | Any random text, 12+ characters. You will paste the same value into the extension. |
| `EXTENSION_ID` | Leave as is (`lmldndimffpkfbmekmkglenbjkmelgld`). The manifest's `key` fixes this ID on every machine. |
| `WORKSPACE_DIR` | Folder for generated tests. Default `D:\ParityWright-workspace`. |
| `PORT` | Leave `4317` unless that port is taken. |

The backend refuses to start while `TOKEN` is empty or still `change-me`, and lists every problem in `.env`.

## 3. Start the backend

```
npm run dev:backend
```

Expected output:

```
[paritywright] backend listening on http://127.0.0.1:4317
[paritywright] accepting calls from chrome-extension://lmldndimffpkfbmekmkglenbjkmelgld
```

Check it (PowerShell):

```
curl.exe -H "x-token: <your token>" http://127.0.0.1:4317/health
```

Returns `{"ok":true,"version":"0.1.0","playwright":...,"claudeCli":...}`. Without the token it returns 401.

`"playwright": null` is normal at this point: Playwright is installed in `WORKSPACE_DIR` in step 8. `"claudeCli": null` means Claude Code is not installed yet (step 9). Both are needed only for running tests (Tests tab) and agent runs (Agent tab).

## 4. Build and load the extension

```
npm run build
```

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select `D:\ParityWright\extension\dist`.
4. Check the ID shown is `lmldndimffpkfbmekmkglenbjkmelgld`.
5. Pin ParityWright and click its toolbar icon. The side panel opens.

After any code change: `npm run build`, then click the reload icon on the ParityWright card in `chrome://extensions`. Pages that were already open need a reload before they can be recorded (Start recording does this for the recorded tab).

Test pages:

- **Fixture shop** (6 WebMCP tools, 1 declarative form tool): `extension/tests/fixtures/shop/index.html`. Serve it from `http://localhost` with any static server that falls back to `index.html`.
- **Embedded Widget Demo** (tools inside a same-origin and a cross-origin iframe): set `SERVE_FIXTURES=1` in `backend\.env`, restart the backend, open `http://127.0.0.1:4317/fixtures/embedded-widget-demo/`. Dev only: leave it at `0` otherwise.

## 5. Connect the extension

On first run the side panel opens **Settings**.

1. Paste the `TOKEN` from `backend\.env`.
2. Keep the backend URL `http://127.0.0.1:4317` (match `PORT` if you changed it).
3. Click **Save**, then **Test connection**.

The header chip turns to **Backend** with a green dot.

| Chip | Meaning | Fix |
|------|---------|-----|
| Backend | Connected | — |
| Offline | Backend not reachable | Start it with `npm run dev:backend` |
| Unauthorized | Token missing or wrong | Copy `TOKEN` from `backend\.env` into Settings |

## 6. Gemma in the browser (Map tab)

- Needs a GPU with **WebGPU** in Chrome. Check `chrome://gpu` → "WebGPU: Hardware accelerated". Without WebGPU, ParityWright tries Gemma 4 E2B on the CPU (slow) and otherwise uses the fallback model.
- First **Map steps** downloads the model from Hugging Face into the browser cache: Gemma 4 E4B 2.97 GB (E2B 2.01 GB if E4B can't load). Later runs read it from the cache.
- To free the space: `chrome://settings/content/all` → `chrome-extension://lmldndimffpkfbmekmkglenbjkmelgld` → Delete data (this also clears saved sessions).

Gemma's limits are set in the extension: side panel → gear icon → **Settings → Gemma (in browser)**, then **Save**. They apply on the next **Map steps**.

| Setting | Default | Range | Notes |
|---------|---------|-------|-------|
| Context window (tokens) | 8192 | 2048–32768 | Prompt + answer; larger needs more GPU memory; changing it reloads the model (from the cache, no new download) |
| Max output tokens | 4096 | 256–16384 | Must be smaller than the context window |
| Temperature | empty | 0–2 | Empty = the model's own setting; 0 = same answer every time |

## 7. Fallback model (optional)

Used only when Gemma can't run or answers badly twice, or when you click **Use OpenAI / Use Anthropic**. In `backend\.env`:

| Provider | Keys |
|----------|------|
| OpenAI (Chat Completions) | `OPENAI_API_KEY`, `OPENAI_MODEL` |
| Anthropic (Messages) | `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` |

Limits (optional, in `backend\.env`; `none` leaves the setting out of the request):

| Key | Default | Range | Notes |
|-----|---------|-------|-------|
| `OPENAI_MAX_TOKENS` | `8192` | 256–200000 or `none` | Sent as `max_completion_tokens` (newer models reject `max_tokens`); includes reasoning tokens |
| `OPENAI_TEMPERATURE` | `none` | 0–2 or `none` | Newer OpenAI models accept only their default temperature: keep `none` for them |
| `ANTHROPIC_MAX_TOKENS` | `8192` | 256–200000 | Required by the Anthropic API, always sent |
| `ANTHROPIC_TEMPERATURE` | `0` | 0–1 or `none` | 0 gives repeatable answers |
| `LLM_TIMEOUT_MS` | `120000` | 10000–600000 | Time limit for one fallback call |

If a model runs out of tokens before answering, the Map tab says which key to raise. Gemma's limits are in step 6.

Pick the provider in the extension's **Settings → Fallback model provider**. Restart the backend after editing `.env`. Keys never leave the backend.

## 8. Running tests (Playwright in the workspace)

The **Tests** tab needs Playwright installed once in `WORKSPACE_DIR` (default `D:\ParityWright-workspace`):

```
mkdir D:\ParityWright-workspace
cd D:\ParityWright-workspace
npm init -y
npm i -D @playwright/test@1.66.0 ajv@8.20.0 @types/node
npx playwright install chromium
```

Restart the backend; **Settings** then shows "Playwright in workspace: 1.66.0". To run on your installed Chrome instead of Playwright's Chromium, start the backend with `$env:PARITYWRIGHT_CHANNEL="chrome"; npm run dev:backend`. Masked fields read `PARITYWRIGHT_SECRET_<n>` from the backend's environment the same way.

## 9. Agent runs (Claude Code + Chrome DevTools MCP)

1. Install Claude Code (PowerShell): `irm https://claude.ai/install.ps1 | iex`. It needs a Pro, Max, Team, Enterprise or Console account.
2. Open a new terminal, run `claude` once and log in in the browser.
3. Check `claude --version` prints a version; restart the backend and **Settings** shows it.
4. **Start agent run** (Agent tab) starts Chrome DevTools MCP (`chrome-devtools-mcp@1.16.0`, WebMCP tools on, isolated profile) through `npx`; the first run downloads it.

The agent may use only `list_webmcp_tools`, `execute_webmcp_tool`, `navigate_page` and `new_page`. If `claude` is not on PATH, set `CLAUDE_BIN` in `backend\.env` to its full path. Tool calls inside iframes are left out of the agent plan (Chrome DevTools MCP lists main-page tools only).

## 10. Optional: Claude Code plugins (for your own development)

Not needed by ParityWright. Useful if you work on the extension or its tests with Claude Code:

```
/plugin marketplace add anthropics/claude-plugins-official
/plugin install playwright@claude-plugins-official
/plugin marketplace add ChromeDevTools/chrome-devtools-mcp
/plugin install chrome-devtools-mcp@chrome-devtools-plugins
```

The DevTools plugin does not turn on `--categoryExperimentalWebmcp`, so it does not expose the WebMCP tools. Agent runs use the exported `.mcp.json`, which does.

## 11. Quick check after a fresh install

1. Header chip shows **Backend**; **Settings** shows the Playwright and Claude Code versions.
2. Open the Embedded Widget Demo, **Start recording**, do a few steps, use **Assert mode** once, **Stop**.
3. **Map** → **Map steps** (or **Use OpenAI / Use Anthropic**) → **Confirm all with a tool**.
4. **Tests** → **Run all tests**: every row passes. **Download report (.html)** opens in the browser.
5. Agent run (a separate check from the tests): in **Map**, set step 1 (navigate) to `get_store_info` with `{}` and confirm it, then **Agent** → **Start agent run**: the result shows Passed, 1 of 1 steps.

## Troubleshooting

| Problem | Fix |
|---------|-----|
| WebMCP tools list stays empty | Flags in step 0 on and Chrome relaunched; page is `https://`, `localhost` or `127.0.0.1`; reload the page |
| Tools inside a cross-origin iframe are missing | The `<iframe>` needs `allow="tools"` |
| Page actions are not recorded | Reload the page after installing or reloading the extension (Start recording reloads the recorded tab) |
| Running tests: "Playwright is not installed in WORKSPACE_DIR" | Do step 8 in `WORKSPACE_DIR`, restart the backend |
| A test run fails at `browserType.launch` | Run `npx playwright install chromium` in `WORKSPACE_DIR`, or use `PARITYWRIGHT_CHANNEL=chrome` |
| Agent tab: "Claude Code CLI not found" | Step 9; set `CLAUDE_BIN` to the full path of `claude.exe` |
| Map steps: Gemma unavailable | Check `chrome://gpu` for WebGPU, or set up the fallback (step 7) |

## Security notes

- The backend listens on `127.0.0.1` only.
- Every request needs the `x-token` header.
- Browser calls are accepted only from the ParityWright extension origin; any other origin or Host header gets 403.
- Never commit `backend\.env` (it is in `.gitignore`).
- `SERVE_FIXTURES=1` serves the test pages without a token: keep it for development only.
- Test runs and agent runs write only flat `.ts`, `.json` and `.md` files into `WORKSPACE_DIR/<journey>/`; any other name or a path with `..` is refused. One run at a time, 5-minute limit.

---

© 2026 Sudarshan Ramanujam. MIT License.
