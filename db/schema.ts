import { pgTable, text, timestamp, boolean } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  username: text('username').notNull(),
  passwordHash: text('password_hash').notNull(),
  isAdmin: boolean('is_admin').notNull().default(false),
  isBanned: boolean('is_banned').notNull().default(false),
  lastSeen: timestamp('last_seen').notNull().defaultNow(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const sessions = pgTable('sessions', {
  token: text('token').primaryKey(),
  userId: text('user_id').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
});

export const messages = pgTable('messages', {
  id: text('id').primaryKey(),
  roomId: text('room_id').notNull(),
  userId: text('user_id').notNull(),
  author: text('author').notNull(),
  text: text('text').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const systemState = pgTable('system_state', {
  id: text('id').primaryKey(),
  bannerActive: boolean('banner_active').notNull().default(false),
  bannerText: text('banner_text').notNull().default(''),
  bannerClosable: boolean('banner_closable').notNull().default(true),
  readOnlyMode: boolean('read_only_mode').notNull().default(false),
});

export const callSignals = pgTable('call_signals', {
  id: text('id').primaryKey(),
  roomId: text('room_id').notNull(),
  fromUserId: text('from_user_id').notNull(),
  fromUsername: text('from_username').notNull(),
  toUserId: text('to_user_id').notNull(),
  type: text('type').notNull(),
  media: text('media').notNull().default('audio'),
  payload: text('payload').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});
