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
let town = 'all';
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

  const w = $('warnings');
  w.replaceChildren(...state.warnings.map((m) => el('div', { className: 'warn', textContent: '⚠ ' + m })));

  // 지역(고창군/정읍시) 선택 + 읍면 선택
  if (!state.regions.includes(region)) region = state.regions[0];
  const regionItems = state.items.filter((i) => regionOf(i.source) === region);
  const towns = (state.towns && state.towns[region]) || [];
  if (town !== 'all' && !towns.includes(town)) town = 'all';
  const inRegion = (i) => regionOf(i.source) === region && (town === 'all' || i.town === town);
  const unreadOf = (list) => list.filter((i) => !i.read).length;
  $('regions').replaceChildren(
    ...state.regions.map((r) => {
      const b = el('button', { className: 'tab region' + (region === r ? ' active' : '') }, r);
      const n = unreadOf(state.items.filter((i) => regionOf(i.source) === r));
      if (n) b.append(el('span', { className: 'cnt', textContent: `(${n})` }));
      b.onclick = () => { region = r; town = 'all'; tab = 'all'; localStorage.setItem('region', r); render(); };
      return b;
    })
  );
  const sel = $('town');
  sel.replaceChildren(
    el('option', { value: 'all', textContent: `전체 (${regionItems.length})` }),
    ...towns.map((t) => el('option', { value: t, textContent: `${t} (${regionItems.filter((i) => i.town === t).length})` }))
  );
  sel.value = town;

  // 출처 탭 (선택한 지역 것만)
  const srcs = state.sources.filter((s) => s.region === region);
  const tabs = [{ id: 'all', name: '전체' }, ...srcs.map((s) => ({ id: s.id, name: s.name }))];
  $('tabs').replaceChildren(
    ...tabs.map((t) => {
      const list = state.items.filter((i) => inRegion(i) && (t.id === 'all' || i.source === t.id));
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
    (i) => inRegion(i) && (tab === 'all' || i.source === tab) && (!q || i.title.toLowerCase().includes(q)) &&
      !(hideClosed && deadlineInfo(i).past)
  );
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
        el('td', { className: 'src' }, sourceName(i.source), ...(i.town ? [el('span', { className: 'town-tag', textContent: i.town })] : [])),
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
  if (!$('settingsView').hidden) renderSettings();
}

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
