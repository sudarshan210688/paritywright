import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { createApp } from './app.js';
import { ConfigError, loadConfig } from './config.js';
import { claudeCliVersion, playwrightVersion } from './tools.js';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

try {
  const config = loadConfig(process.env);
  const app = createApp(config, {
    version: pkg.version,
    playwright: () => playwrightVersion(config.WORKSPACE_DIR),
    claudeCli: () => claudeCliVersion(config.CLAUDE_BIN),
  });
  app.listen(config.PORT, '127.0.0.1', () => {
    console.log(`[paritywright] backend listening on http://127.0.0.1:${config.PORT}`);
    console.log(`[paritywright] accepting calls from chrome-extension://${config.EXTENSION_ID}`);
  });
} catch (e) {
  if (e instanceof ConfigError) {
    console.error(e.message);
    process.exit(1);
  }
  throw e;
}
