// 웹 버전 데이터 갱신: GitHub Actions가 3시간마다 실행 (직접: node web/update-web.js)
// docs/data.json 을 읽어서 새 공고를 더하고 다시 저장. docs/ 폴더가 GitHub Pages로 올라감.
'use strict';
const fs = require('fs');
const path = require('path');
const { REGIONS, SOURCES, fetchAll, fetchDeadline, matchesKeywords, sleep } = require('../src/scraper');

const ROOT = path.join(__dirname, '..');
const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
const OUT = path.join(ROOT, 'docs', 'data.json');
const KEEP_DAYS = 120; // 이보다 오래된 공고는 목록에서 정리

(async () => {
  let prev = { items: [] };
  try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { /* 첫 실행 */ }
  const items = new Map(prev.items.map((i) => [i.key, i]));

  const { items: found, status } = await fetchAll(CONFIG.keywords);
  const now = new Date().toISOString();
  let added = 0;
  for (const it of found) {
    if (items.has(it.key)) continue;
    items.set(it.key, { ...it, firstSeen: now });
    added++;
  }

  for (const it of items.values()) {
    const recheck = it.source.startsWith('daangn') && !it.closed;
    if (it.deadlineChecked && !recheck) continue;
    try {
      const r = await fetchDeadline(it);
      Object.assign(it, { deadline: r.deadline, closed: r.closed, deadlineChecked: true });
    } catch { /* 다음 번에 다시 */ }
    await sleep(400);
  }

  const warnings = [];
  for (const s of SOURCES) {
    const st = status[s.id];
    console.log(`${s.region} ${s.name}: ${st.ok ? `읽음 ${st.count}, 통과 ${st.matched}` : `실패 ${st.error}`}`);
    if (!st.ok) warnings.push(`${s.region} ${s.name} 확인 실패`);
    else if (st.count === 0) warnings.push(`${s.region} ${s.name}: 글을 하나도 못 읽음 (사이트 구조가 바뀌었을 수 있음)`);
  }

  const cutoff = Date.now() - KEEP_DAYS * 86400000;
  const list = [...items.values()]
    .filter((i) => matchesKeywords(i.title, CONFIG.keywords) && Date.parse(i.firstSeen) >= cutoff)
    .sort((a, b) => b.firstSeen.localeCompare(a.firstSeen) || b.key.localeCompare(a.key));

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(
    OUT,
    JSON.stringify({ lastCheck: now, warnings, regions: REGIONS, sources: SOURCES, keywords: CONFIG.keywords, items: list }, null, 1),
    'utf8'
  );
  console.log(`새 공고 ${added}건, 전체 ${list.length}건 저장`);
})();
