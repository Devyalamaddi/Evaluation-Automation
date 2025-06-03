// Launches Playwright Chromium with fallback to local Chrome executable paths when needed.
import fs from 'node:fs';
import { Browser, chromium } from 'playwright';

const WINDOWS_CHROME_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];

const LINUX_CHROME_PATHS = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];

export async function launchChromiumBrowser(headless: boolean): Promise<Browser> {
  const baseArgs = ['--no-sandbox', '--disable-dev-shm-usage'];

  try {
    return await chromium.launch({
      headless,
      args: baseArgs,
    });
  } catch (primaryErr) {
    try {
      return await chromium.launch({
        headless,
        channel: 'chrome',
        args: baseArgs,
      });
    } catch {
      const candidates = process.platform === 'win32' ? WINDOWS_CHROME_PATHS : LINUX_CHROME_PATHS;
      for (const executablePath of candidates) {
        if (fs.existsSync(executablePath)) {
          return await chromium.launch({
            headless,
            executablePath,
            args: baseArgs,
          });
        }
      }
      throw primaryErr;
    }
  }
}
