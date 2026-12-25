// 웹 버전 데이터 갱신: GitHub Actions가 3시간마다 실행 (직접: node web/update-web.js)
// docs/data.json 을 읽어서 새 공고를 더하고 다시 저장. docs/ 폴더가 GitHub Pages로 올라감.
'use strict';
const fs = require('fs');
const path = require('path');
const { WHOLES, dropRepeats, REGIONS, REGION_GROUPS, DEFAULT_REGIONS, SOURCES, fetchAll, fetchDeadline, matchesKeywords, sleep, TOWNS, detectTown, isExpired } = require('../src/scraper');

const ROOT = path.join(__dirname, '..');
const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
const OUT = path.join(ROOT, 'docs', 'data.json');
const KEEP_DAYS = 120; // 이보다 오래된 공고는 목록에서 정리

// 전남 전체와 전북 몇 곳은 해외 서버(GitHub) 접속을 막음 → 한국에 있는 컴퓨터에서 `node web/update-web.js --korea` 로 읽어서 올림
const KOREA = process.argv.includes('--korea');
const koreaRegions = new Set(REGION_GROUPS.filter((g) => (CONFIG.koreaOnlyGroups || []).includes(g.name)).flatMap((g) => g.regions));
const isKoreaOnly = (s) => koreaRegions.has(s.region) || s.id.endsWith('_family') || (CONFIG.koreaOnly || []).includes(s.id);

(async () => {
  let prev = { items: [] };
  try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { /* 첫 실행 */ }
  const sources = SOURCES.filter((s) => !(CONFIG.skipSources || []).includes(s.id));
  const ids = new Set(sources.map((s) => s.id));
  const items = new Map(prev.items.filter((i) => ids.has(i.source)).map((i) => [i.key, i]));

  const mine = sources.filter((s) => isKoreaOnly(s) === KOREA); // 이번에 읽을 곳
  const mineIds = new Set(mine.map((s) => s.id));
  const { items: found, status } = await fetchAll(CONFIG.keywords, [...mineIds], 6);
  for (const st of Object.values(status)) for (const k of st.dropped || []) items.delete(k); // 당근: 다른 지역 글로 확인된 것
  const gone = new Set(Object.values(prev.goneBy || {}).flat()); // 2개월 지나 정리한 글: 사이트 목록에 남아 있어도 다시 열어 보지 않음
  const now = new Date().toISOString();
  let added = 0;
  const unique = new Set(dropRepeats([...items.values(), ...found]).map((it) => it.key));
  for (const it of found) {
    if (!unique.has(it.key) || items.has(it.key) || gone.has(it.key)) continue;
    items.set(it.key, { ...it, firstSeen: now });
    added++;
  }

  const isDaangn = (it) => it.source.startsWith('daangn');
  const checkOne = async (it) => {
    const recheck = isDaangn(it) && !it.closed;
    if (it.deadlineChecked && it.postedChecked && !recheck) return;
    try {
      const r = await fetchDeadline(it);
      Object.assign(it, { deadline: r.deadline, closed: r.closed, deadlineChecked: true, postedChecked: true });
      if (r.posted) it.posted = r.posted;
    } catch { /* 다음 번에 다시 */ }
    await sleep(400);
  };
  // 공공 사이트는 4건씩 같이, 당근은 한 건씩 (많이 물어보면 접속을 막음)
  const todo = [...items.values()].filter((it) => mineIds.has(it.source));
  const pub = todo.filter((it) => !isDaangn(it));
  const runAll = async (queue) => { while (queue.length) await checkOne(queue.shift()); };
  await Promise.all([runAll(todo.filter(isDaangn)), ...Array.from({ length: 4 }, () => runAll(pub))]);

  // 이번에 안 읽은 곳의 경고는 그대로 둠
  const others = sources.filter((s) => !mineIds.has(s.id));
  const warnings = (prev.warnings || []).filter((w) => others.some((s) => w.startsWith(`${s.region} ${s.name}`)));
  for (const s of mine) {
    const st = status[s.id];
    console.log(`${s.region} ${s.name}: ${st.ok ? `읽음 ${st.count}, 통과 ${st.matched}` : `실패 ${st.error}`}`);
    if (!st.ok) warnings.push(`${s.region} ${s.name} 확인 실패`);
    else if (st.count === 0) warnings.push(`${s.region} ${s.name}: 글을 하나도 못 읽음 (사이트 구조가 바뀌었을 수 있음)`);
  }

  for (const it of items.values()) {
    if (it.town === undefined) it.town = detectTown((sources.find((x) => x.id === it.source) || {}).region, it.title);
  }

  const seenNow = new Set(found.map((it) => it.key));
  // 이번에 읽은 곳은 목록에 아직 있는 것만 남기고, 안 읽은 곳(다른 쪽이 읽음) 것은 따로 보관
  const goneSide = { ...(prev.goneBy || {}) };
  goneSide[KOREA ? 'korea' : 'server'] = [...new Set([...gone, ...[...items.values()].filter((i) => isExpired(i)).map((i) => i.key)])].filter((k) => seenNow.has(k));
  const cutoff = Date.now() - KEEP_DAYS * 86400000;
  const list = dropRepeats([...items.values()])
    .filter((i) => matchesKeywords(i.title, CONFIG.keywords) && Date.parse(i.firstSeen) >= cutoff && !isExpired(i)) // 올라온 지 2개월 지난 공고 정리
    .sort((a, b) => (b.posted || b.firstSeen.slice(0, 10)).localeCompare(a.posted || a.firstSeen.slice(0, 10)) ||
      b.firstSeen.localeCompare(a.firstSeen) || b.key.localeCompare(a.key));

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(
    OUT,
    JSON.stringify({ lastCheck: KOREA ? prev.lastCheck : now, koreaCheck: KOREA ? now : prev.koreaCheck || null, koreaRegions: [...koreaRegions], warnings, regions: REGIONS, groups: REGION_GROUPS, wholes: WHOLES, defaultRegions: DEFAULT_REGIONS, towns: TOWNS, sources, keywords: CONFIG.keywords, pcOnly: CONFIG.pcOnlyNote || '', goneBy: goneSide, items: list }, null, 1),
    'utf8'
  );
  console.log(`새 공고 ${added}건, 전체 ${list.length}건 저장`);
})();
