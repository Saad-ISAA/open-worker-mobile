import { mayAttachToken } from '../token-policy';

describe('mayAttachToken', () => {
  it('allows https and private networks', () => {
    expect(mayAttachToken({ url: 'https://ow.example.com' })).toBe(true);
    expect(mayAttachToken({ url: 'http://192.168.1.2:8765' })).toBe(true);
    expect(mayAttachToken({ url: 'http://100.70.1.2:8765' })).toBe(true);
  });
  it('needs recorded consent for public http', () => {
    expect(mayAttachToken({ url: 'http://ow.example.com' })).toBe(false);
    expect(mayAttachToken({ url: 'http://ow.example.com', allowInsecure: true })).toBe(true);
  });
});
