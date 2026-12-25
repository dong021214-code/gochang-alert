// 고창·정읍 말고 더 고를 수 있는 지역 (전북·전남). 여기 한 줄을 넣으면 scraper.js가 출처를 만든다.
// ofr: 시·군청 고시공고(eminwon.<slug>.go.kr) 접속 방식, family: 가족센터 채용 게시판이 있는지, edu: [교육지원청, 채용 게시판 번호...]
// 당근알바는 넣지 않는다: 여러 지역을 한꺼번에 물어보면 접속을 막는다.
'use strict';

const JEONBUK = [
  { name: '전주시', slug: 'jeonju', ofr: 'https', family: true, edu: ['jeonjuedu', 'M01050901', 'M01050902'], towns: '중앙동 풍남동 노송동 완산동 동서학동 서서학동 중화산동 서신동 평화동 삼천동 효자동 진북동 인후동 덕진동 금암동 팔복동 우아동 호성동 송천동 조촌동 여의동 혁신동' },
  { name: '군산시', slug: 'gunsan', ofr: 'https', edu: ['jbgse', 'M01040301'], towns: '옥구읍 옥산면 회현면 임피면 서수면 대야면 개정면 성산면 나포면 옥도면 옥서면 해신동 월명동 신풍동 삼학동 중앙동 흥남동 조촌동 경암동 구암동 개정동 수송동 나운동 소룡동 미성동' },
  { name: '익산시', slug: 'iksan', ofr: 'https', family: true, edu: ['jbise', 'M01040201'], towns: '함열읍 오산면 황등면 함라면 웅포면 성당면 용안면 낭산면 망성면 여산면 금마면 왕궁면 춘포면 삼기면 용동면 중앙동 평화동 인화동 동산동 마동 남중동 모현동 송학동 영등동 어양동 신동 팔봉동 삼성동' },
  { name: '남원시', slug: 'namwon', ofr: 'http', family: true, edu: ['jbnwe', 'M010504'], towns: '운봉읍 주천면 수지면 송동면 주생면 금지면 대강면 대산면 사매면 덕과면 보절면 산동면 이백면 아영면 산내면 인월면 동충동 죽항동 노암동 금동 왕정동 향교동 도통동' },
  { name: '김제시', slug: 'gimje', ofr: 'https', family: true, edu: ['jbgje', 'M01060201'], towns: '만경읍 죽산면 백산면 용지면 백구면 부량면 공덕면 청하면 성덕면 진봉면 금구면 봉남면 황산면 금산면 광활면 요촌동 신풍동 검산동 교월동' },
  { name: '완주군', slug: 'wanju', ofr: 'https', family: true, edu: ['jbwje', 'M01040601'], towns: '봉동읍 삼례읍 용진읍 이서면 상관면 소양면 구이면 고산면 비봉면 운주면 화산면 동상면 경천면' },
  { name: '진안군', slug: 'jinan', ofr: 'https', family: true, edu: ['jbjae', 'M01070601'], towns: '진안읍 용담면 안천면 동향면 상전면 백운면 성수면 마령면 부귀면 정천면 주천면' },
  { name: '무주군', slug: 'muju', ofr: 'https', family: true, edu: ['jbmje', 'M010702'], towns: '무주읍 무풍면 설천면 적상면 안성면 부남면' },
  { name: '장수군', slug: 'jangsu', ofr: 'https', family: true, edu: ['jbjse', 'M010405'], towns: '장수읍 산서면 번암면 장계면 천천면 계남면 계북면' },
  { name: '임실군', slug: 'imsil', ofr: 'https', family: true, edu: ['jbime', 'M010311'], towns: '임실읍 청웅면 운암면 신평면 성수면 오수면 신덕면 삼계면 관촌면 강진면 덕치면 지사면' },
  { name: '순창군', slug: 'sunchang', ofr: 'http', family: true, edu: ['jbsce', 'M01050501'], towns: '순창읍 인계면 동계면 적성면 유등면 풍산면 금과면 팔덕면 복흥면 쌍치면 구림면' },
  { name: '부안군', slug: 'buan', ofr: 'https', family: true, edu: ['jbbae', 'M01070801'], towns: '부안읍 주산면 동진면 행안면 계화면 보안면 변산면 진서면 백산면 상서면 하서면 줄포면 위도면' },
];

const JEONNAM = [
  { name: '목포시', slug: 'mokpo', ofr: 'https', family: true, edu: ['mped', 10071], towns: '용당동 연동 산정동 대성동 목원동 동명동 삼학동 만호동 유달동 죽교동 이로동 북항동 용해동 연산동 원산동 상동 하당동 신흥동 삼향동 옥암동 부흥동 부주동' },
  { name: '여수시', slug: 'yeosu', ofr: 'https', family: true, edu: ['ysed', 10870, 10925], towns: '돌산읍 소라면 율촌면 화양면 남면 화정면 삼산면 동문동 한려동 중앙동 충무동 광림동 서강동 대교동 국동 월호동 여서동 문수동 미평동 둔덕동 만덕동 쌍봉동 시전동 여천동 주삼동 삼일동 묘도동' },
  { name: '순천시', slug: 'suncheon', ofr: 'https', family: true, edu: ['sced', 11317], towns: '승주읍 해룡면 서면 황전면 월등면 주암면 송광면 외서면 낙안면 별량면 상사면 향동 매곡동 삼산동 조곡동 덕연동 풍덕동 남제동 저전동 장천동 중앙동 도사동 왕조동' },
  { name: '나주시', slug: 'naju', ofr: 'https', edu: ['njed', 11823, 11822, 11821], towns: '남평읍 세지면 왕곡면 반남면 공산면 동강면 다시면 문평면 노안면 금천면 산포면 다도면 봉황면 빛가람동 송월동 영강동 금남동 성북동 영산동 이창동' },
  { name: '광양시', slug: 'gwangyang', ofr: 'https', family: true, edu: ['gyed', 12248], towns: '광양읍 봉강면 옥룡면 옥곡면 진상면 진월면 다압면 중마동 골약동 광영동 태인동 금호동' },
  { name: '담양군', slug: 'damyang', family: true, edu: ['dyed', 12558], towns: '담양읍 봉산면 고서면 가사문학면 창평면 대덕면 무정면 금성면 용면 월산면 수북면 대전면' },
  { name: '곡성군', slug: 'gokseong', ofr: 'https', family: true, edu: ['gsed', 12900], towns: '곡성읍 오곡면 삼기면 석곡면 목사동면 죽곡면 고달면 옥과면 입면 겸면 오산면' },
  { name: '구례군', slug: 'gurye', ofr: 'http', family: true, edu: ['kred', 13160], towns: '구례읍 문척면 간전면 토지면 마산면 광의면 용방면 산동면' },
  { name: '고흥군', slug: 'goheung', ofr: 'https', family: true, edu: ['ghed', 13500], towns: '고흥읍 도양읍 풍양면 도덕면 금산면 도화면 포두면 봉래면 동일면 점암면 영남면 과역면 남양면 동강면 대서면 두원면' },
  { name: '보성군', slug: 'boseong', ofr: 'https', edu: ['bsed', 13846], towns: '보성읍 벌교읍 조성면 노동면 미력면 겸백면 율어면 복내면 문덕면 득량면 회천면 웅치면' },
  { name: '화순군', slug: 'hwasun', ofr: 'https', edu: ['hsed', 14192], towns: '화순읍 한천면 춘양면 청풍면 이양면 능주면 도곡면 도암면 이서면 백아면 동복면 사평면 동면' },
  { name: '장흥군', slug: 'jangheung', ofr: 'https', edu: ['jhed', 14647], towns: '장흥읍 관산읍 대덕읍 용산면 안양면 장동면 장평면 유치면 부산면 회진면' },
  { name: '강진군', slug: 'gangjin', ofr: 'https', family: true, edu: ['gjed', 15016], towns: '강진읍 군동면 칠량면 대구면 도암면 신전면 성전면 작천면 병영면 마량면 옴천면' },
  { name: '해남군', slug: 'haenam', ofr: 'https', family: true, edu: ['hned', 15284], towns: '해남읍 삼산면 화산면 현산면 송지면 북평면 북일면 옥천면 계곡면 마산면 황산면 산이면 문내면 화원면' },
  { name: '영암군', slug: 'yeongam', ofr: 'https', family: true, edu: ['yaed', 18113], towns: '영암읍 삼호읍 덕진면 금정면 신북면 시종면 도포면 군서면 서호면 학산면 미암면' },
  { name: '무안군', slug: 'muan', ofr: 'https', family: true, edu: ['maed', 15624], towns: '삼향읍 무안읍 일로읍 몽탄면 청계면 현경면 망운면 해제면 운남면' },
  { name: '함평군', slug: 'hampyeong', ofr: 'https', edu: ['hped', 15937], towns: '함평읍 손불면 신광면 학교면 엄다면 대동면 나산면 해보면 월야면' },
  { name: '영광군', slug: 'yeonggwang', family: true, edu: ['yged', 16354], towns: '영광읍 백수읍 홍농읍 대마면 묘량면 불갑면 군서면 군남면 염산면 법성면 낙월면' },
  { name: '장성군', slug: 'jangseong', edu: ['jsed', 16630, 16748], towns: '장성읍 진원면 남면 동화면 삼서면 삼계면 황룡면 서삼면 북일면 북이면 북하면' },
  { name: '완도군', slug: 'wando', ofr: 'https', family: true, edu: ['wded', 16995], towns: '완도읍 금일읍 노화읍 군외면 신지면 고금면 약산면 청산면 소안면 금당면 보길면 생일면' },
  { name: '진도군', slug: 'jindo', ofr: 'https', family: true, edu: ['jded', 17294], towns: '진도읍 군내면 고군면 의신면 임회면 지산면 조도면' },
  { name: '신안군', slug: 'shinan', ofr: 'https', family: true, edu: ['saed', 17630], towns: '지도읍 압해읍 증도면 임자면 자은면 비금면 도초면 흑산면 하의면 신의면 장산면 안좌면 팔금면 암태면' },
];

module.exports = { JEONBUK, JEONNAM };
