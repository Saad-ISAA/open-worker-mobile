import { normalizeServerUrl, wsUrlFromHttp } from '../url';

describe('normalizeServerUrl', () => {
  it('adds http:// to a bare host and keeps the port', () => {
    expect(normalizeServerUrl('192.168.1.20:8765')).toBe('http://192.168.1.20:8765');
  });

  it('drops paths, queries and trailing slashes', () => {
    expect(normalizeServerUrl(' https://ow.example.ts.net/v1/health?x=1 ')).toBe(
      'https://ow.example.ts.net',
    );
  });

  it('rejects empty input and non-http schemes', () => {
    expect(() => normalizeServerUrl('   ')).toThrow('empty');
    expect(() => normalizeServerUrl('ftp://host')).toThrow('Unsupported scheme');
  });
});

describe('wsUrlFromHttp', () => {
  it('maps http to ws and https to wss', () => {
    expect(wsUrlFromHttp('http://10.0.0.2:8765')).toBe('ws://10.0.0.2:8765');
    expect(wsUrlFromHttp('https://ow.example.ts.net')).toBe('wss://ow.example.ts.net');
  });
});
