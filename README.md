# ParityWright QA

**One journey. UI and tools, checked together.**

ParityWright is a Chrome extension with a small local backend. Record a user journey once on a page that exposes WebMCP tools, and ParityWright turns it into tests that check the page two ways: through its UI and through its tools.

![Map tab: the parity check picks get_cart and finds item_count in the asserted text](docs/images/figure-09.png)

## What you get

| Output | What it proves |
|--------|----------------|
| UI spec | The journey works through the UI |
| WebMCP spec | The same journey works through the page's WebMCP tools |
| Parity spec | UI and WebMCP tools agree on state |
| Contract JSON + spec | Tool names and schemas have not drifted |
| Agent run | An AI agent can find and call the page's tools (Claude Code through Chrome DevTools MCP) |

## How it works

1. **Record** the journey in the side panel (main page and iframes).
2. **Map** each step to a WebMCP tool with Gemma in the browser (OpenAI or Anthropic as a fallback), then confirm.
3. **Check** the recording two ways: Playwright tests on the **Tests** tab, and an agent run on the **Agent** tab.

![Agent tab: plan, Start agent run and a passed run](docs/images/figure-13.png)

## Quick start

Needs Windows 10/11, Chrome 149 or newer with the WebMCP flags on, and Node.js 22.12 or newer.

```
git clone https://github.com/sudarshan210688/paritywright.git
cd paritywright
npm install
npm run build
npm run dev:backend
```

Then load `extension\dist` in `chrome://extensions` (Developer mode → Load unpacked). Full steps, including the backend `.env`, Playwright and Claude Code: [docs/INSTALLATION.md](docs/INSTALLATION.md).

## Documentation

- [User guide](docs/USER_GUIDE.md): every tab, a walkthrough on the demo page, troubleshooting
- [Installation](docs/INSTALLATION.md): setup on Windows
- [Project README](docs/README.md): features, technology stack, project layout, commands
- [Release notes](docs/RELEASE_NOTES.md)

## License

[MIT](LICENSE) © 2026 Sudarshan Ramanujam
