import { Hono } from 'hono';
import { handle } from '@netlify/server';
import { db } from '@netlify/database';
import { eq, desc, and, gt } from 'drizzle-orm';
import * as schema from '../../db/schema.ts';

const ADMIN_EMAIL = 'iiniopaa@gmail.com';
const app = new Hono().basePath('/api');

async function hashPassword(password: string) {
  const data = new TextEncoder().encode(password + '_microsvyaz_salt_2026');
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function getCurrentUser(c: any) {
  const auth = c.req.header('Authorization') || '';
  const token = auth.replace('Bearer ', '').trim();
  if (!token) return null;

  const [session] = await db
    .select()
    .from(schema.sessions)
    .where(and(eq(schema.sessions.token, token), gt(schema.sessions.expiresAt, new Date())));
  if (!session) return null;

  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, session.userId));
  if (!user) return null;

  const shouldBeAdmin = user.email.toLowerCase() === ADMIN_EMAIL;
  await db
    .update(schema.users)
    .set({ lastSeen: new Date(), ...(shouldBeAdmin && !user.isAdmin ? { isAdmin: true } : {}) })
    .where(eq(schema.users.id, user.id));

  return { ...user, isAdmin: user.isAdmin || shouldBeAdmin };
}

// Вход или мгновенная регистрация по Email + Логин + Пароль
app.post('/auth/login', async (c) => {
  const { email, username, password, mode } = await c.req.json();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(password || '').trim();
  const cleanUser = String(username || '').trim();

  if (!cleanEmail || !cleanEmail.includes('@')) {
    return c.json({ error: 'Введите нормальный email.' }, 400);
  }
  if (cleanPass.length < 4) {
    return c.json({ error: 'Пароль должен быть минимум 4 символа.' }, 400);
  }

  let [user] = await db.select().from(schema.users).where(eq(schema.users.email, cleanEmail));
  const passHash = await hashPassword(cleanPass);

  // Регистрация нового аккаунта (или первый вход главного админа)
  if (!user) {
    if (mode === 'login' && cleanEmail !== ADMIN_EMAIL) {
      return c.json({ error: 'Аккаунт не найден. Переключитесь на «Регистрация» и укажите логин.' }, 404);
    }
    const finalName = cleanUser || (cleanEmail === ADMIN_EMAIL ? 'Админ' : cleanEmail.split('@')[0]);
    const newUser = {
      id: crypto.randomUUID(),
      email: cleanEmail,
      username: finalName.slice(0, 24),
      passwordHash: passHash,
      isAdmin: cleanEmail === ADMIN_EMAIL,
      isBanned: false,
      lastSeen: new Date(),
      createdAt: new Date(),
    };
    await db.insert(schema.users).values(newUser);
    user = newUser;
  } else {
    if (user.isBanned) {
      return c.json({ error: 'Ваш аккаунт забанен администратором.' }, 403);
    }
    if (user.passwordHash !== passHash) {
      return c.json({ error: 'Неверный пароль.' }, 401);
    }
  }

  const token = crypto.randomUUID() + '-' + crypto.randomUUID();
  await db.insert(schema.sessions).values({
    token,
    userId: user.id,
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  });

  return c.json({ token, user });
});

// Состояние профиля, баннера и списка юзеров
app.get('/state', async (c) => {
  const user = await getCurrentUser(c);
  let [sys] = await db.select().from(schema.systemState).where(eq(schema.systemState.id, 'global'));
  if (!sys) {
    sys = { id: 'global', bannerActive: false, bannerText: '', bannerClosable: true, readOnlyMode: false };
    await db.insert(schema.systemState).values(sys);
  }

  const allUsers = user
    ? await db
        .select({
          id: schema.users.id,
          username: schema.users.username,
          email: schema.users.email,
          isAdmin: schema.users.isAdmin,
          isBanned: schema.users.isBanned,
          lastSeen: schema.users.lastSeen,
        })
        .from(schema.users)
    : [];

  return c.json({ user, system: sys, users: allUsers });
});

// Чтение сообщений
app.get('/rooms/:roomId/messages', async (c) => {
  const roomId = c.req.param('roomId');
  const user = await getCurrentUser(c);

  if (roomId.startsWith('dm:') && (!user || !roomId.includes(user.id))) {
    return c.json({ error: 'Нет доступа к личному чату.' }, 403);
  }

  const rows = await db
    .select()
    .from(schema.messages)
    .where(eq(schema.messages.roomId, roomId))
    .orderBy(desc(schema.messages.createdAt))
    .limit(75);

  return c.json({ messages: rows.reverse() });
});

// Отправка сообщения
app.post('/rooms/:roomId/messages', async (c) => {
  const user = await getCurrentUser(c);
  if (!user) return c.json({ error: 'Войдите в аккаунт, чтобы писать сообщения.' }, 401);
  if (user.isBanned) return c.json({ error: 'Вы забанены.' }, 403);

  const roomId = c.req.param('roomId');
  const [sys] = await db.select().from(schema.systemState).where(eq(schema.systemState.id, 'global'));
  if (sys?.readOnlyMode && !user.isAdmin && !roomId.startsWith('dm:')) {
    return c.json({ error: 'Администратор включил режим тишины.' }, 403);
  }
  if (roomId.startsWith('dm:') && !roomId.includes(user.id)) {
    return c.json({ error: 'Чужой диалог.' }, 403);
  }

  const { id, text } = await c.req.json();
  const cleanText = String(text || '').trim().slice(0, 2000);
  if (!cleanText) return c.json({ error: 'Пустое сообщение.' }, 400);

  const msg = {
    id: id || crypto.randomUUID(),
    roomId,
    userId: user.id,
    author: user.username,
    text: cleanText,
    createdAt: new Date(),
  };

  await db.insert(schema.messages).values(msg);
  return c.json({ message: msg });
});

// Сигналинг для аудио/видео звонков
app.post('/calls/signal', async (c) => {
  const user = await getCurrentUser(c);
  if (!user || user.isBanned) return c.json({ error: 'Требуется авторизация.' }, 401);

  const { roomId, toUserId, type, media, payload } = await c.req.json();
  await db.insert(schema.callSignals).values({
    id: crypto.randomUUID(),
    roomId,
    fromUserId: user.id,
    fromUsername: user.username,
    toUserId,
    type,
    media: media || 'audio',
    payload: JSON.stringify(payload),
    createdAt: new Date(),
  });
  return c.json({ ok: true });
});

app.get('/calls/poll', async (c) => {
  const user = await getCurrentUser(c);
  if (!user) return c.json({ signals: [] });

  const signals = await db
    .select()
    .from(schema.callSignals)
    .where(eq(schema.callSignals.toUserId, user.id))
    .orderBy(schema.callSignals.createdAt);

  if (signals.length) {
    for (const s of signals) {
      await db.delete(schema.callSignals).where(eq(schema.callSignals.id, s.id));
    }
  }
  return c.json({ signals });
});

// Админ-панель
app.post('/admin/action', async (c) => {
  const admin = await getCurrentUser(c);
  if (!admin?.isAdmin) return c.json({ error: 'Доступ только для администратора.' }, 403);

  const body = await c.req.json();
  if (body.action === 'banner') {
    await db
      .update(schema.systemState)
      .set({
        bannerActive: Boolean(body.active),
        bannerText: String(body.text || ''),
        bannerClosable: Boolean(body.closable ?? true),
      })
      .where(eq(schema.systemState.id, 'global'));
  } else if (body.action === 'readonly') {
    await db
      .update(schema.systemState)
      .set({ readOnlyMode: Boolean(body.readOnly) })
      .where(eq(schema.systemState.id, 'global'));
  } else if (body.action === 'ban') {
    if (body.targetEmail === ADMIN_EMAIL) return c.json({ error: 'Нельзя забанить главного админа.' }, 400);
    await db.update(schema.users).set({ isBanned: Boolean(body.ban) }).where(eq(schema.users.id, body.userId));
  } else if (body.action === 'toggleAdmin') {
    if (body.targetEmail === ADMIN_EMAIL) return c.json({ error: 'Нельзя снять права с главного админа.' }, 400);
    await db.update(schema.users).set({ isAdmin: Boolean(body.isAdmin) }).where(eq(schema.users.id, body.userId));
  } else if (body.action === 'clearRoom') {
    await db.delete(schema.messages).where(eq(schema.messages.roomId, body.roomId));
  } else if (body.action === 'deleteMessage') {
    await db.delete(schema.messages).where(eq(schema.messages.id, body.messageId));
  }

  return c.json({ ok: true });
});

export default handle(app);
