import { existsSync } from 'node:fs';
import { run } from 'react-snap';
import pkg from '../package.json' with { type: 'json' };

// Apple Silicon 上，react-snap 自带的旧版 x86 Chromium 渲染长文容易超过 30 秒。
// 优先服从显式配置；其他平台和没安装 Chrome 的机器沿用 Puppeteer 默认选择。
const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const preferNative = process.platform === 'darwin' && process.arch === 'arm64' && existsSync(macChrome);
const executable = process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_PATH
  || (preferNative ? macChrome : undefined);

await run({ publicPath: '/', ...pkg.reactSnap, puppeteerExecutablePath: executable });
