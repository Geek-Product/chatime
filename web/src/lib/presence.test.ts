import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  onlineUsers,
  replaceOnlineUsers,
  resetPresence,
  setOnlineUser,
  subscribePresence,
} from './presence';

afterEach(() => resetPresence());

describe('presence store', () => {
  it('tracks online users and notifies only on changes', () => {
    const listener = vi.fn();
    const unsubscribe = subscribePresence(listener);

    setOnlineUser('u1', true);
    setOnlineUser('u1', true);
    setOnlineUser('u1', false);

    expect([...onlineUsers()]).toEqual([]);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it('replaces snapshot and supports unsubscribe', () => {
    const listener = vi.fn();
    const unsubscribe = subscribePresence(listener);
    replaceOnlineUsers(['u1', 'u2']);
    expect([...onlineUsers()]).toEqual(['u1', 'u2']);
    replaceOnlineUsers(['u1', 'u2']);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    resetPresence();
    expect([...onlineUsers()]).toEqual([]);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
