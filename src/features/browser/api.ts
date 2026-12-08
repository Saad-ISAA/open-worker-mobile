import type { OpenWorkerClient } from '@openworker-mobile/protocol';

/** The server's agent browser, as GET /v1/browser/state reports it (controls[] ignored). */
export interface BrowserState {
  open: boolean;
  url: string;
  title: string;
  status: string;
  last_action?: string;
  last_result?: string;
  last_error?: string;
  /** A PNG data URL; empty until the first screenshot. */
  screenshot_data_url?: string;
  updated_at?: string;
}

/** A failed action: the server answers 200 with {error, details}. */
export interface BrowserError {
  error: string;
  details?: string;
}

export function getBrowserState(client: OpenWorkerClient): Promise<BrowserState> {
  return client.get<BrowserState>('/v1/browser/state');
}

export function takeScreenshot(
  client: OpenWorkerClient,
): Promise<Partial<BrowserState> & Partial<BrowserError>> {
  return client.post('/v1/browser/screenshot', {});
}

export function closeBrowser(
  client: OpenWorkerClient,
): Promise<{ ok?: boolean } & Partial<BrowserError>> {
  return client.post('/v1/browser/close', {});
}

/** Only image data URLs are shown; anything else is ignored. */
export function screenshotUri(
  state: Pick<BrowserState, 'screenshot_data_url'> | undefined,
): string | null {
  const u = state?.screenshot_data_url ?? '';
  return /^data:image\/(png|jpeg|webp);base64,/.test(u) ? u : null;
}

/**
 * Advice for a server whose browser can't start. Chromium starts with a window, so a server
 * without a display fails even with Playwright installed.
 */
export function setupHint(err: Partial<BrowserError> | undefined): string | null {
  if (!err?.error) return null;
  const text = `${err.error} ${err.details ?? ''}`;
  if (/X server|DISPLAY|xvfb/i.test(text))
    return 'The server has Playwright but no display for the browser. Run it with a virtual display such as Xvfb.';
  if (/Playwright/i.test(text))
    return 'The server needs Playwright and Chromium for the browser tools: pip install playwright, then python -m playwright install chromium.';
  return null;
}
