/* ============================================================
   Saju Match — 화면 로직
   ============================================================ */
(function () {
  'use strict';

  // 실제 구글폼 응답 링크 (2026-12-14 생성)
  var FORM_A = 'https://docs.google.com/forms/d/e/1FAIpQLSfITOuoEHFsKRUCPDSXMIqszGt155k25jbCGNpHhfBK_LFjVw/viewform';
  var FORM_B = 'https://docs.google.com/forms/d/e/1FAIpQLSe5CEGFzAwXDIhvkLSuwcJXl01oSaZNGIAAaHFj6pXtACk6vA/viewform';

  var EL_COLOR = { 목: '#6FA287', 화: '#FF7B6B', 토: '#D9A566', 금: '#9AA3B2', 수: '#4B6A88' };

  var $ = function (id) { return document.getElementById(id); };

  // 폼 링크 연결
  $('cta-apply').href = FORM_A;
  $('cta-select').href = FORM_B;

  var form = $('test-form');
  var errorBox = $('test-error');

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var birth = $('birth').value;
    var hour = $('hour').value;
    var genderEl = form.querySelector('input[name="gender"]:checked');

    errorBox.hidden = true;
    if (!birth) return fail('생년월일을 입력해 주세요.');
    if (!genderEl) return fail('성별을 선택해 주세요.');

    var parts = birth.split('-').map(Number);
    var y = parts[0], m = parts[1], d = parts[2];
    if (y < 1930 || y > 2010) return fail('1930년~2010년 사이 생년월일로 확인해 주세요.');

    var natal;
    try {
      natal = SajuMatch.natal({ y: y, m: m, d: d, hourBranch: hour === '' ? null : Number(hour) });
    } catch (err) {
      return fail('계산 중 문제가 생겼습니다. 날짜를 다시 확인해 주세요.');
    }
    if (!natal || natal.error) return fail('날짜를 확인해 주세요.');

    render(SajuMatch.reading(natal), { y: y, m: m, d: d, gender: genderEl.value, hourKnown: hour !== '' });

    $('result').hidden = false;
    $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
    try { history.replaceState(null, '', '#result'); } catch (err) {}
  });

  function fail(msg) {
    errorBox.textContent = msg;
    errorBox.hidden = false;
    return false;
  }

  function render(r, meta) {
    var n = r.natal;

    // 헤더
    $('res-date').textContent = meta.y + '년 ' + meta.m + '월 ' + meta.d + '일생 · ' + meta.gender +
      (meta.hourKnown ? '' : ' · 시간 모름');
    $('res-title').textContent = r.dayMaster.stem + '(' + r.dayMaster.hanja + ') ' + r.dayMaster.element +
      ' 일간 · ' + r.dayMaster.title;
    $('res-sub').textContent = r.dayMaster.alias + '에 비유되는 사주입니다. ' +
      n.gz.filter(Boolean).join(' ') + ' — 이 네 글자로 연애의 결을 읽었습니다.';

    // 사주 원국
    var labels = ['년주', '월주', '일주', '시주'];
    $('res-pillars').innerHTML = n.pillars.map(function (p, i) {
      var stemEl = p.stem === null ? '' : SajuMatch.STEM_EL[p.stem];
      var branchEl = p.branch === null ? '' : SajuMatch.BRANCH_EL[p.branch];
      return '<div class="pillar' + (i === 2 ? ' me' : '') + '">' +
        '<div class="pl">' + labels[i] + (i === 2 ? ' · 나' : '') + '</div>' +
        '<div class="hz">' + (p.stem === null ? '—' : SajuMatch.STEMS_H[p.stem] + SajuMatch.BRANCHES_H[p.branch]) + '</div>' +
        '<div class="hg">' + (p.stem === null ? '모름' : SajuMatch.STEMS[p.stem] + SajuMatch.BRANCHES[p.branch]) + '</div>' +
        '<div class="el">' + (p.stem === null ? '' : stemEl + '·' + branchEl) + '</div>' +
        '</div>';
    }).join('');

    // 오행 분포
    var max = Math.max.apply(null, SajuMatch.ELEMENTS.map(function (e) { return n.counts[e]; }));
    $('res-elements').innerHTML = SajuMatch.ELEMENTS.map(function (e) {
      var c = n.counts[e];
      var w = max ? Math.round((c / max) * 100) : 0;
      return '<div class="el-row"><span class="el-name" style="color:' + EL_COLOR[e] + '">' + e + '(' + SajuMatch.EL_H[e] + ')</span>' +
        '<span class="el-bar"><i style="width:' + (c ? Math.max(w, 8) : 0) + '%;background:' + EL_COLOR[e] + '"></i></span>' +
        '<span class="el-count">' + c + '개</span></div>';
    }).join('');

    // 4개 카드
    $('res-daymaster').textContent = r.dayMaster.read + ' ' + r.dayMaster.charm;
    $('res-style').textContent = r.elementStyle.word + '. ' + r.elementStyle.read;
    $('res-spouse').textContent = r.spousePalace;
    $('res-strength').textContent = r.strength.title.replace(' — ', ', ') + '. ' + r.strength.read;

    // 찰떡 상대
    $('res-candidates').innerHTML = r.candidates.map(function (c) {
      return '<article class="cand">' +
        '<p class="ctag">' + c.tag + '</p>' +
        '<h3>' + c.head + '</h3>' +
        '<p>' + c.why + '</p>' +
        '<p class="note">' + c.note + '</p>' +
        '</article>';
    }).join('');

    // 주의할 점
    $('res-cautions').innerHTML = r.cautions.map(function (c) {
      return '<li><b>' + c.title + '</b><span>' + c.body + '</span></li>';
    }).join('');
  }

  // 유료 리포트 버튼 — 준비 중 안내 (깨진 링크 없이)
  var note = $('product-note');  var messages = {
    '990': '990원 「내 운명의 상대 오는 달」 리포트는 지금 마무리 작업 중입니다. 스토어(리틀리·크티)에 올라가면 이 페이지에서 바로 결제할 수 있고, 1기 신청서에 적어 주신 이메일로 오픈 소식을 먼저 보내 드립니다.',
    '2900': '2,900원 「2027 내 연애운 총정리」 리포트는 지금 마무리 작업 중입니다. 스토어에 올라가면 이 페이지에서 바로 결제할 수 있고, 1기 신청서 이메일로 오픈 소식을 먼저 보내 드립니다.',
    '4900': '4,900원 「찰떡 사주 총정리 + 1:1 정밀 궁합」은 1:1 상담이 포함되어 예약제로 운영됩니다. 지금은 1기 신청서로 먼저 인연을 신청해 두시면, 오픈할 때 순서대로 안내드립니다.'
  };
  Array.prototype.forEach.call(document.querySelectorAll('.p-buy'), function (btn) {
    btn.addEventListener('click', function () {
      note.hidden = false;
      note.textContent = messages[btn.getAttribute('data-product')] || '';
      note.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  // 링크로 결과 공유·재방문: ?y=1999&m=1&d=8&h=2&g=여성
  (function fromQuery() {
    var q = new URLSearchParams(location.search);
    var y = q.get('y'), m = q.get('m'), d = q.get('d');
    if (!y || !m || !d) return;
    var pad = function (v) { return String(v).padStart(2, '0'); };
    $('birth').value = y + '-' + pad(m) + '-' + pad(d);
    if (q.get('h') !== null && q.get('h') !== '') $('hour').value = q.get('h');
    var g = q.get('g');
    if (g === '남성' || g === '여성') {
      var el = form.querySelector('input[name="gender"][value="' + g + '"]');
      if (el) el.checked = true;
    }
    // 네 값이 모두 있으면 결과까지 바로 보여 줍니다 (공유 링크)
    if (q.get('g')) {
      setTimeout(function () { form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true })); }, 60);
    }
  })();
})();
