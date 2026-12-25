'use strict';
// 읽음 표시는 이 기기(브라우저)에만 저장돼요.
let data = null;
let tab = 'all';
let query = '';
let hideClosed = localStorage.getItem('hideClosed') === '1';
const readSet = new Set(JSON.parse(localStorage.getItem('read') || '[]'));
// 지운 공고도 이 기기에만 저장돼요 (다른 사람 화면엔 그대로 보임)
const hiddenSet = new Set(JSON.parse(localStorage.getItem('hidden') || '[]'));
function saveHidden() { localStorage.setItem('hidden', JSON.stringify([...hiddenSet])); }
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
  toast.timer = setTimeout(() => { t.hidden = true; }, 6000);
}
function hideItem(i) {
  hiddenSet.add(i.key); saveHidden(); render();
  toast('삭제했어요', () => { hiddenSet.delete(i.key); saveHidden(); render(); });
}
const $ = (id) => document.getElementById(id);

function saveRead() { localStorage.setItem('read', JSON.stringify([...readSet])); }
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
let region = localStorage.getItem('region') || '';
// 내가 고른 지역도 이 기기에만 저장돼요
let picked = JSON.parse(localStorage.getItem('regions') || 'null');
const regionGroups = () => data.groups || [{ name: '지역', regions: data.regions || [] }];
function myRegions() {
  const all = data.regions || [];
  const mine = (picked || []).filter((r) => all.includes(r));
  return mine.length ? mine : data.defaultRegions || all;
}
function setRegions(list) { picked = [...new Set(list)]; localStorage.setItem('regions', JSON.stringify(picked)); render(); }
let town = 'all';
let sort = localStorage.getItem('sort') || 'new';
// '전남 전체' 같은 모아 보기 탭은 여러 지역을 같이 보여 줌
const wholeOf = (r) => (data.wholes || {})[r];
const membersOf = (r) => wholeOf(r) || [r];
function sourceName(id) { const s = data.sources.find((x) => x.id === id); return s ? s.name : id; }
function regionOf(id) { const s = data.sources.find((x) => x.id === id); return s ? s.region : ''; }
function deadlineInfo(i) {
  if (i.closed) return { text: '마감됨', cls: 'dl-past', past: true };
  if (!i.deadline) return { text: '마감일 정보 없음', cls: 'dl-none', past: false };
  const [y, m, d] = i.deadline.split('-').map(Number);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(y, m - 1, d) - today) / 86400000);
  const date = `마감 ${m}월 ${d}일`;
  if (days < 0) return { text: `${date} (지남)`, cls: 'dl-past', past: true };
  if (days === 0) return { text: `${date} (오늘)`, cls: 'dl-soon', past: false };
  return { text: `${date} (D-${days})`, cls: days <= 3 ? 'dl-soon' : 'dl-ok', past: false };
}

function render() {
  if (!data) return;
  $('keywords').textContent = data.keywords.join(', ');
  $('pcOnly').textContent = data.pcOnly || '';

  const regions = myRegions();
  if (!regions.includes(region)) region = regions[0];
  $('lastCheck').textContent = `마지막 확인: ${fmt((data.koreaRegions || []).includes(region) ? data.koreaCheck : data.lastCheck)}`;
  $('warnings').replaceChildren(...(() => {
    const mine = data.warnings.filter((m) => membersOf(region).some((r) => m.startsWith(r)));
    return wholeOf(region) && mine.length > 2 ? [`${mine.length}곳을 이번에 못 읽었어요 (다음에 다시 읽어요)`] : mine;
  })().map((m) => el('div', { className: 'warn', textContent: '⚠ ' + m })));
  const visible = data.items.filter((i) => !hiddenSet.has(i.key));
  const whole = wholeOf(region);
  const members = new Set(membersOf(region));
  const regionItems = visible.filter((i) => members.has(regionOf(i.source)));
  const towns = (data.towns && data.towns[region]) || [];
  if (town !== 'all' && !towns.includes(town)) town = 'all';
  $('town').parentElement.hidden = !!whole;
  const inRegion = (i) => members.has(regionOf(i.source)) && (town === 'all' || i.town === town);
  const unreadOf = (list) => list.filter((i) => !readSet.has(i.key)).length;
  $('regions').replaceChildren(...regionTabs((r) => { const m = membersOf(r); return unreadOf(visible.filter((i) => m.includes(regionOf(i.source)))); }));
  const sel = $('town');
  sel.replaceChildren(
    el('option', { value: 'all', textContent: `전체 (${regionItems.length})` }),
    ...towns.map((t) => el('option', { value: t, textContent: `${t} (${regionItems.filter((i) => i.town === t).length})` })));
  sel.value = town;

  const srcs = data.sources.filter((s) => s.region === region);
  // 모아 보기에서는 출처 대신 공고가 있는 시군을 고름 (tab에 지역 이름이 들어감)
  const tabs = [{ id: 'all', name: '전체' }, ...(whole
    ? whole.filter((r) => regionItems.some((i) => regionOf(i.source) === r)).map((r) => ({ id: r, name: r === region ? '지역 표시 없음' : r }))
    : srcs.map((s) => ({ id: s.id, name: s.name })))];
  if (!tabs.some((t) => t.id === tab)) tab = 'all';
  const inTab = (i, id) => id === 'all' || i.source === id || regionOf(i.source) === id;
  $('tabs').replaceChildren(...tabs.map((t) => {
    const list = visible.filter((i) => inRegion(i) && inTab(i, t.id));
    const b = el('button', { className: 'tab' + (tab === t.id ? ' active' : '') }, t.name);
    const n = unreadOf(list);
    if (n) b.append(el('span', { className: 'cnt', textContent: `(${n})` }));
    b.onclick = () => { tab = t.id; render(); };
    return b;
  }));

  const q = query.trim().toLowerCase();
  const items = visible.filter((i) =>
    inRegion(i) && inTab(i, tab) && (!q || i.title.toLowerCase().includes(q)) && !(hideClosed && deadlineInfo(i).past));
  if (sort === 'deadline') {
    // 마감이 가까운 것부터, 마감일 모르는 것, 지난 것 순
    const rank = (i) => (deadlineInfo(i).past ? 2 : i.deadline ? 0 : 1);
    items.sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? a.deadline.localeCompare(b.deadline) : 0));
  }
  $('list').replaceChildren(...items.map((i) => {
    const dl = deadlineInfo(i);
    const unread = !readSet.has(i.key);
    const title = el('div', { className: 'title' });
    if (unread) title.append(el('span', { className: 'badge', textContent: 'NEW' }));
    title.append(i.title);
    const a = el('a', {
      className: 'card' + (unread ? ' unread' : '') + (dl.past ? ' past' : ''),
      href: i.link, target: '_blank', rel: 'noopener noreferrer',
    },
      el('div', { className: 'top' }, el('span', {}, (whole && regionOf(i.source) !== region ? regionOf(i.source) + ' · ' : '') + sourceName(i.source), ...(i.town ? [el('span', { className: 'town-tag', textContent: i.town })] : [])), el('span', { className: dl.cls, textContent: dl.text })),
      title,
      el('div', { className: 'bottom' }, el('span', { textContent: i.posted ? `게시일 ${i.posted}` : `발견 ${fmt(i.firstSeen).slice(0, 10)}` })));
    const del = el('button', { className: 'del', textContent: '삭제' });
    del.onclick = (e) => { e.preventDefault(); e.stopPropagation(); hideItem(i); };
    a.querySelector('.bottom').append(del);
    a.onclick = () => { readSet.add(i.key); saveRead(); setTimeout(render, 300); };
    return a;
  }));
  $('empty').hidden = items.length > 0;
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

async function load() {
  $('btnReload').disabled = true;
  try {
    const r = await fetch(`data.json?t=${Date.now()}`, { cache: 'no-store' });
    data = await r.json();
    render();
  } catch (e) {
    $('lastCheck').textContent = '불러오지 못했어요. 인터넷 연결을 확인해 주세요.';
  } finally {
    $('btnReload').disabled = false;
  }
}

$('hideClosed').checked = hideClosed;
$('hideClosed').onchange = (e) => { hideClosed = e.target.checked; localStorage.setItem('hideClosed', hideClosed ? '1' : '0'); render(); };
$('town').onchange = (e) => { town = e.target.value; tab = 'all'; render(); };
$('search').addEventListener('input', (e) => { query = e.target.value; render(); });
$('sort').value = sort;
$('sort').onchange = (e) => { sort = e.target.value; localStorage.setItem('sort', sort); render(); };
$('btnReload').onclick = load;
$('btnReadAll').onclick = () => { const mine = myRegions().flatMap(membersOf); data.items.forEach((i) => { if (mine.includes(regionOf(i.source))) readSet.add(i.key); }); saveRead(); render(); };
// 목록에서 사라진(2개월 지나 정리된) 공고는 지운 기록에서도 정리
const pruneHidden = () => { if (!data) return; const keys = new Set(data.items.map((i) => i.key)); for (const k of [...hiddenSet]) if (!keys.has(k)) hiddenSet.delete(k); saveHidden(); };
setTimeout(pruneHidden, 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
load();
