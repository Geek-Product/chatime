import { and, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from '../db/index';
import { attachments, channelMembers, messageMentions, messages, reactions, users, workspaceMembers } from '../db/schema';
import { attachmentsForMessages, toAttachmentDto } from './attachments';
import { avatarUrl } from './avatar';
import { hub } from './hub';
import { sendPushToUsers } from './push';
import { broadcastToTarget, targetWorkspaceId, type MessageTarget } from './targets';
import { unreadTotal } from './unread';

export const authorColumns = {
  id: users.id,
  username: users.username,
  displayName: users.displayName,
  avatarColor: users.avatarColor,
  avatarAttachmentId: users.avatarAttachmentId,
};

const parent = alias(messages, 'parent');
const parentAuthor = alias(users, 'parent_author');

export type SerializedMessage = Awaited<ReturnType<typeof serializeMessages>>[number];

export async function serializeMessages(ids: string[], viewerId: string) {
  if (ids.length === 0) return [];

  const rows = await db
    .select({
      id: messages.id,
      channelId: messages.channelId,
      directConversationId: messages.directConversationId,
      parentId: messages.parentId,
      content: messages.content,
      editedAt: messages.editedAt,
      deletedAt: messages.deletedAt,
      createdAt: messages.createdAt,
      author: authorColumns,
      parentContent: parent.content,
      parentAuthorName: parentAuthor.displayName,
    })
    .from(messages)
    .innerJoin(users, eq(users.id, messages.userId))
    .leftJoin(parent, eq(parent.id, messages.parentId))
    .leftJoin(parentAuthor, eq(parentAuthor.id, parent.userId))
    .where(inArray(messages.id, ids));

  const reactionRows = await db
    .select({
      messageId: reactions.messageId,
      emoji: reactions.emoji,
      userId: reactions.userId,
      username: users.username,
    })
    .from(reactions)
    .innerJoin(users, eq(users.id, reactions.userId))
    .where(inArray(reactions.messageId, ids));

  const mentionRows = await db
    .select({ messageId: messageMentions.messageId, userId: messageMentions.userId, username: users.username })
    .from(messageMentions)
    .innerJoin(users, eq(users.id, messageMentions.userId))
    .where(inArray(messageMentions.messageId, ids));

  const replyCounts = await db
    .select({ parentId: messages.parentId, count: sql<number>`count(*)::int` })
    .from(messages)
    .where(and(inArray(messages.parentId, ids), isNull(messages.deletedAt)))
    .groupBy(messages.parentId);

  const attachmentRows = await attachmentsForMessages(ids);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => {
    const r = byId.get(id);
    if (!r) return [];
    const rs = reactionRows.filter((x) => x.messageId === id);
    const grouped = new Map<string, { emoji: string; count: number; reactedByMe: boolean; users: string[] }>();
    for (const x of rs) {
      const g = grouped.get(x.emoji) ?? { emoji: x.emoji, count: 0, reactedByMe: false, users: [] };
      g.count++;
      g.users.push(x.username);
      if (x.userId === viewerId) g.reactedByMe = true;
      grouped.set(x.emoji, g);
    }
    const mentions = mentionRows.filter((x) => x.messageId === id).map((x) => x.username);
    return [{
      id: r.id,
      channelId: r.channelId,
      directConversationId: r.directConversationId,
      parentId: r.parentId,
      content: r.deletedAt ? '' : r.content,
      createdAt: r.createdAt.toISOString(),
      editedAt: r.editedAt?.toISOString() ?? null,
      deletedAt: r.deletedAt?.toISOString() ?? null,
      author: (({ avatarAttachmentId, ...author }) => ({ ...author, avatarUrl: avatarUrl(avatarAttachmentId) }))(r.author),
      reactions: [...grouped.values()],
      attachments: r.deletedAt
        ? []
        : attachmentRows.filter((a) => a.messageId === id).map(toAttachmentDto),
      attachmentCount: attachmentRows.filter((a) => a.messageId === id).length,
      mentionUsernames: mentions,
      mentionsMe: mentionRows.some((x) => x.messageId === id && x.userId === viewerId),
      replyCount: replyCounts.find((c) => c.parentId === id)?.count ?? 0,
      parentPreview: r.parentId
        ? { id: r.parentId, authorName: r.parentAuthorName ?? 'someone', content: r.parentContent ?? '' }
        : null,
    }];
  });
}

/**
 * Everything that follows a message insert, shared by the chat route and incoming webhooks:
 * @mentions, the author's read mark, the `message.created` broadcast, mention notifications and push.
 * With `notify` and `silenced` unset the chat behaviour applies (channel: mentioned users only,
 * DM: the other participant).
 */
export async function postMessage(input: {
  target: MessageTarget;
  author: { id: string; displayName: string };
  content: string;
  attachmentIds?: string[];
  parentId?: string | null;
  /** Keep mentions and the `message.created` broadcast, but skip notifications and push. */
  notify?: boolean;
  /** Users who must never be notified, whatever the mentions say (e.g. the webhook's bot). */
  silenced?: string[];
}) {
  const { target, author, content } = input;
  if (target.kind === 'dm' && input.parentId) throw new Error('Direct messages do not support threads');
  const workspaceId = targetWorkspaceId(target);

  const [inserted] = await db.insert(messages).values({
    channelId: target.kind === 'channel' ? target.channel.id : null,
    directConversationId: target.kind === 'dm' ? target.conversationId : null,
    userId: author.id,
    parentId: input.parentId ?? null,
    content,
  }).returning();

  // Resolve @mentions against people who can see the message
  const visibleUsers = target.kind === 'channel'
    ? await db
        .select({ id: users.id, username: users.username })
        .from(users)
        .innerJoin(workspaceMembers, eq(workspaceMembers.userId, users.id))
        .where(eq(workspaceMembers.workspaceId, workspaceId))
    : await db
        .select({ id: users.id, username: users.username })
        .from(users)
        .where(inArray(users.id, target.recipients));

  const silenced = new Set([author.id, ...(input.silenced ?? [])]);
  const mentioned = mentionedUsernames(content, visibleUsers.map((u) => u.username))
    .map((name) => visibleUsers.find((u) => u.username.toLowerCase() === name)!)
    .filter((u) => !silenced.has(u.id));

  if (mentioned.length) {
    await db.insert(messageMentions).values(mentioned.map((u) => ({ messageId: inserted.id, userId: u.id }))).onConflictDoNothing();
  }

  if (input.attachmentIds?.length) {
    await db.update(attachments).set({ messageId: inserted.id }).where(inArray(attachments.id, input.attachmentIds));
  }

  if (target.kind === 'channel') {
    // Author implicitly reads their own message
    const now = new Date();
    await db
      .insert(channelMembers)
      .values({ channelId: target.channel.id, userId: author.id, lastReadAt: now })
      .onConflictDoUpdate({ target: [channelMembers.channelId, channelMembers.userId], set: { lastReadAt: now } });
  }

  // Each recipient needs their own view (reply counts / "mentions me"), so serialize per connection.
  const mentionIds = mentioned.map((u) => u.id);
  // A reply's parent counter is sent as a value, not a delta, so clients cannot double-count it.
  const parentReplyCount = inserted.parentId ? await replyCountOf(inserted.parentId) : undefined;
  broadcastToTarget(target, async (userId) => ({
    type: 'message.created',
    message: { ...(await serializeMessages([inserted.id], userId))[0], mentionUserIds: mentionIds },
    parentReplyCount,
  }));

  if (input.notify === false) return { inserted, mentionIds };

  // Relative links so a push opened over localhost, a LAN IP or an HTTPS tunnel stays on that origin.
  const link = target.kind === 'channel'
    ? `/w/${workspaceId}/c/${target.channel.id}?m=${inserted.id}`
    : `/w/${workspaceId}/d/${target.conversationId}?m=${inserted.id}`;
  // In-app toasts stay mention-only; every member whose unread counter moves also gets push,
  // and the service worker hides it while that device is focused.
  const notifiers = target.kind === 'channel'
    ? mentioned
    : visibleUsers.filter((u) => !silenced.has(u.id));
  const pushAudience = (target.kind === 'channel' ? await channelAudience(target.channel) : visibleUsers)
    .filter((u) => !silenced.has(u.id));

  // One unread lookup per recipient, shared by the notification event and the push badge.
  const countsByUser = new Map<string, { unread: number; mentions: number }>();
  const countsFor = async (userId: string) => {
    let counts = countsByUser.get(userId);
    if (!counts) {
      counts = await unreadTotal(userId, await workspaceIdsOf(userId));
      countsByUser.set(userId, counts);
    }
    return counts;
  };

  const recipientChannel = target.kind === 'channel' ? target.channel.id : null;
  for (const u of notifiers) {
    const counts = await countsFor(u.id);
    hub.sendToUser(u.id, {
      type: 'notification',
      notification: {
        kind: 'mention',
        messageId: inserted.id,
        channelId: recipientChannel,
        conversationId: target.kind === 'dm' ? target.conversationId : null,
        workspaceId,
        channelName: target.kind === 'channel' ? target.channel.name : null,
        authorName: author.displayName,
        snippet: plainSnippet(content),
        at: inserted.createdAt.toISOString(),
        unreadMentions: counts.mentions,
      },
    });
  }
  const mentionSet = new Set(mentionIds);
  // Push goes out after the response: a slow or failing push service must not fail the send.
  void sendPushToUsers(pushAudience.map((u) => u.id), async (userId) => {
    const counts = await countsFor(userId);
    return {
      title: target.kind === 'channel'
        ? mentionSet.has(userId)
          ? `${author.displayName} mentioned you in #${target.channel.name}`
          : `${author.displayName} in #${target.channel.name}`
        : `New message from ${author.displayName}`,
      body: plainSnippet(content),
      url: link,
      tag: target.kind === 'channel' ? `channel-${target.channel.id}` : `dm-${target.conversationId}`,
      badge: counts.unread,
    };
  }).catch(() => {});

  return { inserted, mentionIds };
}

/** Everyone whose unread counter moves: all workspace members for public channels, explicit members for private. */
async function channelAudience(channel: { id: string; workspaceId: string; isPrivate: boolean }) {
  const rows = channel.isPrivate
    ? await db
        .select({ id: users.id })
        .from(users)
        .innerJoin(channelMembers, eq(channelMembers.userId, users.id))
        .where(eq(channelMembers.channelId, channel.id))
    : await db
        .select({ id: users.id })
        .from(users)
        .innerJoin(workspaceMembers, eq(workspaceMembers.userId, users.id))
        .where(eq(workspaceMembers.workspaceId, channel.workspaceId));
  return rows;
}

/** Live count of non-deleted replies under a parent, as shown in the parent's reply counter. */
export async function replyCountOf(parentId: string) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(messages)
    .where(and(eq(messages.parentId, parentId), isNull(messages.deletedAt)));
  return row?.count ?? 0;
}

export async function workspaceIdsOf(userId: string) {
  const rows = await db
    .select({ workspaceId: workspaceMembers.workspaceId })
    .from(workspaceMembers)
    .where(eq(workspaceMembers.userId, userId));
  return rows.map((r) => r.workspaceId);
}

/**
 * Usernames mentioned with @ in the content. Code spans/blocks are skipped so
 * `@decorator` inside code doesn't notify anyone.
 */
export function mentionedUsernames(content: string, memberUsernames: string[]): string[] {
  const prose = content
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`\n]+`/g, ' ');
  const known = new Set(memberUsernames.map((u) => u.toLowerCase()));
  const found = new Set<string>();
  for (const m of prose.matchAll(/(^|[^\w@])@([a-zA-Z0-9_.-]{2,32})/g)) {
    const name = m[2].toLowerCase();
    if (known.has(name)) found.add(name);
  }
  return [...found];
}

/** Plain-text excerpt for notifications/toasts, with formatting markers removed. */
export function plainSnippet(content: string, max = 140) {
  const text = content
    .replace(/```[\s\S]*?```/g, '[code]')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/[*_~]/g, '')
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

export async function latestMessages(channelId: string, limit = 30, before?: string) {
  const rows = await db
    .select({ id: messages.id })
    .from(messages)
    .where(and(
      eq(messages.channelId, channelId),
      isNull(messages.parentId),
      before ? lt(messages.createdAt, sql`${before}::timestamptz`) : undefined,
    ))
    .orderBy(desc(messages.createdAt))
    .limit(limit);
  return rows.map((r) => r.id).reverse();
}

export async function latestDirectMessages(conversationId: string, limit = 30, before?: string) {
  const rows = await db
    .select({ id: messages.id })
    .from(messages)
    .where(and(
      eq(messages.directConversationId, conversationId),
      isNull(messages.parentId),
      before ? lt(messages.createdAt, sql`${before}::timestamptz`) : undefined,
    ))
    .orderBy(desc(messages.createdAt))
    .limit(limit);
  return rows.map((r) => r.id).reverse();
}
