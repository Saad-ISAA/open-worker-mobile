import { screenshotUri, setupHint } from '../api';

describe('screenshotUri', () => {
  it('accepts image data URLs only', () => {
    expect(screenshotUri({ screenshot_data_url: 'data:image/png;base64,AAAA' })).toBe(
      'data:image/png;base64,AAAA',
    );
    expect(screenshotUri({ screenshot_data_url: 'https://evil.example/x.png' })).toBeNull();
    expect(screenshotUri({ screenshot_data_url: 'data:text/html;base64,AAAA' })).toBeNull();
    expect(screenshotUri({ screenshot_data_url: '' })).toBeNull();
    expect(screenshotUri(undefined)).toBeNull();
  });
});

describe('setupHint', () => {
  it('explains a missing display', () => {
    expect(
      setupHint({
        error: 'Interactive browser automation requires Playwright.',
        details: 'Missing X server or $DISPLAY',
      }),
    ).toMatch(/Xvfb/);
  });

  it('explains missing Playwright', () => {
    expect(
      setupHint({
        error: 'Interactive browser automation requires Playwright.',
        details: 'No module',
      }),
    ).toMatch(/pip install playwright/);
  });

  it('stays quiet for other errors', () => {
    expect(setupHint({ error: 'No page is open.' })).toBeNull();
    expect(setupHint(undefined)).toBeNull();
  });
});
