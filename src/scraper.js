// 고창 공고 수집기 (main 프로세스 / Node에서 실행)
'use strict';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const SOURCES = [
  { id: 'bokun', name: '노인복지관' },
  { id: 'gochang_job', name: '군청 채용' },
  { id: 'gochang_notice', name: '군청 고시' },
  { id: 'gochang_board', name: '군청 공지' },
  { id: 'health', name: '보건소' },
  { id: 'daangn', name: '당근알바' },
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
  return new TextDecoder('utf-8').decode(buf);
}

// 1. 고창군노인복지관
async function fetchBokun() {
  const html = await fetchHtml('http://bokun.or.kr/bbs/board.php?bo_table=sub04_01');
  const re = /href="[^"]*bo_table=sub04_01&(?:amp;)?wr_id=(\d+)[^"]*"[^>]*>\s*([^<]+?)\s*</g;
  const seen = new Set();
  const out = [];
  let m;
  while ((m = re.exec(html))) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    const title = cleanText(m[2]);
    if (!title) continue;
    out.push({
      key: `bokun:${id}`,
      source: 'bokun',
      title,
      link: `http://bokun.or.kr/bbs/board.php?bo_table=sub04_01&wr_id=${id}`,
    });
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

// site: '' = 군청 본 사이트, '/health' = 보건소. linkMenuCd: 글 보기 링크에 쓸 메뉴 (리다이렉트 뒤 메뉴)
async function fetchGochang(sourceId, menuCd, boardId, site = '', linkMenuCd = menuCd) {
  const html = await fetchHtml(`https://www.gochang.go.kr${site}/index.gochang?menuCd=${menuCd}`);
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
      key: `gochang:${sid}`,
      source: sourceId,
      title,
      link: `https://www.gochang.go.kr${site}/board/view.gochang?boardId=${boardId}&menuCd=${linkMenuCd}&dataSid=${sid}`,
    });
  }
  return out;
}

// 4. 당근알바
async function fetchDaangn() {
  const seen = new Set();
  const out = [];
  for (let i = 0; i < DAANGN_QUERIES.length; i++) {
    if (i > 0) await sleep(1000 + Math.random() * 1000);
    const q = encodeURIComponent(DAANGN_QUERIES[i]);
    const html = await fetchHtml(`https://jobs.daangn.com/s?regionId=2720&query=${q}`);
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
        source: 'daangn',
        title,
        link: `https://jobs.daangn.com${path}`,
      });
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
  daangn: fetchDaangn,
};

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

// 글 하나의 마감일 확인. 반환: { deadline: 'YYYY-MM-DD'|null, closed: bool }
async function fetchDeadline(item) {
  const html = await fetchHtml(item.link);
  if (item.source === 'daangn') {
    const closed = /closed:!0/.test(html);
    const vt = html.match(/"validThrough"\s*:\s*"([^"]+)"/);
    let deadline = null;
    if (vt) {
      const dt = new Date(vt[1]);
      if (!isNaN(dt)) deadline = ymd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
    }
    return { deadline, closed };
  }
  const text = pageText(html);
  const year = (text.match(/(20\d{2})\s*[.\-년]/) || [])[1];
  return { deadline: parseDeadline(text, Number(year) || new Date().getFullYear()), closed: false };
}

function matchesKeywords(title, keywords) {
  const t = title.toLowerCase();
  return keywords.some((k) => k && t.includes(k.toLowerCase()));
}

// 모든 소스 확인. 반환: { items: [...필터 통과], status: { [id]: { ok, count, matched, error } } }
async function fetchAll(keywords) {
  const status = {};
  const items = [];
  const results = await Promise.all(
    SOURCES.map(async (s) => {
      try {
        const list = await FETCHERS[s.id]();
        return { s, list };
      } catch (e) {
        return { s, error: e };
      }
    })
  );
  for (const { s, list, error } of results) {
    if (error) {
      status[s.id] = { ok: false, count: 0, matched: 0, error: String(error.message || error) };
      continue;
    }
    const matched = list.filter((it) => matchesKeywords(it.title, keywords));
    status[s.id] = { ok: true, count: list.length, matched: matched.length, all: list };
    items.push(...matched);
  }
  return { items, status };
}

module.exports = { SOURCES, fetchAll, fetchDeadline, parseDeadline, decodeEntities, cleanText, matchesKeywords, sleep };
