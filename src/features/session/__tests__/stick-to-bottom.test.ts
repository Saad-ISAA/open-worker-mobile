import { isNearBottom, NEAR_BOTTOM } from '../stick-to-bottom';

describe('isNearBottom', () => {
  it('is true at the end and just above it', () => {
    expect(isNearBottom({ contentHeight: 2000, offsetY: 1200, viewportHeight: 800 })).toBe(true);
    expect(
      isNearBottom({ contentHeight: 2000, offsetY: 1200 - NEAR_BOTTOM, viewportHeight: 800 }),
    ).toBe(true);
  });

  it('is false when reading further up', () => {
    expect(isNearBottom({ contentHeight: 2000, offsetY: 600, viewportHeight: 800 })).toBe(false);
  });

  it('is true when everything fits on screen', () => {
    expect(isNearBottom({ contentHeight: 300, offsetY: 0, viewportHeight: 800 })).toBe(true);
  });
});
