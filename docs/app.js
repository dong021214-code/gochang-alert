'use strict';
// 읽음 표시는 이 기기(브라우저)에만 저장돼요.
let data = null;
let tab = 'all';
let query = '';
let hideClosed = localStorage.getItem('hideClosed') === '1';
const readSet = new Set(JSON.parse(localStorage.getItem('read') || '[]'));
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
let region = localStorage.getItem('region') || 'all';
function sourceName(id) { const s = data.sources.find((x) => x.id === id); return s ? (s.region ? `${s.region} ${s.name}` : s.name) : id; }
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
  $('lastCheck').textContent = `마지막 확인: ${fmt(data.lastCheck)}`;
  $('keywords').textContent = data.keywords.join(', ');
  $('pcOnly').textContent = data.pcOnly || '';
  $('warnings').replaceChildren(...data.warnings.map((m) => el('div', { className: 'warn', textContent: '⚠ ' + m })));

  const regions = data.regions || [];
  const inRegion = (i) => region === 'all' || regionOf(i.source) === region;
  const unreadOf = (list) => list.filter((i) => !readSet.has(i.key)).length;
  $('regions').replaceChildren(...[{ id: 'all', name: '전체 지역' }, ...regions.map((r) => ({ id: r, name: r }))].map((r) => {
    const list = r.id === 'all' ? data.items : data.items.filter((i) => regionOf(i.source) === r.id);
    const b = el('button', { className: 'tab region' + (region === r.id ? ' active' : '') }, r.name);
    const n = unreadOf(list);
    if (n) b.append(el('span', { className: 'cnt', textContent: `(${n})` }));
    b.onclick = () => { region = r.id; tab = 'all'; localStorage.setItem('region', region); render(); };
    return b;
  }));

  const srcs = data.sources.filter((s) => region === 'all' || s.region === region);
  const tabs = [{ id: 'all', name: '전체' }, ...srcs.map((s) => ({ id: s.id, name: region === 'all' && s.region ? `${s.region} ${s.name}` : s.name }))];
  $('tabs').replaceChildren(...tabs.map((t) => {
    const list = t.id === 'all' ? data.items.filter(inRegion) : data.items.filter((i) => i.source === t.id);
    const b = el('button', { className: 'tab' + (tab === t.id ? ' active' : '') }, t.name);
    const n = unreadOf(list);
    if (n) b.append(el('span', { className: 'cnt', textContent: `(${n})` }));
    b.onclick = () => { tab = t.id; render(); };
    return b;
  }));

  const q = query.trim().toLowerCase();
  const items = data.items.filter((i) =>
    inRegion(i) && (tab === 'all' || i.source === tab) && (!q || i.title.toLowerCase().includes(q)) && !(hideClosed && deadlineInfo(i).past));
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
      el('div', { className: 'top' }, el('span', { textContent: sourceName(i.source) }), el('span', { className: dl.cls, textContent: dl.text })),
      title,
      el('div', { className: 'bottom', textContent: `처음 발견: ${fmt(i.firstSeen)}` }));
    a.onclick = () => { readSet.add(i.key); saveRead(); setTimeout(render, 300); };
    return a;
  }));
  $('empty').hidden = items.length > 0;
}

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
$('search').addEventListener('input', (e) => { query = e.target.value; render(); });
$('btnReload').onclick = load;
$('btnReadAll').onclick = () => { data.items.forEach((i) => readSet.add(i.key)); saveRead(); render(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
load();
