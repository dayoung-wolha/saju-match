/* ============================================================
   Saju Match — 만세력 계산 + 연애 해석 엔진
   - 절기(태양황경) 기반 사주 원국 계산 (KST 보정 포함)
   - 일간·오행·신강신약·배우자궁 해석, 찰떡 상대 TOP 3 도출
   화면과 분리된 순수 로직.
   ============================================================ */
const SajuMatch = (() => {
  'use strict';

  const STEMS = ['갑', '을', '병', '정', '무', '기', '경', '신', '임', '계'];
  const STEMS_H = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  const BRANCHES = ['자', '축', '인', '묘', '진', '사', '오', '미', '신', '유', '술', '해'];
  const BRANCHES_H = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  const STEM_EL = ['목', '목', '화', '화', '토', '토', '금', '금', '수', '수'];
  const BRANCH_EL = ['수', '토', '목', '목', '토', '화', '화', '토', '금', '금', '토', '수'];
  const ELEMENTS = ['목', '화', '토', '금', '수'];
  const EL_H = { 목: '木', 화: '火', 토: '土', 금: '金', 수: '水' };
  const EL_IDX = { 목: 0, 화: 1, 토: 2, 금: 3, 수: 4 };
  const EL_NAME = { 목: '나무', 화: '불', 토: '흙', 금: '쇠', 수: '물' };
  const GENERATES = (i) => (i + 1) % 5;   // 목생화 화생토 토생금 금생수 수생목
  const CONTROLS = (i) => (i + 2) % 5;    // 목극토 토극수 수극화 화극금 금극목

  /* ---------- 천문 계산 (Meeus 저정밀 태양 위치) ---------- */
  const rad = (x) => (x * Math.PI) / 180;

  function gregToJD(y, m, d, hours = 0) {
    let Y = y, M = m;
    if (M <= 2) { Y -= 1; M += 12; }
    const A = Math.floor(Y / 100);
    const B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (Y + 4716)) + Math.floor(30.6001 * (M + 1)) + d + B - 1524.5 + hours / 24;
  }

  function solarLongitude(jd) {
    const T = (jd - 2451545.0) / 36525;
    const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
    const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
    const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(rad(M))
      + (0.019993 - 0.000101 * T) * Math.sin(rad(2 * M))
      + 0.000289 * Math.sin(rad(3 * M));
    const omega = 125.04 - 1934.136 * T;
    const lam = L0 + C - 0.00569 - 0.00478 * Math.sin(rad(omega));
    return ((lam % 360) + 360) % 360;
  }

  const TERM_GUESS = {
    285: [1, 5], 300: [1, 20], 315: [2, 4], 330: [2, 19], 345: [3, 5], 0: [3, 20],
    15: [4, 5], 30: [4, 20], 45: [5, 5], 60: [5, 21], 75: [6, 5], 90: [6, 21],
    105: [7, 7], 120: [7, 22], 135: [8, 7], 150: [8, 23], 165: [9, 7], 180: [9, 23],
    195: [10, 8], 210: [10, 23], 225: [11, 7], 240: [11, 22], 255: [12, 7], 270: [12, 21],
  };

  function solarTermJD(year, lon) {
    const g = TERM_GUESS[lon];
    let jd = gregToJD(year, g[0], g[1], 12);
    for (let i = 0; i < 25; i++) {
      let diff = solarLongitude(jd) - lon;
      diff = ((((diff + 180) % 360) + 360) % 360) - 180;
      jd -= diff / 0.98564736;
      if (Math.abs(diff) < 1e-7) break;
    }
    return jd;
  }

  // 1954-03-21 ~ 1961-08-09 는 UTC+8:30
  function koreaOffset(y, m, d) {
    const v = y * 10000 + m * 100 + d;
    if (v >= 19540321 && v <= 19610809) return 8.5;
    return 9;
  }

  const termCache = {};
  function termKST(year, lon) {
    const key = year + ':' + lon;
    if (termCache[key] === undefined) termCache[key] = solarTermJD(year, lon);
    return termCache[key];
  }

  /* ---------- 사주 원국 ---------- */
  // input: {y, m, d, hourBranch: 0~11 | null}
  function natal(input) {
    const sy = input.y, sm = input.m, sd = input.d;
    const off = koreaOffset(sy, sm, sd);
    // 절입 판정은 태어난 시진의 가운데 시각 기준 (시간 모름이면 정오)
    const hourForTerm = (input.hourBranch === null || input.hourBranch === undefined)
      ? 12
      : (input.hourBranch === 0 ? 0.5 : input.hourBranch * 2);
    const jdBirth = gregToJD(sy, sm, sd, hourForTerm) - off / 24;

    // 연주: 입춘 기준
    let sajuYear = sy;
    if (jdBirth < termKST(sy, 315)) sajuYear = sy - 1;
    const yearIdx = ((sajuYear - 4) % 60 + 60) % 60;
    const yearStem = yearIdx % 10;
    const yearBranch = yearIdx % 12;

    // 월주: 절기(절입) 구간 — 사주년도와 그 다음 해의 절입을 모두 모아 가장 늦은 절입을 고른다
    const MONTH_SEQ = [315, 345, 15, 45, 75, 105, 135, 165, 195, 225, 255, 285];
    const MONTH_BRANCH = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 1];
    const starts = [];
    [sajuYear, sajuYear + 1].forEach((yr) => {
      MONTH_SEQ.forEach((lon, k) => starts.push({ jd: termKST(yr, lon), branch: MONTH_BRANCH[k] }));
    });
    starts.sort((a, b) => a.jd - b.jd);
    let monthBranch = starts[0].branch;
    for (const s of starts) {
      if (jdBirth >= s.jd) monthBranch = s.branch;
      else break;
    }
    const monthOrder = (monthBranch - 2 + 12) % 12;
    const monthStem = (yearStem * 2 + 2 + monthOrder) % 10;

    // 일주: 60갑자. 자시(23:00~00:59)는 다음 날 일진
    let dy = sy, dm = sm, dd = sd;
    if (input.hourBranch === 0) {
      const t = new Date(Date.UTC(sy, sm - 1, sd));
      t.setUTCDate(t.getUTCDate() + 1);
      dy = t.getUTCFullYear(); dm = t.getUTCMonth() + 1; dd = t.getUTCDate();
    }
    const jdn = Math.floor(gregToJD(dy, dm, dd, 12) + 0.5);
    const dayIdx = ((jdn + 49) % 60 + 60) % 60;
    const dayStem = dayIdx % 10;
    const dayBranch = dayIdx % 12;

    // 시주
    let hourStem = null, hourBranch = null;
    if (input.hourBranch !== null && input.hourBranch !== undefined) {
      hourBranch = input.hourBranch;
      hourStem = (dayStem * 2 + hourBranch) % 10;
    }

    const pillars = [
      { label: '년주', stem: yearStem, branch: yearBranch },
      { label: '월주', stem: monthStem, branch: monthBranch },
      { label: '일주', stem: dayStem, branch: dayBranch },
      { label: '시주', stem: hourStem, branch: hourBranch },
    ];

    const counts = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
    pillars.forEach((p) => {
      if (p.stem !== null) counts[STEM_EL[p.stem]] += 1;
      if (p.branch !== null) counts[BRANCH_EL[p.branch]] += 1;
    });
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const ratio = {};
    ELEMENTS.forEach((e) => { ratio[e] = total ? (counts[e] / total) * 100 : 0; });

    // 신강·신약 (거친 점수)
    let support = 0, drain = 0;
    const myEl = STEM_EL[dayStem];
    const elScore = (el) => {
      const i = EL_IDX[el];
      if (el === myEl) return { s: 1.0, d: 0 };
      if (GENERATES(i) === EL_IDX[myEl]) return { s: 0.85, d: 0 };
      if (GENERATES(EL_IDX[myEl]) === i) return { s: 0, d: 1.0 };
      if (CONTROLS(i) === EL_IDX[myEl]) return { s: 0, d: 1.05 };
      return { s: 0, d: 1.0 };
    };
    pillars.forEach((p, idx) => {
      const w = idx === 1 ? 1.4 : 1;
      if (p.stem !== null) { const r = elScore(STEM_EL[p.stem]); support += r.s * w; drain += r.d * w; }
      if (p.branch !== null) { const r = elScore(BRANCH_EL[p.branch]); support += r.s * w * 1.1; drain += r.d * w * 1.1; }
    });
    const balance = support - drain;
    const strength = balance > 1.6 ? '신강' : balance < -1.6 ? '신약' : '중화';

    return {
      solar: { y: sy, m: sm, d: sd },
      pillars,
      dayStem, dayBranch,
      myElement: myEl,
      strength,
      counts, total, ratio,
      gz: pillars.map((p) => (p.stem === null ? '' : STEMS[p.stem] + BRANCHES[p.branch])),
      gzHanja: pillars.map((p) => (p.stem === null ? '' : STEMS_H[p.stem] + BRANCHES_H[p.branch])),
      hourBranch,
      sajuYear,
    };
  }

  /* ---------- 해석 데이터 ---------- */
  const STEM_LOVE = [
    { // 갑
      alias: '큰 나무', title: '곧게 뻗는 직진형',
      read: '좋아하면 티가 확 나는 사람. 마음을 정하면 관계를 이끌고 싶어 하고, 애매하게 두는 걸 못 견딥니다.',
      charm: '든든함과 추진력. “이 사람이면 앞으로가 그려진다”는 인상을 줍니다.',
      pitfall: '내 속도에 상대를 맞추려 하면 상대가 지칩니다. 결정을 넘겨주는 연습이 필요합니다.',
    },
    { // 을
      alias: '덩굴과 풀', title: '맞춰주다 서운해지는 섬세형',
      read: '부드럽고 눈치가 빨라 상대에게 잘 맞춰 줍니다. 다만 서운함을 참다가 한 번에 터지는 편.',
      charm: '배려와 유연함. 함께 있으면 사람이 편안해집니다.',
      pitfall: '“괜찮아”가 반복되면 관계가 조용히 식습니다. 서운함은 그날 말하는 게 낫습니다.',
    },
    { // 병
      alias: '태양', title: '불꽃이 큰 표현형',
      read: '감정이 얼굴에 다 보이는 사람. 마음을 숨기지 못해 연애 초반 불꽃이 큽니다.',
      charm: '밝음과 확신. 상대를 자신 있게 끌어당깁니다.',
      pitfall: '기분 기복이 그대로 전해져 상대가 눈치를 봅니다. 열정의 온도를 조절하면 오래 갑니다.',
    },
    { // 정
      alias: '촛불', title: '한 사람에게 깊어지는 다정형',
      read: '분위기와 감정을 섬세하게 읽고, 다정함으로 상대를 감쌉니다. 속마음은 잘 꺼내지 않습니다.',
      charm: '한 사람에게 깊게 집중하는 다정함. 표현이 작아도 오래 남습니다.',
      pitfall: '말하지 않아도 알아주길 바라면 서운함이 쌓입니다. 원하는 걸 말로 꺼내 보세요.',
    },
    { // 무
      alias: '산', title: '한결같은 안정형',
      read: '약속을 지키고 흔들리지 않는 쪽. 다만 표현이 무뚝뚝해 마음이 잘 전달되지 않습니다.',
      charm: '믿음. 함께 있으면 생활이 흔들리지 않습니다.',
      pitfall: '표현을 아끼면 상대는 마음을 모릅니다. 말과 스킨십으로 알려 주세요.',
    },
    { // 기
      alias: '논과 밭', title: '살뜰히 챙기는 배려형',
      read: '세심하고 챙기는 게 많은 사람. 상대의 생활을 구석구석 돌봅니다.',
      charm: '디테일한 배려. 함께 살아가는 감각이 있습니다.',
      pitfall: '과한 챙김이 간섭으로 느껴질 수 있습니다. 상대의 방식도 인정해 주세요.',
    },
    { // 경
      alias: '바위와 칼', title: '쿨하게 확실한 결단형',
      read: '직설적이고 결단이 빠릅니다. 애매한 관계를 못 견뎌 확실한 답을 원합니다.',
      charm: '게임 없는 솔직함. 상대가 안심하고 기댈 수 있습니다.',
      pitfall: '말이 세게 꽂힙니다. 내용은 맞아도 표현을 부드럽게 다듬으면 훨씬 잘 통합니다.',
    },
    { // 신
      alias: '보석과 칼날', title: '기준이 또렷한 감각형',
      read: '예민하고 감각적이며 기준이 높습니다. 마음에 들면 오래 좋아하는 타입.',
      charm: '정갈한 취향과 섬세한 애정 표현.',
      pitfall: '기준을 말하지 않고 실망부터 하면 상대는 이유를 모릅니다. 원하는 걸 먼저 알려 주세요.',
    },
    { // 임
      alias: '큰 강과 바다', title: '자유롭게 흐르는 탐험형',
      read: '흥미를 좇고 구속을 싫어합니다. 새로운 것에서 설렘을 느끼고 대화가 잘 통하는 사람에게 끌립니다.',
      charm: '넓은 시야와 유쾌함. 지루할 틈이 없습니다.',
      pitfall: '즉흥성이 잦으면 상대는 불안해집니다. 작은 약속을 지키는 것이 신뢰를 만듭니다.',
    },
    { // 계
      alias: '비와 이슬', title: '깊이 공감하는 감성형',
      read: '감성적이고 공감을 잘합니다. 생각이 많아 혼자 결론을 내리는 일이 잦습니다.',
      charm: '깊은 공감. 말하지 않아도 알아주는 느낌을 줍니다.',
      pitfall: '상상으로 서운해하기 전에 확인하세요. 물어보는 한마디가 오해를 막습니다.',
    },
  ];

  const ELEMENT_LOVE = {
    목: { word: '함께 자라는 연애', read: '관계 안에서 서로 더 나아지길 바랍니다. 성장이 멈추면 권태가 오고, 같이 배우고 시도할 때 다시 뜁니다.' },
    화: { word: '표현하는 연애', read: '설렘과 확인이 중요합니다. 애정 표현이 곧 안심이고, 표현이 끊기면 불안이 커집니다.' },
    토: { word: '쌓는 연애', read: '약속과 반복이 신뢰가 됩니다. 급한 불꽃보다 오래 가는 온기를 택합니다.' },
    금: { word: '명확한 연애', read: '관계의 정의와 선명한 태도를 원합니다. 애매한 사이가 가장 큰 스트레스입니다.' },
    수: { word: '흐르는 연애', read: '대화와 지적 교감이 설렘입니다. 구속보다 신뢰로 이어질 때 오래 갑니다.' },
  };

  const BRANCH_SPOUSE = {
    자: '배우자궁이 子(자) — 감정이 깊고 속을 잘 안 보이는 사람에게 끌립니다. 다가오는 쪽보다 천천히 스며드는 사람이 오래 갑니다.',
    축: '배우자궁이 丑(축) — 무뚝뚝하지만 한결같은 사람과 오래 갑니다. 말보다 행동을 보는 쪽이 맞습니다.',
    인: '배우자궁이 寅(인) — 추진력 있는 사람과 잘 맞습니다. 함께 움직이고 함께 계획할 때 관계가 살아납니다.',
    묘: '배우자궁이 卯(묘) — 다정하고 감각적인 사람에게 마음이 열립니다. 분위기와 취향이 맞는지가 중요합니다.',
    진: '배우자궁이 辰(진) — 책임감 있고 안정감 있는 사람에게 끌립니다. 약속이 지켜지는지가 판단 기준입니다.',
    사: '배우자궁이 巳(사) — 분위기에 약합니다. 감정 기복이 큰 상대에게 휘둘리기 쉬우니 초반에 기준을 세워 두세요.',
    오: '배우자궁이 午(오) — 화끈한 사람과 잘 붙지만 식는 속도도 빠릅니다. 감정보다 생활 리듬을 보세요.',
    미: '배우자궁이 未(미) — 섬세하고 챙겨 주는 사람과 편안합니다. 무심한 사람과는 서운함이 오래 갑니다.',
    신: '배우자궁이 申(신) — 유쾌하고 재치 있는 사람에게 끌립니다. 대화가 재미있어야 마음이 갑니다.',
    유: '배우자궁이 酉(유) — 깔끔하고 기준이 확실한 사람과 잘 맞습니다. 정리된 사람에게 안심합니다.',
    술: '배우자궁이 戌(술) — 의리 있고 듬직한 사람에게 마음이 갑니다. 위기 때 태도를 유심히 보세요.',
    해: '배우자궁이 亥(해) — 편하고 넉넉한 사람과 오래 갑니다. 재촉하지 않는 사람이 정답입니다.',
  };

  const STRENGTH_READ = {
    신강: { title: '신강 — 주도권을 잡는 연애', read: '내 기준이 또렷하고 끌고 가는 힘이 있습니다. 상대가 맞춰 주기만 하는 관계에서는 금방 권태가 오니, 내가 맞춰 보는 경험을 일부러 만들어 보세요.' },
    신약: { title: '신약 — 상대를 먼저 살피는 연애', read: '상대의 기분을 먼저 읽느라 내 요구를 미루기 쉽습니다. 관계가 편해질수록 내 쪽이 비어 갈 수 있으니, 원하는 것을 한 번에 하나씩 말해 두세요.' },
    중화: { title: '중화 — 밀고 당김이 균형 잡힌 연애', read: '주고받는 균형이 좋아 관계 적응이 빠릅니다. 다만 “무난하다”는 이유로 상대를 오래 관찰만 하다 놓치지 않도록, 결정할 때를 정해 두면 좋습니다.' },
  };

  // 천간합: 갑-기, 을-경, 병-신, 정-임, 무-계
  const STEM_COMBINE = { 0: 5, 5: 0, 1: 6, 6: 1, 2: 7, 7: 2, 3: 8, 8: 3, 4: 9, 9: 4 };

  const ELEMENT_CHAR = {
    목: '성장·배움·시작하는 힘',
    화: '표현·열정·밝히는 힘',
    토: '안정·약속·품는 힘',
    금: '정리·결단·지키는 힘',
    수: '지혜·유연·흐르는 힘',
  };

  function elByIndex(i) { return ELEMENTS[((i % 5) + 5) % 5]; }

  // 한국어 조사 처리 (괄호·기호는 무시하고 마지막 한글 글자의 받침을 본다)
  function hasBatchim(word) {
    const s = String(word).replace(/[^가-힣]+$/, '');
    if (!s) return false;
    return (s.charCodeAt(s.length - 1) - 0xAC00) % 28 !== 0;
  }
  function josa(word, pair) {
    const b = hasBatchim(word);
    if (pair === 'eun') return b ? '은' : '는';
    if (pair === 'i') return b ? '이' : '가';
    if (pair === 'eul') return b ? '을' : '를';
    if (pair === 'wa') return b ? '과' : '와';
    return '';
  }

  /* ---------- 찰떡 상대 3명 도출 ---------- */
  function matchCandidates(n) {
    const my = n.dayStem;
    const myElIdx = EL_IDX[n.myElement];
    const combineStem = STEM_COMBINE[my];
    const supportIdx = (myElIdx + 4) % 5;    // 나를 생하는 오행(인성)
    const peerIdx = myElIdx;                 // 같은 오행(비겁)
    const out = [];

    out.push({
      tag: '1순위 · 사주에서 말하는 인연의 결',
      head: `${STEMS[combineStem]}(${STEMS_H[combineStem]}) 일간 · ${elByIndex(EL_IDX[STEM_EL[combineStem]])}(${EL_H[elByIndex(EL_IDX[STEM_EL[combineStem]])]}) 기운`,
      why: `일간 ${STEMS[my]}(${STEMS_H[my]})${josa(STEMS[my] + '(' + STEMS_H[my] + ')', 'wa')} 천간합(合)을 이루는 자리입니다. 사주에서 천간합은 “처음부터 결이 맞아 끌리는 인연”으로 봅니다. 말이 통하고, 다투어도 쉽게 돌아서지 못하는 사이.`,
      note: `다만 합은 서로에게 너무 붙는 힘이기도 합니다. 각자의 시간을 인정하지 않으면 답답해질 수 있습니다.`,
    });

    const sEl = elByIndex(supportIdx);
    out.push({
      tag: '2순위 · 나를 채워 주는 사람',
      head: `${sEl}(${EL_H[sEl]}) 기운이 강한 사람 · 일간 ${STEMS.filter((s, i) => STEM_EL[i] === sEl).join('·')}`,
      why: `${sEl}${josa(sEl, 'eun')} ${n.myElement}${josa(n.myElement, 'eul')} 생(生)해 주는 오행입니다. 내 사주가 ${n.myElement} 중심이라, 이 기운을 가진 상대 곁에서 마음이 편해지고 일이 풀립니다.`,
      note: `${ELEMENT_CHAR[sEl]}${josa(ELEMENT_CHAR[sEl], 'eul')} 가진 사람. 내가 예민해질 때 중심을 잡아 주는 쪽입니다.`,
    });

    out.push({
      tag: '3순위 · 말이 통하는 같은 결',
      head: `${n.myElement}(${EL_H[n.myElement]}) 기운이 강한 사람 · 일간 ${STEMS.filter((s, i) => STEM_EL[i] === n.myElement).join('·')}`,
      why: `같은 ${n.myElement} 오행끼리는 설명하지 않아도 통합니다. 취향과 리듬이 비슷해 초반이 편하고, 친구처럼 시작해 오래 가는 조합입니다.`,
      note: `대신 서로 물러서지 않으면 자존심 싸움이 됩니다. 한 명이 먼저 말을 꺼내는 규칙을 정해 두세요.`,
    });

    return out;
  }

  /* ---------- 주의할 점 3가지 ---------- */
  function cautions(n) {
    const list = [];
    const love = STEM_LOVE[n.dayStem];
    list.push({ title: '내가 반복하는 실수', body: love.pitfall });

    // 가장 강한 오행
    let maxEl = '목', maxV = -1, minEl = '목', minV = 99;
    ELEMENTS.forEach((e) => {
      if (n.counts[e] > maxV) { maxV = n.counts[e]; maxEl = e; }
      if (n.counts[e] < minV) { minV = n.counts[e]; minEl = e; }
    });
    if (maxV >= 3) {
      list.push({
        title: `${maxEl}(${EL_H[maxEl]}) 기운이 센 사주`,
        body: `${EL_NAME[maxEl]} 기운이 ${maxV}개로 많습니다. ${ELEMENT_CHAR[maxEl]}이 강해 장점이지만, 관계에서 ${maxEl === '화' ? '감정 기복이 앞서거나' : maxEl === '목' ? '내 방식만 옳다고 밀어붙이거나' : maxEl === '토' ? '변화를 미루거나' : maxEl === '금' ? '선을 긋고 판단이 빨라지거나' : '속마음을 잘 드러내지 않거나'} 상대가 따라오기 벅찰 수 있습니다. 말하기 전에 한 번 쉬어 가면 훨씬 부드러워집니다.`,
      });
    }
    if (minV <= 1) {
      list.push({
        title: `${minEl}(${EL_H[minEl]}) 기운이 적은 사주`,
        body: `사주에 ${minEl} 기운이 ${minV}개뿐입니다. 그래서 ${minEl === '화' ? '표현과 애정 확인' : minEl === '수' ? '대화와 감정 정리' : minEl === '목' ? '새로 시작하는 용기' : minEl === '금' ? '선 긋기와 정리' : '생활의 안정과 약속'}이 필요할 때 상대에게서 채우려는 마음이 커집니다. 이걸 상대에게 다 맡기면 서운함이 생기니, 내 생활에서 조금씩 채워 두세요.`,
      });
    }
    list.push({ title: STRENGTH_READ[n.strength].title, body: STRENGTH_READ[n.strength].read });
    return list.slice(0, 3);
  }

  /* ---------- 결과 묶음 ---------- */
  function reading(n) {
    const love = STEM_LOVE[n.dayStem];
    const elLove = ELEMENT_LOVE[n.myElement];
    return {
      natal: n,
      dayMaster: {
        stem: STEMS[n.dayStem], hanja: STEMS_H[n.dayStem],
        element: n.myElement, elementHanja: EL_H[n.myElement],
        alias: love.alias, title: love.title,
        read: love.read, charm: love.charm,
      },
      elementStyle: { element: n.myElement, word: elLove.word, read: elLove.read },
      spousePalace: BRANCH_SPOUSE[BRANCHES[n.dayBranch]],
      strength: STRENGTH_READ[n.strength],
      candidates: matchCandidates(n),
      cautions: cautions(n),
    };
  }

  return { natal, reading, STEMS, STEMS_H, BRANCHES, BRANCHES_H, STEM_EL, BRANCH_EL, ELEMENTS, EL_H, EL_NAME };
})();

if (typeof module !== 'undefined') module.exports = SajuMatch;
