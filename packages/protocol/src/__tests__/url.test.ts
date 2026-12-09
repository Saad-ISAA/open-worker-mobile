import { isTailnet, normalizeServerUrl, transportRisk, wsUrlFromHttp } from '../url';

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

describe('transportRisk', () => {
  it.each([
    ['https://ow.example.com', 'secure'],
    ['https://100.70.1.2:8765', 'secure'],
    ['http://192.168.1.10:8765', 'private_network'],
    ['http://10.0.0.5', 'private_network'],
    ['http://172.20.3.4', 'private_network'],
    ['http://127.0.0.1:8765', 'private_network'],
    ['http://localhost:8765', 'private_network'],
    ['http://100.66.235.109:8765', 'private_network'],
    ['http://box.tail1234.ts.net', 'private_network'],
    ['http://my-mac.local:8765', 'private_network'],
    ['http://nas:8765', 'cleartext_public'],
    ['http://[fd7a:115c:a1e0::1]:8765', 'private_network'],
    ['http://[::1]:8765', 'private_network'],
    ['http://ow.example.com', 'cleartext_public'],
    ['http://8.8.8.8', 'cleartext_public'],
    ['http://172.32.0.1', 'cleartext_public'],
    ['http://100.128.0.1', 'cleartext_public'],
    ['http://[2001:db8::1]', 'cleartext_public'],
  ])('%s → %s', (url, risk) => {
    expect(transportRisk(url)).toBe(risk);
  });
});

describe('isTailnet', () => {
  it('recognises Tailscale names and addresses', () => {
    expect(isTailnet('https://box.tail1234.ts.net')).toBe(true);
    expect(isTailnet('http://100.66.235.109:8765')).toBe(true);
    expect(isTailnet('http://[fd7a:115c:a1e0::3b01:ebc1]:8765')).toBe(true);
  });

  it('leaves other addresses alone', () => {
    expect(isTailnet('http://192.168.1.20:8765')).toBe(false);
    expect(isTailnet('http://100.128.0.1')).toBe(false);
    expect(isTailnet('https://example.com')).toBe(false);
    expect(isTailnet('not a url')).toBe(false);
  });
});
