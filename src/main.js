'use strict';

const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, shell, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { WHOLES, membersOf, dropRepeats, REGIONS, REGION_GROUPS, DEFAULT_REGIONS, TOWNS, detectTown, SOURCES, fetchAll, fetchDeadline, matchesKeywords, sleep, isExpired } = require('./scraper');

const APP_NAME = '강사 공고 알림';
const DEFAULT_SETTINGS = {
  keywords: ['강사', '지도자', '실버', '시니어', '어르신'],
  intervalHours: 3,
  autoStart: true,
  regions: DEFAULT_REGIONS,
};

let win = null;
let tray = null;
let quitting = false;
let checking = false;
let data = null;
const ICON = path.join(__dirname, '..', 'build', 'icon.png');

// ---------- 저장 ----------
const dataFile = () => path.join(app.getPath('userData'), 'data.json');

function loadData() {
  try {
    const d = JSON.parse(fs.readFileSync(dataFile(), 'utf8'));
    d.settings = { ...DEFAULT_SETTINGS, ...(d.settings || {}) };
    d.items = d.items || {};
    d.warnings = d.warnings || [];
    d.deleted = d.deleted || {};
    return d;
  } catch {
    return { settings: { ...DEFAULT_SETTINGS }, items: {}, deleted: {}, lastCheck: null, warnings: [], initialized: false };
  }
}

function saveData() {
  const f = dataFile();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f + '.tmp', JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(f + '.tmp', f);
}

// 내가 고른 지역의 출처만 읽고, 보여 주고, 알림
const cleanRegions = (list) => [...new Set(Array.isArray(list) ? list : [])].filter((r) => REGIONS.includes(r));
function activeRegions() {
  const mine = cleanRegions(data.settings.regions);
  return mine.length ? mine : DEFAULT_REGIONS;
}
const activeSources = () => { const mine = activeRegions().flatMap(membersOf); return SOURCES.filter((s) => mine.includes(s.region)); };

// ---------- 화면에 보낼 상태 ----------
function publicState() {
  const sources = activeSources();
  const ids = new Set(sources.map((s) => s.id));
  const items = dropRepeats(Object.values(data.items).filter((it) => ids.has(it.source)))
    .filter((it) => matchesKeywords(it.title, data.settings.keywords))
    .map((it) => (it.town !== undefined ? it : { ...it, town: detectTown((SOURCES.find((x) => x.id === it.source) || {}).region, it.title) }))
    .sort((a, b) => (b.posted || (b.firstSeen || '').slice(0, 10)).localeCompare(a.posted || (a.firstSeen || '').slice(0, 10)) ||
      (b.firstSeen || '').localeCompare(a.firstSeen || '') || b.key.localeCompare(a.key));
  return {
    items,
    sources,
    regions: activeRegions(),
    regionGroups: REGION_GROUPS,
    wholes: WHOLES,
    towns: TOWNS,
    settings: data.settings,
    lastCheck: data.lastCheck,
    warnings: data.warnings.filter((w) => /^확인 중 오류/.test(w) || activeRegions().flatMap(membersOf).some((r) => w.startsWith(r))),
    checking,
    version: app.getVersion(),
    updateReady,
  };
}

// ---------- 자동 업데이트 (설치한 프로그램에서만; GitHub 릴리스에서 새 버전을 받음) ----------
let updateReady = null; // 받아 둔 새 버전 번호
function logUpdate(msg) {
  try {
    fs.appendFileSync(path.join(app.getPath('userData'), 'update.log'), `${new Date().toISOString()} ${msg}\n`, 'utf8');
  } catch { /* 무시 */ }
}

function installUpdateNow() {
  if (!updateReady) return;
  quitting = true;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.quitAndInstall(true, true); // 조용히 설치하고 다시 켜기
}

function setupAutoUpdate() {
  if (!app.isPackaged) return;
  let autoUpdater;
  try { ({ autoUpdater } = require('electron-updater')); } catch (e) { logUpdate('불러오기 실패 ' + e.message); return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = !process.env.GOCHANG_NO_INSTALL; // 테스트할 때만 끔
  autoUpdater.logger = { info: logUpdate, warn: logUpdate, error: logUpdate, debug: () => {} };
  autoUpdater.on('update-available', (i) => logUpdate(`새 버전 있음 ${i.version}`));
  autoUpdater.on('update-not-available', (i) => logUpdate(`최신 버전 ${i.version}`));
  autoUpdater.on('error', (e) => logUpdate('오류 ' + (e && e.message)));
  autoUpdater.on('update-downloaded', (i) => {
    updateReady = i.version;
    logUpdate(`받기 완료 ${i.version}`);
    pushState();
    if (process.env.GOCHANG_NO_INSTALL) return;
    // 창이 숨어 있으면(트레이 상태) 바로 조용히 설치, 보고 있으면 알림만 띄우고 다음 종료 때 설치
    if (!win || win.isDestroyed() || !win.isVisible()) {
      setTimeout(installUpdateNow, 5000);
    } else {
      notify({ title: APP_NAME, body: `새 버전 ${i.version}이 준비됐어요. 창 위쪽 [지금 업데이트]를 누르거나 다음에 켤 때 적용돼요.`, onClick: showWindow });
    }
  });
  const run = () => autoUpdater.checkForUpdates().catch((e) => logUpdate('확인 실패 ' + e.message));
  setTimeout(run, 30 * 1000);
  setInterval(run, 6 * 3600 * 1000);
}

function pushState() {
  if (win && !win.isDestroyed()) win.webContents.send('state', publicState());
  updateTrayTooltip();
}

function sourceName(id) {
  const s = SOURCES.find((x) => x.id === id);
  return s ? `${s.region} ${s.name}` : id;
}

// ---------- 확인 ----------
let checkAgain = false; // 확인하는 중에 지역이 추가되면 끝난 뒤 한 번 더
async function check({ silent = false } = {}) {
  if (checking) return;
  checking = true;
  pushState();
  try {
    const sources = activeSources();
    const { items, status } = await fetchAll(data.settings.keywords, sources.map((s) => s.id), 6);
    for (const st of Object.values(status)) for (const k of st.dropped || []) delete data.items[k]; // 당근: 다른 지역 글로 확인된 것
    const now = new Date().toISOString();
    // 업데이트로 새로 생긴 출처는 처음 읽을 때 알림 없이 목록에만 넣음 (예전 버전 데이터엔 고창 6곳만 있음)
    if (!data.knownSources) {
      data.knownSources = data.initialized ? ['bokun', 'gochang_job', 'gochang_notice', 'gochang_board', 'health', 'daangn'] : [];
    }
    const known = new Set(data.knownSources);
    const fresh = [];
    const bulk = []; // 처음 불러오는 글들 (첫 실행 또는 새로 생긴 출처): 이미 마감된 건 읽음으로
    let quietCount = 0;
    const unique = new Set(dropRepeats([...Object.values(data.items), ...items]).map((it) => it.key));
    for (const it of items) {
      if (!unique.has(it.key) || data.items[it.key] || data.deleted[it.key]) continue;
      const rec = { ...it, firstSeen: now, read: false };
      data.items[it.key] = rec;
      if (data.initialized && !known.has(it.source)) { quietCount++; bulk.push(rec); }
      else { fresh.push(rec); if (!data.initialized) bulk.push(rec); }
    }
    const warnings = [];
    for (const s of sources) {
      const st = status[s.id];
      if (!st.ok) warnings.push(`${s.region} ${s.name} 확인 실패`);
      else if (st.count === 0) warnings.push(`${s.region} ${s.name}: 글을 하나도 못 읽음 (사이트 구조가 바뀌었을 수 있음)`);
      if (st.ok && st.count > 0) known.add(s.id);
    }
    data.knownSources = [...known];
    data.warnings = warnings;
    data.lastCheck = now;

    // 마감일: 아직 확인 안 한 글만 본문을 열어 봄 (당근은 마감 여부가 바뀌니 매번)
    pushState(); // 새 글은 마감일을 알아보는 동안에도 먼저 보여 줌
    const isDaangn = (it) => it.source.startsWith('daangn');
    const checkOne = async (it) => {
      const recheck = isDaangn(it) && !it.closed;
      if (it.deadlineChecked && it.postedChecked && !recheck) return;
      if (!matchesKeywords(it.title, data.settings.keywords)) return;
      try {
        const r = await fetchDeadline(it);
        it.deadline = r.deadline;
        it.closed = r.closed;
        if (r.posted) it.posted = r.posted;
        it.deadlineChecked = true;
        it.postedChecked = true;
      } catch { /* 다음 확인 때 다시 시도 */ }
      await sleep(400);
    };
    // 공공 사이트는 4건씩 같이, 당근은 한 건씩 (많이 물어보면 접속을 막음)
    const activeIds = new Set(sources.map((s) => s.id));
    const todo = Object.values(data.items).filter((it) => activeIds.has(it.source));
    const pub = todo.filter((it) => !isDaangn(it));
    const runAll = async (queue) => { while (queue.length) await checkOne(queue.shift()); };
    await Promise.all([runAll(todo.filter(isDaangn)), ...Array.from({ length: 4 }, () => runAll(pub))]);
    removeExpired();
    const todayStr = new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD (현지 날짜)
    for (const rec of bulk) {
      if (rec.closed || (rec.deadline && rec.deadline < todayStr)) rec.read = true;
      // 업데이트로 새로 생긴 출처의 옛 글(마감일을 모르는 것)도 NEW로 띄우지 않음. 마감이 남은 것만 NEW
      else if (data.initialized && !rec.deadline) rec.read = true;
    }
    for (let k = fresh.length - 1; k >= 0; k--) if (!data.items[fresh[k].key]) fresh.splice(k, 1);
    quietCount = bulk.filter((b) => data.items[b.key]).length; // 2개월 지나 지워진 건 빼고 셈
    const dlText = (f) => (f.deadline ? `\n마감 ${Number(f.deadline.slice(5, 7))}월 ${Number(f.deadline.slice(8, 10))}일` : '');

    if (!data.initialized) {
      data.initialized = true;
      notify({ title: APP_NAME, body: `현재 공고 ${fresh.length}건을 불러왔어요`, onClick: showWindow });
    } else if (!silent) {
      if (quietCount > 0) {
        notify({ title: APP_NAME, body: `새로 추가된 지역·사이트에서 현재 공고 ${quietCount}건을 불러왔어요`, onClick: showWindow });
      }
      if (fresh.length > 5) {
        notify({ title: `새 공고 ${fresh.length}건`, body: fresh.slice(0, 3).map((f) => f.title).join('\n'), onClick: showWindow });
      } else {
        for (const f of fresh) {
          notify({ title: `새 공고 · ${sourceName(f.source)}`, body: f.title + dlText(f), onClick: () => openItem(f.key) });
        }
      }
    }
    saveData();
  } catch (e) {
    data.warnings = [`확인 중 오류: ${e.message || e}`];
  } finally {
    checking = false;
    pushState();
    if (checkAgain) { checkAgain = false; check({ silent: true }); }
  }
}

const activeNotifications = new Set(); // 가비지 컬렉션으로 클릭 이벤트가 사라지지 않게 보관
function notify({ title, body, onClick }) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: ICON });
  activeNotifications.add(n);
  n.on('click', () => { activeNotifications.delete(n); onClick && onClick(); });
  n.on('close', () => activeNotifications.delete(n));
  n.show();
}

// ---------- 삭제 ----------
// 올라온 지 2개월 지난 공고는 자동으로 지움 (지운 공고는 다시 확인해도 목록에 안 나옴)
function removeExpired() {
  const now = new Date().toISOString();
  let n = 0;
  for (const [key, it] of Object.entries(data.items)) {
    if (!isExpired(it)) continue;
    data.deleted[key] = { at: now, auto: true };
    delete data.items[key];
    n++;
  }
  // 지운 기록은 1년 지나면 정리 (사이트 목록에서도 이미 사라졌을 때라)
  const yearAgo = Date.now() - 365 * 86400000;
  for (const [key, d] of Object.entries(data.deleted)) if (Date.parse(d.at) < yearAgo) delete data.deleted[key];
  return n;
}

function deleteItem(key) {
  const it = data.items[key];
  if (!it) return;
  data.deleted[key] = { at: new Date().toISOString(), auto: false, item: it };
  delete data.items[key];
  saveData();
  pushState();
}

function undoDelete(key) {
  const d = data.deleted[key];
  if (!d || !d.item) return;
  data.items[key] = d.item;
  delete data.deleted[key];
  saveData();
  pushState();
}

function openItem(key) {
  const it = data.items[key];
  if (!it) return;
  shell.openExternal(it.link);
  if (!it.read) {
    it.read = true;
    saveData();
    pushState();
  }
}

// 주기 확인: 1분마다 마지막 확인 시각을 보고 판단 (절전 후에도 놓치지 않게)
function startScheduler() {
  setInterval(() => {
    const last = data.lastCheck ? Date.parse(data.lastCheck) : 0;
    const due = data.settings.intervalHours * 3600 * 1000;
    if (Date.now() - last >= due) check();
  }, 60 * 1000);
}

// ---------- 자동 실행 ----------
function applyLoginItem() {
  if (process.platform !== 'win32') return;
  const args = app.isPackaged ? ['--hidden'] : [app.getAppPath(), '--hidden'];
  app.setLoginItemSettings({ openAtLogin: !!data.settings.autoStart, path: process.execPath, args });
}

// ---------- 창 / 트레이 ----------
function createWindow(show) {
  win = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 760,
    minHeight: 500,
    show: false,
    title: APP_NAME,
    icon: ICON,
    backgroundColor: '#f6f8fb',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => { if (show) win.show(); });
  win.on('close', (e) => {
    if (!quitting) { e.preventDefault(); win.hide(); }
  });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

function showWindow() {
  if (!win || win.isDestroyed()) createWindow(true);
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function unreadCount() {
  return publicState().items.filter((i) => !i.read).length;
}

function updateTrayTooltip() {
  if (!tray) return;
  const n = unreadCount();
  tray.setToolTip(n > 0 ? `${APP_NAME} · 새 공고 ${n}건` : APP_NAME);
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '열기', click: showWindow },
      { label: '지금 확인', click: () => check() },
      { type: 'separator' },
      { label: '종료', click: () => { quitting = true; app.quit(); } },
    ])
  );
  tray.on('click', showWindow);
  updateTrayTooltip();
}

// ---------- IPC ----------
ipcMain.handle('get-state', () => publicState());
ipcMain.handle('install-update', () => installUpdateNow());
ipcMain.handle('check-now', () => check());
ipcMain.handle('open-item', (_e, key) => openItem(key));
ipcMain.handle('delete-item', (_e, key) => deleteItem(key));
ipcMain.handle('undo-delete', (_e, key) => undoDelete(key));
ipcMain.handle('mark-all-read', () => {
  const ids = new Set(activeSources().map((s) => s.id));
  for (const it of Object.values(data.items)) if (ids.has(it.source)) it.read = true;
  saveData();
  pushState();
});
ipcMain.handle('set-regions', (_e, list) => {
  const next = cleanRegions(list);
  if (!next.length) return;
  const added = next.some((r) => !activeRegions().includes(r));
  data.settings.regions = next;
  saveData();
  pushState();
  // 새 지역은 알림 없이 바로 읽음
  if (added) { if (checking) checkAgain = true; else check({ silent: true }); }
});
ipcMain.handle('save-settings', async (_e, s) => {
  const old = data.settings;
  const keywords = [...new Set((s.keywords || []).map((k) => String(k).trim()).filter(Boolean))];
  const intervalHours = Math.min(48, Math.max(0.5, Number(s.intervalHours) || 3));
  data.settings = { keywords, intervalHours, autoStart: !!s.autoStart, regions: activeRegions() };
  saveData();
  applyLoginItem();
  pushState();
  // 키워드가 늘었으면 조용히 다시 확인 (예전 글에 알림 폭탄 방지)
  if (keywords.some((k) => !old.keywords.includes(k))) check({ silent: true });
  return publicState();
});

// ---------- 시작 ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
  app.setAppUserModelId(app.isPackaged ? 'kr.gochang.alert' : process.execPath);

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    data = loadData();
    if (removeExpired()) saveData();
    const hidden = process.argv.includes('--hidden') || app.getLoginItemSettings().wasOpenedAtLogin;
    createWindow(!hidden);
    createTray();
    applyLoginItem();
    check();
    startScheduler();
    setupAutoUpdate();
  });

  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => { /* 트레이에 남음 */ });
}
