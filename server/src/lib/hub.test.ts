import { afterEach, describe, expect, it, vi } from 'vitest';
import { hub, type ServerEvent } from './hub';

type FakeSocket = {
  OPEN: number;
  readyState: number;
  send: ReturnType<typeof vi.fn>;
  ping: ReturnType<typeof vi.fn>;
  terminate: ReturnType<typeof vi.fn>;
};

const socket = (): FakeSocket => ({
  OPEN: 1,
  readyState: 1,
  send: vi.fn(),
  ping: vi.fn(),
  terminate: vi.fn(),
});

describe('hub', () => {
  const clients: Array<{ userId: string; client: ReturnType<typeof hub.add> }> = [];

  afterEach(() => {
    for (const { userId, client } of clients) hub.remove(userId, client);
    clients.length = 0;
  });

  it('tracks users and notifies presence on first/last connection', () => {
    const listener = vi.fn();
    const removeListener = hub.onPresenceChange(listener);
    const first = hub.add('hub-user-1', socket() as never, ['workspace-1']);
    clients.push({ userId: 'hub-user-1', client: first });
    const second = hub.add('hub-user-1', socket() as never, ['workspace-1']);
    clients.push({ userId: 'hub-user-1', client: second });

    expect(hub.isOnline('hub-user-1')).toBe(true);
    expect(hub.onlineUsers()).toContain('hub-user-1');
    expect(listener).toHaveBeenCalledWith('hub-user-1', true);

    hub.remove('hub-user-1', first);
    expect(hub.isOnline('hub-user-1')).toBe(true);
    hub.remove('hub-user-1', second);
    expect(listener).toHaveBeenCalledWith('hub-user-1', false);
  });

  it('broadcasts static events only to matching workspaces', () => {
    const one = socket();
    const two = socket();
    clients.push({ userId: 'hub-user-2', client: hub.add('hub-user-2', one as never, ['workspace-1']) });
    clients.push({ userId: 'hub-user-3', client: hub.add('hub-user-3', two as never, ['workspace-2']) });
    const event: ServerEvent = { type: 'pong' };

    hub.broadcastToWorkspace('workspace-1', event);

    expect(one.send).toHaveBeenCalledWith(JSON.stringify(event));
    expect(two.send).not.toHaveBeenCalled();
  });

  it('sends user events and handles ping lifecycle', () => {
    const target = socket();
    clients.push({ userId: 'hub-user-4', client: hub.add('hub-user-4', target as never, []) });
    const event: ServerEvent = { type: 'pong' };

    hub.sendToUser('hub-user-4', event);
    hub.pingAll();
    expect(target.send).toHaveBeenCalledWith(JSON.stringify(event));
    expect(target.ping).toHaveBeenCalledOnce();

    hub.pingAll();
    expect(target.terminate).toHaveBeenCalledOnce();
  });
});
