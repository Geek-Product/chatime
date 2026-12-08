import { describe, expect, it, vi } from 'vitest';
import { syncAppBadge } from './badge';

describe('syncAppBadge', () => {
  it('sets badge for positive count and clears it for zero', () => {
    const setAppBadge = vi.fn(() => Promise.resolve());
    const clearAppBadge = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { setAppBadge, clearAppBadge });

    syncAppBadge(4);
    syncAppBadge(0);

    expect(setAppBadge).toHaveBeenCalledWith(4);
    expect(clearAppBadge).toHaveBeenCalledOnce();
  });
});
