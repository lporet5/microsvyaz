import { rooms } from './rooms.js';

const byId = (id) => document.getElementById(id);
const textNode = (tag, text, className) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
};

const channelList = byId('channels');
const transcript = byId('transcript');
const historyView = byId('history');
const composer = byId('composer');
const messageInput = byId('message');
const statusLine = byId('composer-status');
const defaultStatus = statusLine.innerHTML;
const dialog = byId('dialog');
const dialogBody = byId('dialog-body');
const toast = byId('toast');
const screen = byId('screen');
const mediaTime = new Intl.DateTimeFormat('ru', { hour: '2-digit', minute: '2-digit' });
const mediaDay = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long' });

const drafts = new Map();
const channelButtons = new Map();
const roomIndex = new Map(rooms.map((room, index) => [room.id, index]));
const swatches = ['sage', 'sand', 'rose', 'lilac'];

let currentRoom;
let renderedIds;
let visibleMessages = [];
let pollTimer;
let polling;
let sending = false;
let toastTimer;

let authToken = localStorage.getItem('microsvyaz-token') || '';
let currentUser = null;
let allUsers = [];
let systemState = { bannerActive: false, bannerText: '', bannerClosable: true, readOnlyMode: false };
let dismissedBannerText = '';
let forgotCounter = 0;

let pc = null;
let localStream = null;
let activeCallPeer = null;

function apiFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (authToken) headers['Authorization'] = 'Bearer ' + authToken;
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  return fetch(url, { ...options, headers });
}

function icon(name) {
  const svg = document.createElementNS('http://w3.org', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', '#i-' + name);
  svg.append(use);
  return svg;
}

function injectEnhancedUI() {
  const style = document.createElement('style');
  style.textContent = [
    '.fullscreen-banner { position: fixed; inset: 0; z-index: 9999; background: rgba(24, 24, 20, 0.96); color: #f6f1e5; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 32px; }',
    '.fullscreen-banner h2 { font: 900 clamp(28px, 6vw, 64px)/1.1 var(--display-font); color: #ed683d; margin: 0 0 20px; max-width: 900px; word-break: break-word; }',
    '.fullscreen-banner p { font-size: 18px; max-width: 650px; margin: 0 0 28px; color: #d9cfba; }',
    '.fullscreen-banner button { padding: 12px 24px; background: #ed683d; border: 1px solid #a7472b; border-radius: 8px; color: #211d17; font-weight: 800; }',
    '.dm-section { margin-top: 12px; padding-top: 10px; border-top: 1px solid #3c3e32; overflow-y: auto; max-height: 155px; }',
    '.dm-title { font: 600 9px/1 var(--mono); color: #b4b09e; padding: 0 7px 8px; letter-spacing: .09em; }',
    '.dm-user { display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 8px; border-radius: 6px; border: 1px solid transparent; background: transparent; color: #f5efe0; font-size: 12px; text-align: left; }',
    '.dm-user:hover { background: #303229; }',
    '.dm-user[aria-current="true"] { border-color: #76513c; background: #3b3027; }',
    '.online-dot { width: 7px; height: 7px; border-radius: 50%; background: #686354; flex: none; }',
    '.online-dot.on { background: #8ec06c; box-shadow: 0 0 6px #8ec06c; }',
    '.call-actions { display: flex; gap: 6px; margin-left: auto; }',
    '.call-btn { padding: 6px 10px; border-radius: 6px; border: 1px solid #595b4b; background: #373a2f; color: #f5efe0; font: 600 11px/1 var(--mono); }',
    '.call-btn:hover { background: #ed683d; color: #211d17; border-color: #a84628; }',
    '.call-overlay { position: fixed; right: 20px; top: 20px; z-index: 9990; width: 320px; background: #22241e; color: #f5efe0; border: 2px solid #ed683d; border-radius: 14px; padding: 14px; box-shadow: 0 12px 35px rgba(0,0,0,.6); }',
    '.call-videos { display: grid; gap: 8px; margin: 10px 0; }',
    '.call-videos video { width: 100%; border-radius: 8px; background: #141511; max-height: 180px; object-fit: cover; }',
    '.admin-btn-top { background: #ed683d !important; color: #211d17 !important; border-color: #a84628 !important; font-weight: 800 !important; }',
    '.msg-del { margin-left: 6px; background: transparent; border: 0; color: #ff9c7a; font-size: 11px; padding: 0 4px; }',
    '.admin-list { max-height: 220px; overflow-y: auto; display: grid; gap: 6px; margin-top: 8px; }',
    '.admin-user-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 6px 8px; background: #eadfcb; border-radius: 6px; font-size: 12px; }',
    '.mini-btn { padding: 4px 8px; border-radius: 4px; border: 1px solid #9e8f74; background: #f6f1e5; font-size: 11px; font-weight: 600; }',
    '.mini-btn.danger { background: #e8724c; color: #fff; border-color: #9c3e24; }',
    '.auth-tabs { display: flex; gap: 6px; margin-bottom: 10px; }',
    '.auth-tab { flex: 1; padding: 8px; border-radius: 6px; border: 1px solid #9e8f74; background: #eadfcb; font-weight: 700; font-size: 12px; }',
    '.auth-tab.active { background: #ed683d; color: #211d17; border-color: #a84628; }',
    '.forgot-link { background: none; border: 0; color: #a84628; text-decoration: underline; font-size: 12px; padding: 4px 0; text-align: left; }',
    '.roast-box { padding: 10px; background: #2c251d; color: #f6f1e5; border-radius: 8px; font-size: 13px; border: 1px solid #ed683d; }'
  ].join('\n');
  document.head.append(style);

  const banner = document.createElement('div');
  banner.id = 'global-banner';
  banner.className = 'fullscreen-banner';
  banner.hidden = true;
  const bannerH2 = document.createElement('h2');
  bannerH2.id = 'banner-heading';
  const bannerP = textNode('p', 'Сообщение от администратора эфира');
  const bannerCloseBtn = textNode('button', 'ПОНЯТНО, ЗАКРЫТЬ');
  bannerCloseBtn.type = 'button';
  bannerCloseBtn.id = 'banner-close-btn';
  banner.append(bannerH2, bannerP, bannerCloseBtn);
  document.body.append(banner);
  bannerCloseBtn.addEventListener('click', () => {
    dismissedBannerText = systemState.bannerText;
    banner.hidden = true;
  });

  const callBox = document.createElement('div');
  callBox.id = 'call-overlay';
  callBox.className = 'call-overlay';
  callBox.hidden = true;

  const callHeader = document.createElement('div');
  callHeader.style.cssText = 'display:flex;justify-content:space-between;align-items:center';
  const callTitle = textNode('strong', 'Звонок...');
  callTitle.id = 'call-title';
  callTitle.style.fontSize = '13px';
  const callStatus = textNode('span', 'СОЕДИНЕНИЕ');
  callStatus.id = 'call-status';
  callStatus.style.cssText = 'font:600 10px var(--mono);color:#edab68';
  callHeader.append(callTitle, callStatus);

  const callVideos = document.createElement('div');
  callVideos.className = 'call-videos';
  const remoteVideo = document.createElement('video');
  remoteVideo.id = 'remote-video';
  remoteVideo.autoplay = true;
  remoteVideo.playsInline = true;
  const localVideo = document.createElement('video');
  localVideo.id = 'local-video';
  localVideo.autoplay = true;
  localVideo.playsInline = true;
  localVideo.muted = true;
  localVideo.style.maxHeight = '80px';
  callVideos.append(remoteVideo, localVideo);

  const hangupBtn = textNode('button', 'Сбросить', 'dialog-primary');
  hangupBtn.type = 'button';
  hangupBtn.id = 'hangup-btn';
  hangupBtn.style.cssText = 'width:100%;background:#d94b2b;color:#fff;margin-top:8px';
  hangupBtn.addEventListener('click', () => endCall(true));

  callBox.append(callHeader, callVideos, hangupBtn);
  document.body.append(callBox);

  const sidebar = byId('sidebar');
  const profileBtn = sidebar.querySelector('.profile');
  const dmBlock = document.createElement('div');
  dmBlock.id = 'dm-section';
  dmBlock.className = 'dm-section';
  const dmTitle = textNode('div', 'ЛИЧНЫЕ СООБЩЕНИЯ', 'dm-title');
  const dmList = document.createElement('div');
  dmList.id = 'dm-list';
  dmBlock.append(dmTitle, dmList);
  sidebar.insertBefore(dmBlock, profileBtn);

  const head = document.querySelector('.conversation-head');
  const callControls = document.createElement('div');
  callControls.id = 'call-controls';
  callControls.className = 'call-actions';
  callControls.hidden = true;

  const audioBtn = textNode('button', '📞 Звонок', 'call-btn');
  audioBtn.type = 'button';
  audioBtn.dataset.call = 'audio';
  const videoBtn = textNode('button', '📹 Видео', 'call-btn');
  videoBtn.type = 'button';
  videoBtn.dataset.call = 'video';
  callControls.append(audioBtn, videoBtn);
  head.insertBefore(callControls, byId('room-signal'));

  callControls.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-call]');
    if (!btn || !currentRoom?.peerUser) return;
    startCall(currentRoom.peerUser, btn.dataset.call);
  });

  const topActions = document.querySelector('.topbar-actions');
  const adminBtn = textNode('button', '⚡ АДМИН-ПАНЕЛЬ', 'about-button admin-btn-top');
  adminBtn.type = 'button';
  adminBtn.id = 'admin-open-btn';
  adminBtn.hidden = true;
  adminBtn.addEventListener('click', openAdminDialog);
  topActions.prepend(adminBtn);
}

function paintDigits() {
  const shapes = [
    '4,1 18,1 20,3 18,5 4,5 2,3', '19,5 21,3 23,5 23,15 21,17 19,15',
    '19,20 21,18 23,20 23,30 21,32 19,30', '4,31 18,31 20,33 18,35 4,35 2,33',
    '0,20 2,18 4,20 4,30 2,32 0,30', '0,5 2,3 4,5 4,15 2,17 0,15',
    '4,16 18,16 20,18 18,20 4,20 2,18',
  ];
  const values = [[0, 1, 2, 3, 4, 5], [0, 1, 3, 4, 6], [1, 2, 5, 6], [0, 2, 3, 5, 6]];
  const offsets = new Array(0, 29, 69, 98);
  const svg = document.createElementNS('http://w3.org', 'svg');
svg.setAttribute('viewBox', '0 0 121 36');
svg.setAttribute('aria-hidden', 'true');
svg.setAttribute('fill', 'currentColor');
for (const [index, segments] of values.entries()) {
const meter = document.createElementNS(svg.namespaceURI, 'g');
meter.setAttribute('transform', 'translate(' + offsets[index] + ' 0)');
for (const [segment, points] of shapes.entries()) {
const polygon = document.createElementNS(svg.namespaceURI, 'polygon');
polygon.setAttribute('points', points);
if (!segments.includes(segment)) polygon.setAttribute('data-off', '');
meter.append(polygon);
}
svg.append(meter);
}
byId('digits').replaceChildren(svg);
}
function makeChannels() {
for (const room of rooms) {
const button = textNode('button', '', 'channel');
button.type = 'button';
const tile = textNode('span', '', 'icon-tile ' + room.tone);
tile.append(icon(room.icon));
const info = textNode('span', '', 'channel-info');
info.append(textNode('strong', room.name), textNode('small', room.description));
const arrow = icon('caret');
arrow.classList.add('channel-caret');
button.append(tile, info, arrow);
button.addEventListener('click', () => selectRoom(room));
channelList.append(button);
channelButtons.set(room.id, button);
}
}
function renderDMUsers() {
const dmList = byId('dm-list');
if (!currentUser) {
const note = textNode('div', 'Войдите, чтобы писать в ЛС и звонить');
note.style.cssText = 'padding:4px 7px;font-size:11px;color:#aca792';
dmList.replaceChildren(note);
return;
}
const peers = allUsers.filter((u) => u.id !== currentUser.id && !u.isBanned);
if (!peers.length) {
const note = textNode('div', 'Пока нет других участников');
note.style.cssText = 'padding:4px 7px;font-size:11px;color:#aca792';
dmList.replaceChildren(note);
return;
}
dmList.replaceChildren(
...peers.map((peer) => {
const dmId = 'dm:' + [currentUser.id, peer.id].sort().join(':');
const isOnline = Date.now() - new Date(peer.lastSeen).getTime() < 45000;
const btn = document.createElement('button');
btn.type = 'button';
btn.className = 'dm-user';
if (currentRoom?.id === dmId) btn.setAttribute('aria-current', 'true');
const dot = textNode('span', '', 'online-dot' + (isOnline ? ' on' : ''));
const nameSpan = textNode('span', peer.username);
nameSpan.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
btn.append(dot, nameSpan);
btn.addEventListener('click', () =>
selectRoom({
id: dmId,
name: peer.username,
label: 'ЛИЧНЫЙ КАНАЛ',
tone: 'lavender',
icon: 'wave',
isDM: true,
peerUser: peer,
})
);
return btn;
})
);
}
function updateComposerAccess() {
const canWrite = Boolean(currentUser) && !currentUser.isBanned && (!systemState.readOnlyMode || currentUser.isAdmin || currentRoom?.isDM);
messageInput.disabled = !canWrite;
composer.querySelector('[type="submit"]').disabled = !canWrite;
if (!currentUser) {
messageInput.placeholder = 'Читать можно всем. Войдите через профиль слева, чтобы писать…';
} else if (currentUser.isBanned) {
messageInput.placeholder = 'Ваш аккаунт заблокирован администратором.';
} else if (systemState.readOnlyMode && !currentUser.isAdmin && !currentRoom?.isDM) {
messageInput.placeholder = 'Администратор включил режим тишины в общих чатах.';
} else {
messageInput.placeholder = 'Написать сообщение…';
}
}
function selectRoom(room) {
screen.classList.remove('channels-open');
if (currentRoom?.id === room.id) return;
if (currentRoom) drafts.set(currentRoom.id, messageInput.value);
currentRoom = room;
for (const [id, button] of channelButtons) {
if (id === room.id) button.setAttribute('aria-current', 'true');
else button.removeAttribute('aria-current');
}
renderDMUsers();
byId('room-icon').className = 'icon-tile ' + (room.tone || 'orange');
byId('room-icon').replaceChildren(icon(room.icon || 'wave'));
byId('room-name').textContent = room.name;
byId('room-label').textContent = room.label;
byId('call-controls').hidden = !room.isDM;
const idx = roomIndex.get(room.id);
if (idx !== undefined) {
const angles = [-62, 0, 62];
byId('dial').style.setProperty('--angle', angles[idx] + 'deg');
}
messageInput.value = drafts.get(room.id) || '';
updateComposerAccess();
renderedIds = '';
refresh(true);
}
function messageRow(row) {
const mine = currentUser && row.userId === currentUser.id;
const el = textNode('article', '', 'message' + (mine ? ' mine' : ''));
if (!mine) {
const initial = (Array.from(row.author)[0] || '?').toLocaleUpperCase('ru');
const avatar = textNode('span', initial, 'message-avatar ' + swatches[initial.codePointAt(0) % swatches.length]);
el.append(avatar);
}
const content = textNode('div', '', 'message-content');
const meta = textNode('div', '', 'message-meta');
const clock = textNode('time', mediaTime.format(new Date(row.createdAt)));
meta.append(textNode('strong', mine ? 'Вы' : row.author), clock);
if (currentUser?.isAdmin) {
const delBtn = textNode('button', '✕', 'msg-del');
delBtn.type = 'button';
delBtn.title = 'Удалить сообщение';
delBtn.addEventListener('click', async () => {
await apiFetch('/api/admin/action', {
method: 'POST',
body: JSON.stringify({ action: 'deleteMessage', messageId: row.id }),
});
refresh(true);
});
meta.append(delBtn);
}
content.append(meta, textNode('p', row.text, 'message-bubble'));
el.append(content);
return el;
}
function renderMessages(rows, jump = false) {
const ids = rows.map((r) => r.id).join('|') + (currentUser?.isAdmin ? ':adm' : '');
if (ids === renderedIds && !jump) return;
const nearBottom = transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight < 65;
renderedIds = ids;
visibleMessages = rows;
const fragment = document.createDocumentFragment();
if (!rows.length) {
fragment.append(textNode('div', 'ЭФИР ПУСТ — НАПИШИТЕ ПЕРВЫМ', 'day-marker'));
} else {
let prevDay;
for (const row of rows) {
const d = new Date(row.createdAt);
const day = d.toDateString();
if (day !== prevDay) {
fragment.append(textNode('div', day === new Date().toDateString() ? 'СЕГОДНЯ' : mediaDay.format(d).toUpperCase(), 'day-marker'));
prevDay = day;
}
fragment.append(messageRow(row));
}
}
historyView.replaceChildren(fragment);
if (jump || nearBottom) transcript.scrollTop = transcript.scrollHeight;
}
async function syncState() {
try {
const res = await apiFetch('/api/state', { cache: 'no-store' });
if (!res.ok) return;
const data = await res.json();
currentUser = data.user;
allUsers = data.users || [];
systemState = data.system || systemState;
byId('profile-name').textContent = currentUser ? currentUser.username : 'Войти / Регистрация';
byId('admin-open-btn').hidden = !currentUser?.isAdmin;
const banner = byId('global-banner');
if (systemState.bannerActive && systemState.bannerText && systemState.bannerText !== dismissedBannerText) {
byId('banner-heading').textContent = systemState.bannerText;
byId('banner-close-btn').hidden = !systemState.bannerClosable && !currentUser?.isAdmin;
banner.hidden = false;
} else {
banner.hidden = true;
}
renderDMUsers();
updateComposerAccess();
if (currentUser) {
const sigRes = await apiFetch('/api/calls/poll', { cache: 'no-store' });
if (sigRes.ok) {
const { signals } = await sigRes.json();
for (const sig of signals) await handleIncomingSignal(sig);
}
}
} catch {}
}
async function refresh(restart = false) {
if (polling && !restart) return;
polling?.abort();
clearTimeout(pollTimer);
const controller = new AbortController();
polling = controller;
const room = currentRoom;
try {
await syncState();
const response = await apiFetch('/api/rooms/' + encodeURIComponent(room.id) + '/messages', {
signal: controller.signal,
cache: 'no-store',
});
if (!response.ok) throw new Error();
const data = await response.json();
if (polling !== controller || currentRoom.id !== room.id) return;
byId('room-signal').dataset.state = 'connected';
byId('signal-text').textContent = room.isDM ? 'ЛИЧНЫЙ ЭФИР' : 'ОТКРЫТЫЙ КАНАЛ';
renderMessages(data.messages, restart);
} catch {
if (polling === controller) {
byId('room-signal').dataset.state = 'offline';
byId('signal-text').textContent = 'НЕТ СВЯЗИ';
}
} finally {
if (polling === controller) {
polling = null;
pollTimer = setTimeout(() => refresh(false), 3000);
}
}
}
async function sendMessage(event) {
event.preventDefault();
if (!currentUser) return openAuthDialog();
const text = messageInput.value.trim();
if (!text || sending) return;
sending = true;
statusLine.textContent = 'Передаём сигнал…';
try {
const res = await apiFetch('/api/rooms/' + encodeURIComponent(currentRoom.id) + '/messages', {
method: 'POST',
body: JSON.stringify({ id: crypto.randomUUID(), text }),
});
const result = await res.json();
if (!res.ok) throw new Error(result.error || 'Ошибка отправки');
messageInput.value = '';
drafts.set(currentRoom.id, '');
statusLine.innerHTML = defaultStatus;
renderMessages([...visibleMessages, result.message], true);
} catch (err) {
statusLine.textContent = err.message;
} finally {
sending = false;
}
}
function openAuthDialog() {
byId('dialog-title').textContent = currentUser ? 'Твой аккаунт' : 'Вход / Регистрация';
dialogBody.replaceChildren();
if (currentUser) {
const p1 = textNode('p', 'Вы вошли как ' + currentUser.username + ' (' + currentUser.email + ')');
const p2 = textNode('p', currentUser.isAdmin ? 'Статус: Администратор эфира' : 'Статус: Участник', 'dialog-note');
const outBtn = textNode('button', 'Выйти из аккаунта', 'dialog-primary');
outBtn.type = 'button';
outBtn.style.cssText = 'width:100%;margin-top:12px';
outBtn.addEventListener('click', () => {
authToken = '';
currentUser = null;
localStorage.removeItem('microsvyaz-token');
dialog.close();
refresh(true);
});
dialogBody.append(p1, p2, outBtn);
dialog.showModal();
return;
}
let authMode = 'login';
const tabs = textNode('div', '', 'auth-tabs');
const tabLogin = textNode('button', 'Вход', 'auth-tab active');
tabLogin.type = 'button';
const tabReg = textNode('button', 'Регистрация', 'auth-tab');
tabReg.type = 'button';
tabs.append(tabLogin, tabReg);
const form = document.createElement('form');
form.className = 'dialog-form';
const emailInput = document.createElement('input');
emailInput.type = 'email';
emailInput.required = true;
emailInput.placeholder = 'name@example.com';
const userBox = document.createElement('div');
userBox.hidden = true;
const userInput = document.createElement('input');
userInput.type = 'text';
userInput.placeholder = 'Придумайте ник';
userBox.append(textNode('label', 'Логин (позывной в чате)'), userInput);
const passInput = document.createElement('input');
passInput.type = 'password';
passInput.required = true;
passInput.placeholder = 'Минимум 4 символа';
const forgotBtn = textNode('button', 'Забыл пароль?', 'forgot-link');
forgotBtn.type = 'button';
const roastBox = textNode('div', '', 'roast-box');
roastBox.hidden = true;
const submitBtn = textNode('button', 'Войти', 'dialog-primary');
submitBtn.type = 'submit';
form.append(
textNode('label', 'Электронная почта (Email)'),
emailInput,
userBox,
textNode('label', 'Пароль'),
passInput,
forgotBtn,
roastBox,
submitBtn
);
dialogBody.append(tabs, form);
dialog.showModal();
const switchMode = (mode) => {
authMode = mode;
tabLogin.classList.toggle('active', mode === 'login');
tabReg.classList.toggle('active', mode === 'register');
const isReg = mode === 'register';
userBox.hidden = !isReg;
userInput.required = isReg;
submitBtn.textContent = isReg ? 'Зарегистрироваться' : 'Войти';
};
tabLogin.addEventListener('click', () => switchMode('login'));
tabReg.addEventListener('click', () => switchMode('register'));
forgotBtn.addEventListener('click', () => {
forgotCounter++;
roastBox.hidden = false;
roastBox.textContent =
forgotCounter === 1
? 'Поздравляю, вы официально долбоёб! Восстановления пароля тут нет — вспоминайте или регайте новый аккаунт.'
: 'Поздравляю, вы долбоёб уже ' + forgotCounter + ' раз(а)! Пароль всё ещё не восстанавливается.';
});
form.addEventListener('submit', async (e) => {
e.preventDefault();
const res = await apiFetch('/api/auth/login', {
method: 'POST',
body: JSON.stringify({
email: emailInput.value.trim(),
username: userInput.value.trim(),
password: passInput.value.trim(),
mode: authMode,
}),
});
const data = await res.json();
if (!res.ok) return showToast(data.error || 'Ошибка входа');
authToken = data.token;
localStorage.setItem('microsvyaz-token', authToken);
dialog.close();
showToast('Добро пожаловать, ' + data.user.username + '!');
refresh(true);
});
}
function openAdminDialog() {
if (!currentUser?.isAdmin) return;
byId('dialog-title').textContent = 'Панель администратора';
dialogBody.replaceChildren();
const wrap = textNode('div', '', 'dialog-form');
const bannerInput = document.createElement('input');
bannerInput.type = 'text';
bannerInput.value = systemState.bannerText;
bannerInput.placeholder = 'Текст на весь экран...';
const closeLabel = document.createElement('label');
closeLabel.style.cssText = 'display:flex;align-items:center;gap:8px;font-size:12px';
const closeCheck = document.createElement('input');
closeCheck.type = 'checkbox';
closeCheck.checked = systemState.bannerClosable;
closeCheck.style.width = 'auto';
closeLabel.append(closeCheck, document.createTextNode('Разрешить пользователям закрывать баннер'));
const bannerBtns = document.createElement('div');
bannerBtns.style.cssText = 'display:flex;gap:8px';
const btnOn = textNode('button', 'Включить баннер', 'dialog-primary');
btnOn.type = 'button';
btnOn.style.flex = '1';
const btnOff = textNode('button', 'Выключить', 'mini-btn');
btnOff.type = 'button';
btnOff.style.flex = '1';
bannerBtns.append(btnOn, btnOff);
const modBtns = document.createElement('div');
modBtns.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap';
const btnRo = textNode('button', systemState.readOnlyMode ? '🔊 Выключить режим тишины' : '🔇 Режим тишины', 'mini-btn');
btnRo.type = 'button';
const btnClear = textNode('button', '🧹 Очистить текущий чат', 'mini-btn danger');
btnClear.type = 'button';
modBtns.append(btnRo, btnClear);
const usersList = textNode('div', '', 'admin-list');
for (const u of allUsers) {
const row = textNode('div', '', 'admin-user-row');
const info = document.createElement('span');
info.style.cssText = 'overflow:hidden;text-overflow:ellipsis';
info.append(textNode('strong', u.username), document.createElement('br'), textNode('small', u.email));
const actions = document.createElement('div');
actions.style.cssText = 'display:flex;gap:4px';
const roleBtn = textNode('button', u.isAdmin ? 'Снять адм.' : 'Дать адм.', 'mini-btn');
roleBtn.type = 'button';
const banBtn = textNode('button', u.isBanned ? 'Разбан' : 'Бан', 'mini-btn danger');
banBtn.type = 'button';
banBtn.addEventListener('click', async () => {
await apiFetch('/api/admin/action', {
method: 'POST',
body: JSON.stringify({ action: 'ban', userId: u.id, targetEmail: u.email, ban: !u.isBanned }),
});
await syncState();
openAdminDialog();
});
roleBtn.addEventListener('click', async () => {
await apiFetch('/api/admin/action', {
method: 'POST',
body: JSON.stringify({ action: 'toggleAdmin', userId: u.id, targetEmail: u.email, isAdmin: !u.isAdmin }),
});
await syncState();
openAdminDialog();
});
actions.append(roleBtn, banBtn);
row.append(info, actions);
usersList.append(row);
}
wrap.append(
textNode('label', 'Полноэкранный баннер для всех'),
bannerInput,
closeLabel,
bannerBtns,
modBtns,
textNode('label', 'Пользователи (' + allUsers.length + ')'),
usersList
);
dialogBody.append(wrap);
dialog.showModal();
btnOn.addEventListener('click', async () => {
await apiFetch('/api/admin/action', {
method: 'POST',
body: JSON.stringify({
action: 'banner',
active: true,
text: bannerInput.value.trim(),
closable: closeCheck.checked,
}),
});
dismissedBannerText = '';
showToast('Баннер включён для всех!');
syncState();
});
btnOff.addEventListener('click', async () => {
await apiFetch('/api/admin/action', {
method: 'POST',
body: JSON.stringify({ action: 'banner', active: false, text: '' }),
});
showToast('Баннер снят.');
syncState();
});
btnRo.addEventListener('click', async () => {
await apiFetch('/api/admin/action', {
method: 'POST',
body: JSON.stringify({ action: 'readonly', readOnly: !systemState.readOnlyMode }),
});
dialog.close();
syncState();
});
btnClear.addEventListener('click', async () => {
await apiFetch('/api/admin/action', {
method: 'POST',
body: JSON.stringify({ action: 'clearRoom', roomId: currentRoom.id }),
});
dialog.close();
refresh(true);
});
}
async function setupPeerConnection(peerUser, media) {
activeCallPeer = peerUser;
byId('call-overlay').hidden = false;
byId('call-title').textContent = (media === 'video' ? 'Видеозвонок: ' : 'Звонок: ') + peerUser.username;
byId('local-video').hidden = media !== 'video';
localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: media === 'video' });
byId('local-video').srcObject = localStream;
pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:google.com' }] });
localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));
pc.ontrack = (e) => {
byId('remote-video').srcObject = e.streams[0];
byId('call-status').textContent = 'В ЭФИРЕ';
};
pc.onicecandidate = (e) => {
if (e.candidate) {
apiFetch('/api/calls/signal', {
method: 'POST',
body: JSON.stringify({
roomId: currentRoom.id,
toUserId: peerUser.id,
type: 'ice',
media,
payload: e.candidate,
}),
});
}
};
}
async function startCall(peerUser, media) {
try {
await setupPeerConnection(peerUser, media);
const offer = await pc.createOffer();
await pc.setLocalDescription(offer);
await apiFetch('/api/calls/signal', {
method: 'POST',
body: JSON.stringify({
roomId: currentRoom.id,
toUserId: peerUser.id,
type: 'offer',
media,
payload: offer,
}),
});
} catch {
showToast('Нет доступа к микрофону или камере.');
endCall(false);
}
}
async function handleIncomingSignal(sig) {
const payload = JSON.parse(sig.payload);
if (sig.type === 'offer') {
const label = sig.media === 'video' ? 'видео' : 'голосовой';
if (!confirm('Входящий ' + label + ' звонок от ' + sig.fromUsername + '. Ответить?')) {
return apiFetch('/api/calls/signal', {
method: 'POST',
body: JSON.stringify({ roomId: sig.roomId, toUserId: sig.fromUserId, type: 'hangup', payload: {} }),
});
}
await setupPeerConnection({ id: sig.fromUserId, username: sig.fromUsername }, sig.media);
await pc.setRemoteDescription(new RTCSessionDescription(payload));
const answer = await pc.createAnswer();
await pc.setLocalDescription(answer);
await apiFetch('/api/calls/signal', {
method: 'POST',
body: JSON.stringify({
roomId: sig.roomId,
toUserId: sig.fromUserId,
type: 'answer',
media: sig.media,
payload: answer,
}),
});
} else if (sig.type === 'answer' && pc) {
await pc.setRemoteDescription(new RTCSessionDescription(payload));
byId('call-status').textContent = 'В ЭФИРЕ';
} else if (sig.type === 'ice' && pc) {
await pc.addIceCandidate(new RTCIceCandidate(payload));
} else if (sig.type === 'hangup') {
showToast('Собеседник завершил звонок.');
endCall(false);
}
}
function endCall(notifyPeer) {
if (notifyPeer && activeCallPeer) {
apiFetch('/api/calls/signal', {
method: 'POST',
body: JSON.stringify({ roomId: currentRoom.id, toUserId: activeCallPeer.id, type: 'hangup', payload: {} }),
});
}
pc?.close();
pc = null;
localStream?.getTracks().forEach((t) => t.stop());
localStream = null;
activeCallPeer = null;
byId('call-overlay').hidden = true;
}
function showToast(message) {
toast.hidden = false;
toast.textContent = message;
clearTimeout(toastTimer);
toastTimer = setTimeout(() => { toast.hidden = true; }, 3500);
}
document.addEventListener('click', (event) => {
const button = event.target.closest('[data-action]');
const action = button?.dataset.action;
if (action === 'channels') screen.classList.toggle('channels-open');
else if (action === 'next') selectRoom(rooms[((roomIndex.get(currentRoom.id) ?? -1) + 1) % rooms.length]);
else if (action === 'start') {
if (messageInput.value.trim()) composer.requestSubmit();
else messageInput.focus();
} else if (action === 'close') dialog.close();
else if (action === 'profile') openAuthDialog();
else if (action === 'help' || action === 'share') {
byId('dialog-title').textContent = action === 'help' ? 'Инструкция' : 'Ссылка';
dialogBody.replaceChildren(byId(action + '-content').content.cloneNode(true));
dialog.showModal();
}
});
composer.addEventListener('submit', sendMessage);
messageInput.addEventListener('keydown', (e) => {
if (e.key === 'Enter' && !e.shiftKey) {
e.preventDefault();
composer.requestSubmit();
}
});
injectEnhancedUI();
paintDigits();
makeChannels();
selectRoom(rooms.at(0));