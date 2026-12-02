import { describe, expect, it, vi } from 'vitest';
import { EMOJI_CATEGORIES } from './emoji';
import { setReplyCount } from './replyCounting';

describe('emoji catalogue', () => {
  it('contains categorized emoji entries', () => {
    expect(EMOJI_CATEGORIES.length).toBeGreaterThan(0);
    expect(EMOJI_CATEGORIES.every((category) => category.items.length > 0)).toBe(true);
  });
});

describe('setReplyCount', () => {
  it('updates query cache and visible pending page', () => {
    const setQueriesData = vi.fn();
    const setPending = vi.fn();
    setReplyCount(
      { setQueriesData },
      setPending,
      'parent-1',
      3,
    );

    const queryUpdater = setQueriesData.mock.calls[0][1] as (page: { messages: { id: string; replyCount: number }[]; hasMore: boolean }) => unknown;
    expect(queryUpdater({ messages: [{ id: 'parent-1', replyCount: 0 }], hasMore: false })).toEqual({
      messages: [{ id: 'parent-1', replyCount: 3 }],
      hasMore: false,
    });

    const pendingUpdater = setPending.mock.calls[0][0] as (page: { messages: { id: string; replyCount: number }[]; hasMore: boolean }) => unknown;
    expect(pendingUpdater({ messages: [{ id: 'parent-1', replyCount: 0 }], hasMore: false })).toEqual({
      messages: [{ id: 'parent-1', replyCount: 3 }],
      hasMore: false,
    });
  });
});
