// 고창·정읍 공고 수집기 (main 프로세스 / Node에서 실행)
'use strict';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const REGIONS = ['고창군', '정읍시'];

// 읍면(동). 공고 제목·작성 부서에서 이름을 찾아 어느 읍면 공고인지 표시함
const TOWNS = {
  고창군: ['고창읍', '고수면', '아산면', '무장면', '공음면', '상하면', '해리면', '성송면', '대산면', '심원면', '흥덕면', '성내면', '신림면', '부안면'],
  정읍시: ['신태인읍', '북면', '입암면', '소성면', '고부면', '영원면', '덕천면', '이평면', '정우면', '태인면', '감곡면', '옹동면', '칠보면', '산내면', '산외면',
    '수성동', '장명동', '내장상동', '시기동', '초산동', '연지동', '농소동', '상교동'],
};
// 이름이 다른 지명과 겹치는 곳은 '○○면'처럼 정확히 쓴 것만 인정 (고창=군 이름, 부안·아산=다른 시군, 북면, 내장산)
const TOWN_STRICT = new Set(['고창읍', '부안면', '아산면', '북면', '내장상동']);
const TOWN_SUFFIX = '초등|초|중학|중|고등|고|작은도서관|주민|행복센터|우체국|보건지소|지역아동|경로당|노인|복지|파출소|농협|마을|유치원|체육관|문화의집';
const TOWN_RE = {};
for (const [region, towns] of Object.entries(TOWNS)) {
  TOWN_RE[region] = towns.map((t) => {
    const base = t.slice(0, -1);
    const pat = TOWN_STRICT.has(t) ? t : `${base}(?:${t.slice(-1)}|${TOWN_SUFFIX})`;
    return [t, new RegExp(`(?:(?<![가-힣])|(?<=고창|정읍))${pat}`)];
  });
}
function detectTown(region, text) {
  for (const [t, re] of TOWN_RE[region] || []) if (re.test(text || '')) return t;
  return '';
}

const SOURCES = [
  { id: 'bokun', region: '고창군', name: '노인복지관' },
  { id: 'gochang_job', region: '고창군', name: '군청 채용' },
  { id: 'gochang_notice', region: '고창군', name: '군청 고시' },
  { id: 'gochang_board', region: '고창군', name: '군청 공지' },
  { id: 'health', region: '고창군', name: '보건소' },
  { id: 'daangn', region: '고창군', name: '당근알바' },
  { id: 'gochang_family', region: '고창군', name: '가족센터 채용' },
  { id: 'gochang_jobs', region: '고창군', name: '군청 구인등록' },
  { id: 'gochang_nanum', region: '고창군', name: '자원봉사센터' },
  { id: 'gochang_welfare', region: '고창군', name: '군청 복지알림' },
  { id: 'gochang_town', region: '고창군', name: '읍면소식' },
  { id: 'gochang_lib', region: '고창군', name: '도서관 공지' },
  { id: 'gochang_lib_event', region: '고창군', name: '도서관 행사' },
  { id: 'gochang_culture', region: '고창군', name: '문화도시센터' },
  { id: 'gochang_culture_job', region: '고창군', name: '문화관광재단 채용' },
  { id: 'gochang_maeul', region: '고창군', name: '공동체지원센터' },
  { id: 'gochang_edu', region: '고창군', name: '교육지원청 강사·채용' },
  { id: 'jeongeup_news', region: '정읍시', name: '시청 새소식' },
  { id: 'jeongeup_notice', region: '정읍시', name: '시청 고시공고' },
  { id: 'jeongeup_org', region: '정읍시', name: '기관단체소식' },
  { id: 'jeongeup_lll', region: '정읍시', name: '평생학습관' },
  { id: 'jeongeup_women', region: '정읍시', name: '여성문화관' },
  { id: 'jeongeup_jjb', region: '정읍시', name: '장애인복지관' },
  { id: 'jeongeup_family', region: '정읍시', name: '가족센터 채용' },
  { id: 'jeongeup_edu', region: '정읍시', name: '교육지원청 강사·채용' },
  { id: 'daangn_je', region: '정읍시', name: '당근알바' },
];

const DAANGN_QUERIES = ['강사', '실버', '시니어', '어르신'];

const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·',
  hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', ndash: '–',
  mdash: '—', bull: '•', laquo: '«', raquo: '»', copy: '©', reg: '®',
  trade: '™', times: '×', lrm: '', rlm: '', zwj: '', zwnj: '',
};

function decodeEntities(s) {
  // 두 번 인코딩된 경우(&amp;lt;)도 처리하려고 최대 3번 반복
  for (let i = 0; i < 3; i++) {
    const before = s;
    s = s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] === '#') {
        const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        try { return String.fromCodePoint(code); } catch { return m; }
      }
      const v = NAMED[e.toLowerCase()];
      return v === undefined ? m : v;
    });
    if (s === before) break;
  }
  return s;
}

function cleanText(s) {
  return decodeEntities(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function fetchHtml(url) {
  return (await fetchPage(url)).text;
}

// 페이지와 (리다이렉트 뒤) 최종 주소
async function fetchPage(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.8',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  return { url: res.url, text: new TextDecoder('utf-8').decode(buf) };
}

// 그누보드 게시판 (고창군노인복지관, 정읍시장애인종합복지관)
async function fetchGnuboard({ base, table, keyPrefix, sourceId }) {
  const html = await fetchHtml(`${base}/bbs/board.php?bo_table=${table}`);
  const re = new RegExp(`href="[^"]*bo_table=${table}&(?:amp;)?wr_id=(\\d+)[^"]*"[^>]*>\\s*([^<]+?)\\s*<`, 'g');
  const seen = new Set();
  const out = [];
  let m;
  while ((m = re.exec(html))) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    const title = cleanText(m[2]);
    if (!title) continue;
    out.push({ key: `${keyPrefix}:${id}`, source: sourceId, title, link: `${base}/bbs/board.php?bo_table=${table}&wr_id=${id}` });
  }
  return out;
}

// 1. 고창군노인복지관
const fetchBokun = () => fetchGnuboard({ base: 'http://bokun.or.kr', table: 'sub04_01', keyPrefix: 'bokun', sourceId: 'bokun' });

// 가족센터 (familynet.or.kr, 전국 가족센터 공통 홈페이지) 채용공고 게시판
async function fetchFamilynet({ host, sourceId }) {
  const path = '/center/lay1/bbs/S295T311C313/A/7';
  const html = await fetchHtml(`https://${host}.familynet.or.kr${path}/list.do`);
  const seen = new Set();
  const out = [];
  for (const m of html.matchAll(/href="[^"]*view\.do\?article_seq=(\d+)[^"]*"[^>]*>([\s\S]*?)<\/a>/g)) {
    const id = m[1];
    if (seen.has(id)) continue;
    const title = cleanText(m[2]).replace(/\s*\d{4}-\d{2}-\d{2}\s*$/, '').trim();
    if (!title) continue;
    seen.add(id);
    out.push({ key: `family-${host}:${id}`, source: sourceId, title, link: `https://${host}.familynet.or.kr${path}/view.do?article_seq=${id}` });
  }
  return out;
}

// 2, 3. 고창군청 게시판
function cleanGochangTitle(raw) {
  let t = cleanText(raw);
  t = t.replace(/^\[\d*\]\s*(-->)?\s*/, '');
  t = t.replace(/\s*첨부파일 있음.*$/, '');
  t = t.replace(/\s*\[[^\]]*\]\s*작성일.*$/, '');
  t = t.replace(/\s*(작성일|등록일)\s*:.*$/, '');
  t = t.replace(/\s*고창군\S*\s*(공고|고시)\s*제.*$/, '');
  return t.trim();
}

// 시·군청 게시판 (고창군청·정읍시청이 같은 홈페이지 프로그램을 씀)
// site: '' = 본 사이트, '/health' = 보건소. linkMenuCd: 글 보기 링크에 쓸 메뉴 (리다이렉트 뒤 메뉴)
async function fetchGochang(sourceId, menuCd, boardId, site = '', linkMenuCd) {
  return fetchCityBoard({ host: 'www.gochang.go.kr', ext: 'gochang', keyPrefix: 'gochang', sourceId, menuCd, boardId, site, linkMenuCd });
}

async function fetchCityBoard({ host, ext, keyPrefix, sourceId, menuCd, boardId, site = '', linkMenuCd, pages = 1 }) {
  const first = await fetchPage(`https://${host}${site}/index.${ext}?menuCd=${menuCd}`);
  const finalUrl = first.url;
  let html = first.text;
  // 글이 많이 올라오는 게시판은 2쪽 이상도 읽음
  for (let p = 2; p <= pages; p++) {
    html += await fetchHtml(`https://${host}${site}/board/list.${ext}?boardId=${boardId}&menuCd=${menuCd}&startPage=${p}`);
  }
  // 글 링크에는 리다이렉트된 뒤의 메뉴 번호를 씀 (주어지지 않았을 때)
  if (!linkMenuCd) linkMenuCd = (finalUrl.match(/menuCd=(DOM_\d+)/) || [])[1] || menuCd;
  const re = new RegExp(`href="[^"]*boardId=${boardId}[^"]*dataSid=(\\d+)[^"]*"[^>]*>([\\s\\S]*?)</a>`, 'g');
  const seen = new Set();
  const out = [];
  let m;
  while ((m = re.exec(html))) {
    const sid = m[1];
    if (seen.has(sid)) continue;
    const title = cleanGochangTitle(m[2]);
    if (!title) continue;
    seen.add(sid);
    out.push({
      key: `${keyPrefix}:${sid}`,
      source: sourceId,
      title,
      townText: cleanText(m[2]), // 작성 부서(예: 대산면주민행복센터)까지 포함
      link: `https://${host}${site}/board/view.${ext}?boardId=${boardId}&menuCd=${linkMenuCd}&dataSid=${sid}`,
    });
  }
  return out;
}

// 정읍시 고시공고 (새올 전자민원 시스템: POST로 목록 조회)
const EMINWON = 'http://eminwon.jeongeup.go.kr/emwp/gov/mogaha/ntis/web/ofr/action/OfrAction.do';
const EMINWON_COMMON = 'jndinm=OfrNotAncmtEJB&context=NTIS&homepage_pbs_yn=Y&subCheck=N&not_ancmt_se_code=01,02,03,04,05,06,07&title=%EA%B3%A0%EC%8B%9C%EA%B3%B5%EA%B3%A0&initValue=Y&countYn=Y';
const eminwonLink = (id) =>
  `${EMINWON}?${EMINWON_COMMON}&method=selectOfrNotAncmt&methodnm=selectOfrNotAncmtRegst&ofr_pageSize=10&not_ancmt_mgt_no=${id}`;

async function fetchJeongeupNotice() {
  const body =
    `${EMINWON_COMMON}&method=selectListOfrNotAncmt&methodnm=selectListOfrNotAncmtHomepage&ofr_pageSize=30` +
    '&epcCheck=&pageIndex=&not_ancmt_mgt_no=&cha_dep_code_nm=&list_gubun=&not_ancmt_sj=&not_ancmt_cn=&dept_nm=&cgg_code=' +
    '&yyyy=&yyyymmdd=&recent_mm=&last_mm=&nodate_recent_mm=&nodate_last_mm=&not_ancmt_reg_no=&Key=B_Subject&temp=';
  const res = await fetch(EMINWON, {
    method: 'POST',
    headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  const out = [];
  const seen = new Set();
  const rowRe = /<tr[^>]*>(?:(?!<tr)[\s\S])*?searchDetail\('(\d+)'\)[\s\S]*?<\/tr>/g;
  let m;
  while ((m = rowRe.exec(html))) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    const tds = [...m[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((x) => cleanText(x[1]));
    let title = tds[2] || '';
    // 목록에서 제목이 "..."로 잘리면 글을 열어 전체 제목을 가져옴
    if (/(\.\.\.|…)$/.test(title)) {
      try {
        const d = await fetchHtml(eminwonLink(id));
        const full = d.match(/>\s*제\s*목\s*<\/t[hd]>\s*<td[^>]*>([\s\S]*?)<\/td>/);
        if (full && cleanText(full[1])) title = cleanText(full[1]);
      } catch { /* 잘린 제목 그대로 */ }
      await sleep(200);
    }
    if (!title) continue;
    out.push({ key: `jeongeup-ofr:${id}`, source: 'jeongeup_notice', title, link: eminwonLink(id) });
  }
  return out;
}

// 당근알바
async function fetchDaangn(sourceId = 'daangn', regionId = 2720) {
  const seen = new Set();
  const out = [];
  for (let i = 0; i < DAANGN_QUERIES.length; i++) {
    if (i > 0) await sleep(1000 + Math.random() * 1000);
    const q = encodeURIComponent(DAANGN_QUERIES[i]);
    const html = await fetchHtml(`https://jobs.daangn.com/s?regionId=${regionId}&query=${q}`);
    const re = /href="(\/job-posts\/[^"]+)"[\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>/g;
    let m;
    while ((m = re.exec(html))) {
      const path = decodeEntities(m[1]);
      const idPart = path.split('?')[0].split('-').pop();
      if (!idPart || seen.has(idPart)) continue;
      seen.add(idPart);
      const title = cleanText(m[2]);
      if (!title) continue;
      out.push({
        key: `daangn:${idPart}`,
        source: sourceId,
        title,
        link: `https://jobs.daangn.com${path}`,
      });
    }
  }
  return out;
}

// 전북교육청 교육지원청 게시판 (office.jbedu.kr): 학교 방과후·외부강사 채용 공고가 올라옴
async function fetchJbedu({ office, codes, sourceId }) {
  const out = [];
  const seen = new Set();
  for (const code of codes) {
    const html = await fetchHtml(`https://office.jbedu.kr/${office}/${code}/index.do`);
    const re = new RegExp(`href="[^"]*/${office}/${code}/view/(\\d+)\\.do[^"]*"[^>]*>([\\s\\S]*?)</a>`, 'g');
    for (const m of html.matchAll(re)) {
      if (seen.has(m[1])) continue;
      const title = cleanText(m[2]);
      if (!title) continue;
      seen.add(m[1]);
      out.push({ key: `jbedu-${office}:${m[1]}`, source: sourceId, title, link: `https://office.jbedu.kr/${office}/${code}/view/${m[1]}.do` });
    }
  }
  return out;
}

const FETCHERS = {
  bokun: fetchBokun,
  gochang_job: () => fetchGochang('gochang_job', 'DOM_000000104003005002', 'BBS_0000083'),
  gochang_notice: () => fetchGochang('gochang_notice', 'DOM_000000102003007000', 'BBS_0000180'),
  gochang_board: () => fetchGochang('gochang_board', 'DOM_000000102001001000', 'BBS_0000083'),
  health: () => fetchGochang('health', 'DOM_000001505001000000', 'BBS_0000083', '/health', 'DOM_000001505001001000'),
  daangn: () => fetchDaangn('daangn', 2720), // 전북 고창군 고창읍
  jeongeup_news: () =>
    fetchCityBoard({ host: 'www.jeongeup.go.kr', ext: 'jeongeup', keyPrefix: 'jeongeup', sourceId: 'jeongeup_news', menuCd: 'DOM_000000101001001000', boardId: 'BBS_0000012' }),
  jeongeup_notice: fetchJeongeupNotice,
  daangn_je: () => fetchDaangn('daangn_je', 2601), // 전북 정읍시 수성동
  // 고창 추가
  gochang_family: () => fetchFamilynet({ host: 'gochang', sourceId: 'gochang_family' }),
  gochang_jobs: () => fetchGochang('gochang_jobs', 'DOM_000000104003005007', 'BBS_0000138'),
  gochang_nanum: () => fetchGochang('gochang_nanum', 'DOM_000001708001000000', 'BBS_0000083', '/nanum'),
  gochang_welfare: () => fetchGochang('gochang_welfare', 'DOM_000000104001011000', 'BBS_0000083'),
  // 정읍 추가
  jeongeup_org: () => jeongeupBoard('jeongeup_org', 'DOM_000000101001006000', 'BBS_0000016'),
  jeongeup_lll: () => jeongeupBoard('jeongeup_lll', 'DOM_000000103001001009', 'BBS_0000033'),
  jeongeup_women: () => jeongeupBoard('jeongeup_women', 'DOM_000000103006004005', 'BBS_0000047'),
  jeongeup_jjb: () => fetchGnuboard({ base: 'https://www.jjb.or.kr', table: 'sub0201', keyPrefix: 'jjb', sourceId: 'jeongeup_jjb' }),
  jeongeup_family: () => fetchFamilynet({ host: 'jeongeup', sourceId: 'jeongeup_family' }),
  // 읍면·도서관·문화·교육 (1.4.0)
  gochang_town: () => fetchCityBoard({ host: 'www.gochang.go.kr', ext: 'gochang', keyPrefix: 'gochang', sourceId: 'gochang_town', menuCd: 'DOM_000000102001003000', boardId: 'BBS_0000062', pages: 3 }),
  gochang_lib: () => fetchGochang('gochang_lib', 'DOM_000000906001000000', 'BBS_0000083', '/library'),
  gochang_lib_event: () => fetchGochang('gochang_lib_event', 'DOM_000000906004000000', 'BBS_0000106', '/library'),
  gochang_culture: () => fetchGnuboard({ base: 'http://gccc23.co.kr', table: 'gccc23_no', keyPrefix: 'gccc23', sourceId: 'gochang_culture' }),
  gochang_culture_job: () => fetchGnuboard({ base: 'http://gccc23.co.kr', table: 'recruit', keyPrefix: 'gccc23r', sourceId: 'gochang_culture_job' }),
  gochang_maeul: () => fetchGnuboard({ base: 'https://gochangmaeul.kr', table: 'm03_01', keyPrefix: 'gcmaeul', sourceId: 'gochang_maeul' }),
  gochang_edu: () => fetchJbedu({ office: 'gce', codes: ['M01050701', 'MABBDAEAC'], sourceId: 'gochang_edu' }),
  jeongeup_edu: () => fetchJbedu({ office: 'jbjue', codes: ['M01070501', 'M010701'], sourceId: 'jeongeup_edu' }),
};

function jeongeupBoard(sourceId, menuCd, boardId) {
  return fetchCityBoard({ host: 'www.jeongeup.go.kr', ext: 'jeongeup', keyPrefix: 'jeongeup', sourceId, menuCd, boardId });
}

// ---------- 마감일 ----------
function pageText(html) {
  return decodeEntities(
    html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]*>/g, ' ')
  ).replace(/\s+/g, ' ');
}

function ymd(y, m, d) {
  if (!(y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// 본문 글에서 마감일(YYYY-MM-DD) 찾기
function parseDeadline(text, refYear) {
  const label = /(접수\s*마감|모집\s*마감|신청\s*마감|마감\s*일(?:시)?|접수\s*기간|모집\s*기간|신청\s*기간|접수\s*기한|신청\s*기한|제출\s*기한|접수\s*일시|원서\s*접수)/g;
  const dateRe = /(?:(\d{4})\s*[년.\-/]\s*)?(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?/g;
  let m;
  while ((m = label.exec(text))) {
    let seg = text.slice(m.index + m[0].length, m.index + m[0].length + 110);
    // 다음 항목(면접, 발표 등)이 나오면 거기서 자름
    const stop = seg.search(/면\s*접|발\s*표|합\s*격|서류\s*심사|[◯❍○■□※▶]|\s\d\s*\.\s+[가-힣]/);
    if (stop > 0) seg = seg.slice(0, stop);
    const dates = [];
    let lastYear = refYear;
    let d;
    dateRe.lastIndex = 0;
    while ((d = dateRe.exec(seg))) {
      const y = d[1] ? Number(d[1]) : lastYear;
      lastYear = y;
      const v = ymd(y, Number(d[2]), Number(d[3]));
      if (v) dates.push({ v, at: d.index });
    }
    if (!dates.length) continue;
    const tilde = seg.search(/~|∼|～|부터/);
    let pick = tilde >= 0 ? dates.find((x) => x.at > tilde) : null;
    if (!pick) pick = dates.length > 1 && tilde >= 0 ? dates[dates.length - 1] : dates[0];
    // 시작일보다 앞이면(연도 넘어감) 1년 더함
    if (dates[0] && pick.v < dates[0].v) pick = { v: ymd(Number(pick.v.slice(0, 4)) + 1, Number(pick.v.slice(5, 7)), Number(pick.v.slice(8, 10))) };
    return pick.v;
  }
  return null;
}

// 본문 글에서 게시일(작성일·등록일, YYYY-MM-DD) 찾기
function parsePosted(text) {
  const re = /(?:작성\s*일|등록\s*일|게시\s*일)(?:\s*자|\s*시)?\s*[:：]?\s*(\d{4}|\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/g;
  const tomorrow = Date.now() + 86400000;
  let m;
  while ((m = re.exec(text))) {
    const y = m[1].length === 2 ? 2000 + Number(m[1]) : Number(m[1]);
    const v = ymd(y, Number(m[2]), Number(m[3]));
    if (v && Date.parse(v) <= tomorrow) return v;
  }
  return null;
}

// 페이지에서 게시일 찾기: '작성일' 글자 없이 날짜만 있는 사이트는 HTML 모양으로 찾고, 나머지는 본문 글에서
function parsePostedHtml(html) {
  const m =
    // 공동체지원센터: <span itemprop="datePublished" content="2026-04-21KST17:30:57">
    html.match(/itemprop="datePublished"\s+content="(\d{4})-(\d{2})-(\d{2})/) ||
    // 문화도시센터: <ul class="ul bo_v_info"> ... <li>26-12-08 14:53</li>
    html.match(/bo_v_info"[\s\S]{0,400}?<li>\s*(\d{2}|\d{4})-(\d{2})-(\d{2})\s+\d{2}:\d{2}\s*<\/li>/) ||
    // 당근(구조화 데이터가 없는 글): 설명 끝의 "· 2026.12.16 등록"
    html.match(/·\s*(\d{4})\.(\d{1,2})\.(\d{1,2})\s*등록"/);
  if (m) {
    const v = ymd(m[1].length === 2 ? 2000 + Number(m[1]) : Number(m[1]), Number(m[2]), Number(m[3]));
    if (v) return v;
  }
  return parsePosted(pageText(html));
}

function isoToYmd(s) {
  const dt = new Date(s);
  return isNaN(dt) ? null : ymd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
}

// 글 하나의 마감일·게시일 확인. 반환: { deadline: 'YYYY-MM-DD'|null, closed: bool, posted: 'YYYY-MM-DD'|null }
async function fetchDeadline(item) {
  const html = await fetchHtml(item.link);
  if (item.source.startsWith('daangn')) {
    const closed = /closed:!0/.test(html);
    const vt = html.match(/"validThrough"\s*:\s*"([^"]+)"/);
    const dp = html.match(/"datePosted"\s*:\s*"([^"]+)"/);
    return { deadline: vt ? isoToYmd(vt[1]) : null, closed, posted: (dp && isoToYmd(dp[1])) || parsePostedHtml(html) };
  }
  const text = pageText(html);
  const year = (text.match(/(20\d{2})\s*[.\-년]/) || [])[1];
  return { deadline: parseDeadline(text, Number(year) || new Date().getFullYear()), closed: false, posted: parsePostedHtml(html) };
}

function matchesKeywords(title, keywords) {
  const t = title.toLowerCase();
  return keywords.some((k) => k && t.includes(k.toLowerCase()));
}

// 모든 소스 확인. 반환: { items: [...필터 통과], status: { [id]: { ok, count, matched, error } } }
async function fetchAll(keywords, onlyIds) {
  const status = {};
  const items = [];
  const LIST = onlyIds ? SOURCES.filter((x) => onlyIds.includes(x.id)) : SOURCES;
  // 동시에 3곳씩만 (한 사이트에 요청이 몰리면 빈 응답이 올 때가 있음). 실패하거나 0개면 한 번 더 시도.
  const results = new Array(LIST.length);
  let next = 0;
  const worker = async () => {
    while (next < LIST.length) {
      const idx = next++;
      const s = LIST[idx];
      let r;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          r = { s, list: await FETCHERS[s.id]() };
          if (r.list.length > 0) break;
        } catch (e) {
          r = { s, error: e };
        }
        await sleep(1500);
      }
      results[idx] = r;
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  for (const { s, list, error } of results) {
    if (error) {
      status[s.id] = { ok: false, count: 0, matched: 0, error: String(error.message || error) };
      continue;
    }
    for (const it of list) {
      it.town = detectTown(s.region, it.townText || it.title);
      delete it.townText;
    }
    const matched = list.filter((it) => matchesKeywords(it.title, keywords));
    status[s.id] = { ok: true, count: list.length, matched: matched.length, all: list };
    items.push(...matched);
  }
  return { items, status };
}

// 2개월 지난 공고인지: 게시일 기준, 게시일을 모르면 마감일 기준 (둘 다 모르면 지우지 않음)
const KEEP_MONTHS = 2;
function isExpired(it, now = new Date()) {
  const cut = new Date(now);
  cut.setMonth(cut.getMonth() - KEEP_MONTHS);
  if (cut.getDate() !== now.getDate()) cut.setDate(0); // 4월 30일의 두 달 전처럼 없는 날짜면 그 달 마지막 날로
  const cutStr = ymd(cut.getFullYear(), cut.getMonth() + 1, cut.getDate());
  const ref = it.posted || it.deadline;
  return !!ref && ref < cutStr;
}

module.exports = { REGIONS, TOWNS, detectTown, SOURCES, fetchAll, fetchDeadline, parseDeadline, parsePosted, isExpired, KEEP_MONTHS, decodeEntities, cleanText, matchesKeywords, sleep };
