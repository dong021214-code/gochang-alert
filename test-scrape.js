// 수집기 확인용: node test-scrape.js   (--all 이면 필터 안 걸린 제목도 출력)
const { SOURCES, fetchAll, fetchDeadline, parseDeadline, parsePosted, isExpired } = require('./src/scraper');

const KEYWORDS = ['강사', '지도자', '실버', '시니어', '어르신'];

(async () => {
  // 마감일 해석 자체 점검
  const cases = [
    ['3. 모집 기간 : 2026년 12월 01일(화) ~ 12월 15일(화) 18:00까지 (2주간) 4. 2차 면접 : 2026년 12월 23일', '2026-12-15'],
    ['◯ 접수기간 : 2026 년 12 월 2 일 ~ 2026 년 12 월 17 일 (16:00) ◯ 면접일시 : 2026 년 12 월 19 일', '2026-12-17'],
    ['접수기간: 2026. 12. 28. ~ 2027. 1. 5.', '2027-01-05'],
    ['접수기간 : 12.28 ~ 1.5', '2027-01-05'],
    ['마감일 : 2026-12-20', '2026-12-20'],
  ];
  for (const [t, want] of cases) {
    const got = parseDeadline(t, 2026);
    console.log(`${got === want ? 'OK ' : 'XX '} ${got}  ← ${t.slice(0, 50)}`);
  }

  // 게시일 해석 자체 점검
  for (const [t, want] of [['작성일 26-12-01 14:09', '2026-12-01'], ['작성일 : 2026.12.02 조회수 : 5', '2026-12-02'], ['접수기간 2026.12.02', null]]) {
    const got = parsePosted(t);
    console.log(`${got === want ? 'OK ' : 'XX '} 게시일 ${got}  ← ${t}`);
  }

  const { status } = await fetchAll(KEYWORDS);
  let broken = 0;
  for (const s of SOURCES) {
    const st = status[s.id];
    console.log(`\n=== ${s.region} ${s.name} ===`);
    if (!st.ok) { console.log(`  실패: ${st.error}`); continue; }
    console.log(`  읽은 글: ${st.count}개, 필터 통과: ${st.matched}개`);
    if (st.matched === 0 && st.all.length) { // 강사 공고가 없는 출처도 게시일을 읽는지 글 하나로 확인
      const it = st.all[0];
      try { const r = await fetchDeadline(it); console.log(`  (표본) ${it.title.slice(0, 40)}  [게시 ${r.posted || '못 읽음'}]  ${it.link}`); } catch (e) { console.log(`  (표본) 확인 실패: ${e.message}`); }
    }
    for (const it of st.all) {
      const hit = KEYWORDS.some((k) => it.title.includes(k));
      if (/&[a-z#0-9]+;|<\/?[a-z][^>]*>/i.test(it.title)) broken++;
      if (hit) {
        let dl = '';
        try { const r = await fetchDeadline(it); dl = `  [게시 ${r.posted || '못 읽음'}] [마감 ${r.deadline || '없음'}${r.closed ? ', 마감됨' : ''}]${isExpired(r) ? ' → 2개월 지나 삭제' : ''}${r.posted ? '' : ' ' + it.link}`; } catch (e) { dl = `  [마감 확인 실패: ${e.message}]`; }
        console.log(`  ★ ${it.title}${it.town ? ` <${it.town}>` : ""}${dl}`);
      } else if (process.argv.includes('--all')) console.log(`    ${it.title}`);
    }
  }
  console.log(`\n깨진 문자(엔티티/태그) 남은 제목: ${broken}개`);
})();
