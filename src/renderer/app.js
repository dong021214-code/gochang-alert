'use strict';

let state = null;
let tab = 'all';
let query = '';
let draft = null; // 설정 편집 중인 값
let selectedKey = null; // Delete 키로 지울 줄

const $ = (id) => document.getElementById(id);

function pad(n) { return String(n).padStart(2, '0'); }
function fmt(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  for (const c of children) e.append(c);
  return e;
}
// 마감 표시: { text, cls, past }
function deadlineInfo(i) {
  if (i.closed) return { text: '마감됨', cls: 'dl-past', past: true };
  if (!i.deadline) return { text: i.deadlineChecked ? '-' : '확인 중', cls: 'dl-none', past: false };
  const [y, m, d] = i.deadline.split('-').map(Number);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(y, m - 1, d) - today) / 86400000);
  const date = `${m}월 ${d}일`;
  if (days < 0) return { text: `${date} (마감됨)`, cls: 'dl-past', past: true };
  if (days === 0) return { text: `${date} (오늘 마감)`, cls: 'dl-soon', past: false };
  return { text: `${date} (D-${days})`, cls: days <= 3 ? 'dl-soon' : 'dl-ok', past: false };
}
let hideClosed = false;

let region = localStorage.getItem('region') || '';
const regionGroups = () => state.regionGroups;
const myRegions = () => state.regions;
function setRegions(list) {
  state.regions = list; // 바로 보이게 먼저 바꾸고, 저장과 새 지역 읽기는 프로그램이 함
  render();
  window.api.setRegions(list);
}
let town = 'all';
let sort = localStorage.getItem('sort') || 'new';
// '전남 전체' 같은 모아 보기 탭은 여러 지역을 같이 보여 줌
const wholeOf = (r) => (state.wholes || {})[r];
const membersOf = (r) => wholeOf(r) || [r];
function sourceName(id) {
  const s = state.sources.find((x) => x.id === id);
  return s ? s.name : id;
}
function regionOf(id) {
  const s = state.sources.find((x) => x.id === id);
  return s ? s.region : '';
}
function toast(msg, undo) {
  const t = $('toast');
  t.replaceChildren(msg);
  if (undo) {
    const b = el('button', { className: 'undo', textContent: '되돌리기' });
    b.onclick = () => { undo(); t.hidden = true; };
    t.append(b);
  }
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, undo ? 6000 : 2200);
}
function postedText(i) {
  if (i.posted) return { text: i.posted, cls: '' };
  if (i.postedChecked) return { text: `발견 ${fmt(i.firstSeen).slice(0, 10)}`, cls: 'muted' };
  return { text: '확인 중', cls: 'muted' };
}
function deleteItem(i) {
  if (selectedKey === i.key) selectedKey = null;
  window.api.deleteItem(i.key);
  toast(`삭제했어요: ${i.title.length > 24 ? i.title.slice(0, 24) + '…' : i.title}`, () => window.api.undoDelete(i.key));
}

function render() {
  if (!state) return;
  $('lastCheck').textContent = state.checking ? '확인하는 중…' : `마지막 확인: ${fmt(state.lastCheck)}`;
  $('btnCheck').disabled = state.checking;
  $('btnCheck').textContent = state.checking ? '확인 중…' : '지금 확인';

  $('updateBar').hidden = !state.updateReady;
  if (state.updateReady) $('updateText').textContent = `새 버전 ${state.updateReady}이 준비됐어요.`;
  $('versionText').textContent = `프로그램 버전 ${state.version} · 새 버전이 나오면 자동으로 업데이트돼요.`;


  // 지역 선택 + 읍면 선택
  if (!state.regions.includes(region)) region = state.regions[0];
  const w = $('warnings');
  w.replaceChildren(...(() => {
    const near = (r) => (m) => membersOf(r).some((x) => m.startsWith(x));
    const mine = state.warnings.filter((m) => near(region)(m) || !myRegions().some((r) => near(r)(m)));
    return wholeOf(region) && mine.length > 2 ? [`${mine.length}곳을 이번에 못 읽었어요 (다음에 다시 읽어요)`] : mine;
  })().map((m) => el('div', { className: 'warn', textContent: '⚠ ' + m })));
  const whole = wholeOf(region);
  const members = new Set(membersOf(region));
  const regionItems = state.items.filter((i) => members.has(regionOf(i.source)));
  const towns = (state.towns && state.towns[region]) || [];
  if (town !== 'all' && !towns.includes(town)) town = 'all';
  $('town').parentElement.hidden = !!whole;
  const inRegion = (i) => members.has(regionOf(i.source)) && (town === 'all' || i.town === town);
  const unreadOf = (list) => list.filter((i) => !i.read).length;
  $('regions').replaceChildren(...regionTabs((r) => { const m = membersOf(r); return unreadOf(state.items.filter((i) => m.includes(regionOf(i.source)))); }));
  const sel = $('town');
  sel.replaceChildren(
    el('option', { value: 'all', textContent: `전체 (${regionItems.length})` }),
    ...towns.map((t) => el('option', { value: t, textContent: `${t} (${regionItems.filter((i) => i.town === t).length})` }))
  );
  sel.value = town;

  // 출처 탭 (선택한 지역 것만)
  const srcs = state.sources.filter((s) => s.region === region);
  // 모아 보기에서는 출처 대신 공고가 있는 시군을 고름 (tab에 지역 이름이 들어감)
  const tabs = [{ id: 'all', name: '전체' }, ...(whole
    ? whole.filter((r) => regionItems.some((i) => regionOf(i.source) === r)).map((r) => ({ id: r, name: r === region ? '지역 표시 없음' : r }))
    : srcs.map((s) => ({ id: s.id, name: s.name })))];
  if (!tabs.some((t) => t.id === tab)) tab = 'all';
  const inTab = (i, id) => id === 'all' || i.source === id || regionOf(i.source) === id;
  $('tabs').replaceChildren(
    ...tabs.map((t) => {
      const list = state.items.filter((i) => inRegion(i) && inTab(i, t.id));
      const b = el('button', { className: 'tab' + (tab === t.id ? ' active' : '') }, t.name);
      const n = unreadOf(list);
      if (n) b.append(el('span', { className: 'cnt', textContent: `(${n})` }));
      b.onclick = () => { tab = t.id; render(); };
      return b;
    })
  );

  // 목록
  const q = query.trim().toLowerCase();
  const items = state.items.filter(
    (i) => inRegion(i) && inTab(i, tab) && (!q || i.title.toLowerCase().includes(q)) &&
      !(hideClosed && deadlineInfo(i).past)
  );
  if (sort === 'deadline') {
    // 마감이 가까운 것부터, 마감일 모르는 것, 지난 것 순
    const rank = (i) => (deadlineInfo(i).past ? 2 : i.deadline ? 0 : 1);
    items.sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? a.deadline.localeCompare(b.deadline) : 0));
  }
  $('rows').replaceChildren(
    ...items.map((i) => {
      const title = el('span', { className: 'title', textContent: i.title, title: i.link });
      title.onclick = () => window.api.openItem(i.key);
      const titleTd = el('td');
      if (!i.read) titleTd.append(el('span', { className: 'badge', textContent: 'NEW' }));
      titleTd.append(title);
      const open = el('button', { textContent: '열기' });
      open.onclick = (e) => { e.stopPropagation(); window.api.openItem(i.key); };
      const del = el('button', { className: 'del', textContent: '삭제', title: '목록에서 지우기 (Delete 키)' });
      del.onclick = (e) => { e.stopPropagation(); deleteItem(i); };
      const dl = deadlineInfo(i);
      const pt = postedText(i);
      const tr = el(
        'tr',
        { className: (i.read ? '' : 'unread') + (dl.past ? ' past' : '') + (selectedKey === i.key ? ' selected' : '') },
        el('td', { className: 'src' }, (whole && regionOf(i.source) !== region ? regionOf(i.source) + ' · ' : '') + sourceName(i.source), ...(i.town ? [el('span', { className: 'town-tag', textContent: i.town })] : [])),
        titleTd,
        el('td', { className: 'dl' }, el('span', { className: dl.cls, textContent: dl.text })),
        el('td', { className: 'date' }, el('span', { className: pt.cls, textContent: pt.text })),
        el('td', { className: 'btns' }, open, del)
      );
      tr.onclick = () => { selectedKey = selectedKey === i.key ? null : i.key; render(); };
      return tr;
    })
  );
  if (selectedKey && !items.some((i) => i.key === selectedKey)) selectedKey = null;
  $('empty').hidden = items.length > 0;
  $('empty').textContent = state.checking && !regionItems.length ? '이 지역 공고를 읽는 중이에요. 1~2분쯤 걸려요.' : '표시할 공고가 없어요.';
  if (!$('settingsView').hidden) renderSettings();
}

// ---------- 지역 추가·삭제 ----------
const josa = (w) => w + ((w.charCodeAt(w.length - 1) - 0xac00) % 28 ? '을' : '를');
function renderPick() {
  const q = $('regionSearch').value.trim();
  $('regionMsg').textContent = '누르면 탭에 추가되고, 다시 누르면 빠져요.';
  const mine = myRegions();
  const groups = regionGroups().map((g) => ({ name: g.name, list: g.regions.filter((r) => !q || r.includes(q) || g.name.includes(q)) })).filter((g) => g.list.length);
  $('regionGroups').replaceChildren(...groups.map((g) => el('section', {}, el('h3', { textContent: g.name }),
    el('div', { className: 'pickList' }, ...g.list.map((r) => {
      const on = mine.includes(r);
      const b = el('button', { type: 'button', className: 'pick' + (on ? ' on' : ''), textContent: (on ? '✓ ' : '+ ') + r });
      b.setAttribute('aria-pressed', on);
      b.onclick = () => (on ? removeRegion(r) : addRegion(r));
      return b;
    })))));
  $('regionNone').hidden = groups.length > 0;
}
function addRegion(r) {
  region = r; town = 'all'; tab = 'all';
  localStorage.setItem('region', r);
  setRegions([...myRegions(), r]);
  renderPick();
}
function removeRegion(r) {
  const before = myRegions();
  if (before.length === 1) { $('regionMsg').textContent = '지역은 하나 이상 있어야 해요. 다른 지역을 먼저 추가해 주세요.'; return; }
  setRegions(before.filter((x) => x !== r));
  renderPick();
  if (!$('regionDialog').open) toast(`${josa(r)} 뺐어요`, () => setRegions(before));
}
function regionTabs(unread) {
  const mine = myRegions();
  const add = el('button', { className: 'tab region add', textContent: '+ 지역' });
  add.onclick = () => { $('regionSearch').value = ''; renderPick(); $('regionDialog').showModal(); };
  return [...mine.map((r) => {
    const b = el('button', { className: 'tab region' + (region === r ? ' active' : '') }, r);
    const n = unread(r);
    if (n) b.append(el('span', { className: 'cnt', textContent: `(${n})` }));
    b.onclick = () => { region = r; town = 'all'; tab = 'all'; localStorage.setItem('region', r); render(); };
    if (region !== r || mine.length === 1) return b;
    const x = el('button', { className: 'tabX', textContent: '×', title: `${r} 탭 빼기` });
    x.setAttribute('aria-label', `${r} 탭 빼기`);
    x.onclick = () => removeRegion(r);
    return el('span', { className: 'tabWrap' }, b, x);
  }), add];
}
$('regionSearch').addEventListener('input', renderPick);
$('regionClose').onclick = () => $('regionDialog').close();
$('regionDialog').addEventListener('click', (e) => { if (e.target === $('regionDialog')) $('regionDialog').close(); });

$('sort').value = sort;
$('sort').onchange = (e) => { sort = e.target.value; localStorage.setItem('sort', sort); render(); };

// ---------- 설정 ----------
function openSettings() {
  draft = JSON.parse(JSON.stringify(state.settings));
  $('listView').hidden = true;
  $('settingsView').hidden = false;
  $('interval').value = String(draft.intervalHours);
  if ($('interval').value !== String(draft.intervalHours)) {
    $('interval').append(el('option', { value: String(draft.intervalHours), textContent: `${draft.intervalHours}시간마다` }));
    $('interval').value = String(draft.intervalHours);
  }
  $('autoStart').checked = draft.autoStart;
  renderSettings();
}
function closeSettings() {
  draft = null;
  $('settingsView').hidden = true;
  $('listView').hidden = false;
}
function renderSettings() {
  if (!draft) return;
  $('kwList').replaceChildren(
    ...draft.keywords.map((k, idx) => {
      const x = el('button', { textContent: '×', title: '삭제' });
      x.onclick = () => { draft.keywords.splice(idx, 1); renderSettings(); };
      return el('span', { className: 'chip' }, k, x);
    })
  );
}
function addKeyword() {
  const v = $('kwInput').value.trim();
  if (v && !draft.keywords.includes(v)) draft.keywords.push(v);
  $('kwInput').value = '';
  renderSettings();
}

$('btnSettings').onclick = () => ($('settingsView').hidden ? openSettings() : closeSettings());
$('btnCancel').onclick = closeSettings;
$('kwAdd').onclick = addKeyword;
$('kwInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') addKeyword(); });
$('btnSave').onclick = async () => {
  if (draft.keywords.length === 0) { toast('키워드를 하나 이상 넣어 주세요'); return; }
  draft.intervalHours = Number($('interval').value);
  draft.autoStart = $('autoStart').checked;
  state = await window.api.saveSettings(draft);
  closeSettings();
  render();
  toast('설정을 저장했어요');
};

$('btnCheck').onclick = () => window.api.checkNow();
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Delete' || !selectedKey || !state || !$('settingsView').hidden) return;
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement && document.activeElement.tagName)) return;
  const it = state.items.find((x) => x.key === selectedKey);
  if (it) deleteItem(it);
});
$('btnUpdate').onclick = () => { $('btnUpdate').disabled = true; $('btnUpdate').textContent = '설치 중…'; window.api.installUpdate(); };
$('btnReadAll').onclick = () => window.api.markAllRead();
$('town').onchange = (e) => { town = e.target.value; tab = 'all'; render(); };
$('search').addEventListener('input', (e) => { query = e.target.value; render(); });
hideClosed = localStorage.getItem('hideClosed') === '1';
$('hideClosed').checked = hideClosed;
$('hideClosed').onchange = (e) => { hideClosed = e.target.checked; localStorage.setItem('hideClosed', hideClosed ? '1' : '0'); render(); };

window.api.onState((s) => { state = s; render(); });
window.api.getState().then((s) => { state = s; render(); });
