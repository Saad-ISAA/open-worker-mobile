import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import EditServerScreen from '@/app/connect/edit';

const mockReplace = jest.fn();
const mockDismissAll = jest.fn();
let mockParams: Record<string, string> = {};

jest.mock('expo-router', () => ({
  router: { replace: (...a: unknown[]) => mockReplace(...a), dismissAll: () => mockDismissAll() },
  useLocalSearchParams: () => mockParams,
  Stack: { Screen: () => null },
}));

const mockAdd = jest.fn(async () => ({ id: 's1' }));
jest.mock('@/features/servers/storage', () => ({
  serverStore: {
    add: (...a: unknown[]) => mockAdd(...(a as [])),
    update: jest.fn(),
    setActive: jest.fn(),
    getToken: jest.fn(async () => null),
  },
}));
jest.mock('@/features/servers/use-servers', () => ({
  useServers: () => ({ servers: [], activeId: null, loaded: true }),
}));
jest.mock('@/features/servers/active-server', () => ({
  useActiveServer: () => ({ status: 'none' }),
}));
jest.mock('@/features/servers/native-socket', () => ({
  nativeSocketFactory: () => {
    const ws = {
      readyState: 0,
      send() {},
      close() {},
      onopen: null as null | (() => void),
      onmessage: null,
      onclose: null,
      onerror: null,
    };
    setTimeout(() => ws.onopen?.(), 0);
    return ws;
  },
}));

const TOKEN = 'b'.repeat(64);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function mockServer() {
  const calls: { url: string; token?: string }[] = [];
  global.fetch = jest.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const token = (init.headers as Record<string, string>)['X-OpenWorker-Token'];
    calls.push({ url, token: token || undefined });
    const ok = token === TOKEN;
    if (url.endsWith('/v1/health'))
      return json(ok ? { status: 'ok', model: 'm' } : { status: 'ok' });
    if (url.endsWith('/v1/capabilities')) return ok ? json({ mode: 'desktop' }) : json({}, 401);
    if (url.endsWith('/v1/settings')) return ok ? json({ any_model_ready: true }) : json({}, 401);
    return json({}, 404);
  }) as unknown as typeof fetch;
  return calls;
}

beforeEach(() => {
  mockParams = {};
  jest.clearAllMocks();
});

describe('Add server', () => {
  it('tests, saves and opens Sessions for a working server', async () => {
    mockServer();
    await render(<EditServerScreen />);
    await fireEvent.changeText(screen.getByLabelText('Server address'), '192.168.1.20:8765');
    await fireEvent.changeText(screen.getByLabelText('Access token'), TOKEN);
    await fireEvent.press(screen.getByText('Test and save'));

    await waitFor(() => expect(mockAdd).toHaveBeenCalled());
    expect(mockAdd).toHaveBeenCalledWith({
      name: '',
      url: 'http://192.168.1.20:8765',
      token: TOKEN,
      allowInsecure: false,
    });
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/sessions'));
  });

  it('shows which half is wrong for a rejected token, and saves nothing', async () => {
    mockServer();
    await render(<EditServerScreen />);
    await fireEvent.changeText(screen.getByLabelText('Server address'), 'https://ow.example.com');
    await fireEvent.changeText(screen.getByLabelText('Access token'), 'wrong');
    await fireEvent.press(screen.getByText('Test and save'));

    expect(await screen.findByText('The server rejected this token')).toBeTruthy();
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it('warns about public http and asks before sending the token', async () => {
    const calls = mockServer();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await render(<EditServerScreen />);
    await fireEvent.changeText(screen.getByLabelText('Server address'), 'http://ow.example.com');
    await fireEvent.changeText(screen.getByLabelText('Access token'), TOKEN);

    expect(screen.getByText('Not encrypted')).toBeTruthy();
    await fireEvent.press(screen.getByText('Test and save'));
    expect(alert).toHaveBeenCalledWith(
      'Send the token unencrypted?',
      expect.any(String),
      expect.any(Array),
    );
    expect(calls).toHaveLength(0);
    alert.mockRestore();
  });

  it('does not warn for a LAN or Tailscale address', async () => {
    await render(<EditServerScreen />);
    await fireEvent.changeText(screen.getByLabelText('Server address'), 'http://100.66.1.2:8765');
    expect(screen.queryByText('Not encrypted')).toBeNull();
  });

  it('prefills only the address from a link, never the token, and says so', async () => {
    mockParams = { url: 'https://ow.example.com', token: 'from-link' };
    await render(<EditServerScreen />);
    expect(screen.getByDisplayValue('https://ow.example.com')).toBeTruthy();
    expect(screen.queryByDisplayValue('from-link')).toBeNull();
    expect(screen.getByText('Opened from a link')).toBeTruthy();
    expect(mockAdd).not.toHaveBeenCalled();
  });
});
