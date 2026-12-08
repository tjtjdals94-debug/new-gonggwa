/* 뉴공과 제작소 — 청소년부 */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const STORE = 'newgonggwa.youth.v1';
  const INPUTS = ['date', 'series', 'title', 'ref', 'trans', 'prev', 'scripture', 'extra', 'manuscript'];

  let data = null;      // 현재 공과 데이터
  let view = 'teacher'; // 미리보기: teacher | student

  /* ───────── 공통 ───────── */
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const has = s => String(s ?? '').trim() !== '';
  const br = s => esc(s).replace(/\n/g, '<br>');

  function save() {
    const inputs = {};
    INPUTS.forEach(k => inputs[k] = $('#in-' + k).value);
    localStorage.setItem(STORE, JSON.stringify({ inputs, data }));
  }
  function restore() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (!s) return;
      INPUTS.forEach(k => { if (s.inputs && s.inputs[k] != null) $('#in-' + k).value = s.inputs[k]; });
      if (s.data) setData(s.data, false);
    } catch (e) { console.warn(e); }
  }

  /* ───────── 단계 탭 ───────── */
  function go(n) {
    $$('.step').forEach(b => b.classList.toggle('active', b.dataset.step == n));
    $$('.panel').forEach(p => p.classList.toggle('active', p.id == 'step' + n));
    $('#pages').innerHTML = '';
    if (n == 4 && data) renderPages();
    window.scrollTo(0, 0);
  }
  $$('.step').forEach(b => b.onclick = () => go(b.dataset.step));

  /* ───────── ① AI에게 보낼 글 ───────── */
  const SCHEMA = `{
  "series": "시리즈명 (입력값 그대로, 없으면 \\"\\")",
  "date": "설교 날짜 (입력값 그대로, 없으면 \\"\\")",
  "title": "설교 제목 (입력값 그대로)",
  "subtitle": "부제 또는 중심 질문 (필요 없으면 \\"\\")",
  "intro": "들어가는 글 4~6문장",
  "scripture": [ { "ref": "마가복음 9:30-37", "translation": "새번역",
                   "verses": [ { "v": "30", "text": "절 본문" } ] } ],
  "key_sentence": "학생들이 기억할 핵심 문장 1~2문장",
  "opening_question": { "q": "여는 질문", "examples": "괄호 안 예시 (괄호 없이, 없으면 \\"\\")" },
  "recall": [ { "text": "빈칸 문장. 정답은 [[정답]]처럼 표시", "hint": "→ 뒤에 붙는 짧은 힌트 (없으면 \\"\\")" } ],
  "points": [ { "title": "설교 중심 포인트 소제목", "body": "3~4문장 설명" } ],
  "questions": [ { "q": "나눔 질문", "examples": "괄호 안 예시 (괄호 없이, 없으면 \\"\\")" } ],
  "memo_title": "MEMO",
  "teacher": {
    "goals": ["목표1", "목표2", "목표3"],
    "core_question": "핵심 질문 한 문장",
    "core_sentence": "핵심 문장 한 문장",
    "tips": [ { "title": "교사 진행 TIP 제목", "body": "설명" } ],
    "opening_tip": "여는 질문 진행 TIP",
    "recall_tip": "설교 기억해보기 연결 TIP (없으면 \\"\\")",
    "theology": [ { "title": "반드시 이해해야 할 신학적 핵심 제목", "body": "설명" } ],
    "question_guides": [ { "no": 3, "title": "핵심 나눔 질문 진행 가이드 제목", "body": "설명" } ],
    "pastoral_notes": "목회적 주의 사항",
    "prayer": "마무리 기도문",
    "application_intro": "적용 가이드 안내 1~2문장",
    "applications": [ { "title": "적용 제목", "body": "설명" } ],
    "series_link": "시리즈 연결 (확인할 수 없거나 단독 설교면 \\"\\")"
  },
  "notes_for_user": ["확인 필요 사항 (없으면 빈 배열)"]
}`;

  function buildPrompt() {
    const v = k => $('#in-' + k).value.trim();
    const parts = [];
    if ($('#in-guide').checked) {
      parts.push('아래 「청소년부 설교 연계 공과 제작 통합 지침」을 반드시 따르세요.\n\n<통합지침>\n' + window.GUIDE_YOUTH + '\n</통합지침>');
    } else {
      parts.push('프로젝트에 등록된 「청소년부 설교 연계 공과 제작 통합 지침」을 반드시 따르세요.');
    }
    parts.push(`[출력 형식 — 통합 지침 9절보다 우선]
아래 설교 원고로 청소년부 공과의 공통 콘텐츠와 교사용 콘텐츠를 만들되, 페이지 원고나 PDF를 만들지 말고 아래 JSON 하나만 출력하세요.
- 설명, 인사말, 분석 과정 없이 JSON만 출력합니다. (코드 블록 하나로 감싸도 됩니다.)
- 모든 값은 완성된 문장으로 쓰고, 줄바꿈이 필요하면 \\n을 씁니다.
- 빈칸은 recall.text 안에서 [[정답]]으로 표시합니다. 복수 정답은 [[정답1/정답2]]. 학생용 빈칸과 교사용 정답은 이 하나의 문장에서 자동으로 만들어집니다.
- 번호는 쓰지 않습니다. (프로그램이 붙입니다.)
- recall은 기본 8개(6~9), points는 3개, questions는 기본 6개(4~6), goals는 3개, theology는 2개, question_guides는 2~3개, applications는 1~3개.
- question_guides.no는 questions의 실제 번호(1부터)와 일치해야 합니다.
- 본문 말씀 전문이 주어지면 글자 하나 바꾸지 말고 그대로 절별로 나눠 넣습니다. 주어지지 않았고 정확한 본문을 확신할 수 없으면 verses를 빈 배열로 두고 notes_for_user에 적습니다.
- 확인이 필요한 사항(성경 장절 오류, 출처 불명 인용, 원고 누락 등)은 notes_for_user에만 적습니다.

JSON 형식:
${SCHEMA}`);
    const info = [
      ['설교 제목', v('title')], ['본문 말씀', v('ref')],
      ['성경 번역본', v('trans') || '새번역 (원고에 다른 번역본이 명시된 경우 해당 번역본 우선)'],
      ['시리즈명', v('series')], ['설교 날짜', v('date')],
      ['지난주 설교 핵심 (시리즈 연결용)', v('prev')], ['추가 요청 사항', v('extra')],
    ].filter(([, x]) => x).map(([k, x]) => `${k}: ${x}`).join('\n');
    parts.push('[설교 정보]\n' + info);
    if (v('scripture')) parts.push('[본문 말씀 전문]\n' + v('scripture'));
    parts.push('[설교 원고]\n' + v('manuscript'));
    return parts.join('\n\n────────\n\n');
  }

  $('#in-manuscript').addEventListener('input', () => {
    $('#ms-count').textContent = $('#in-manuscript').value.length ? `(${$('#in-manuscript').value.length.toLocaleString()}자)` : '';
  });
  INPUTS.forEach(k => $('#in-' + k).addEventListener('change', save));

  $('#btn-copy').onclick = async () => {
    const msg = $('#copy-msg');
    msg.className = 'msg';
    if (!$('#in-manuscript').value.trim()) { msg.className = 'msg err'; msg.textContent = '설교 원고를 넣어 주세요.'; return; }
    const text = buildPrompt();
    try { await navigator.clipboard.writeText(text); }
    catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); }
    save();
    msg.textContent = `복사했어요 (${text.length.toLocaleString()}자). AI 채팅창에 붙여 넣고, 답이 오면 ② 단계로 가세요.`;
  };

  /* ───────── ② 결과 불러오기 ───────── */
  function parseResult(raw) {
    let s = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    const a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a < 0 || b < a) throw new Error('중괄호 { } 로 된 내용을 찾지 못했어요. AI 답을 통째로 복사했는지 확인해 주세요.');
    s = s.slice(a, b + 1);
    try { return JSON.parse(s); }
    catch (e) { throw new Error('형식이 깨져 있어요. AI에게 "JSON 형식이 깨졌어요. JSON만 다시 출력해 주세요."라고 요청해 보세요. (' + e.message + ')'); }
  }
  function normalize(d) {
    d = d || {};
    d.teacher = d.teacher || {};
    const arr = (o, k) => { if (!Array.isArray(o[k])) o[k] = o[k] ? [o[k]] : []; };
    ['scripture', 'recall', 'points', 'questions', 'notes_for_user'].forEach(k => arr(d, k));
    ['goals', 'tips', 'theology', 'question_guides', 'applications'].forEach(k => arr(d.teacher, k));
    d.opening_question = d.opening_question || { q: '', examples: '' };
    d.memo_title = d.memo_title || 'MEMO';
    return d;
  }
  function setData(d, toEditor = true) {
    data = normalize(d);
    buildEditor();
    showWarnings();
    save();
    if (toEditor) go(3);
  }
  $('#btn-load').onclick = () => {
    const msg = $('#load-msg');
    try { setData(parseResult($('#in-result').value)); msg.className = 'msg'; msg.textContent = ''; }
    catch (e) { msg.className = 'msg err'; msg.textContent = e.message; }
  };
  $('#btn-sample').onclick = () => setData(JSON.parse(JSON.stringify(window.SAMPLE_YOUTH)));
  $('#btn-open').onclick = () => $('#file-open').click();
  $('#file-open').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { setData(JSON.parse(await f.text())); }
    catch { $('#load-msg').className = 'msg err'; $('#load-msg').textContent = '파일을 읽지 못했어요.'; }
    e.target.value = '';
  };

  /* ───────── 검사 ───────── */
  function showWarnings() {
    const w = [];
    if (!data) return;
    data.recall.forEach((r, i) => { if (!/\[\[.+?\]\]/.test(r.text || '')) w.push(`설교 기억해보기 ${i + 1}번에 빈칸 [[정답]]이 없어요.`); });
    const nq = data.questions.length;
    data.teacher.question_guides.forEach(g => { if (g.no < 1 || g.no > nq) w.push(`나눔 질문 진행 가이드의 ${g.no}번은 실제 나눔 질문(1~${nq}번)에 없어요.`); });
    if (data.points.length !== 3) w.push(`설교 중심 포인트가 ${data.points.length}개예요. (기본 3개)`);
    data.scripture.forEach(s => { if (!s.verses || !s.verses.length) w.push(`본문 말씀(${s.ref || '?'})의 본문 내용이 비어 있어요. 직접 넣어 주세요.`); });
    const box = $('#warnings');
    box.innerHTML = '';
    if (data.notes_for_user.filter(has).length) {
      box.innerHTML += `<div class="warn note"><b>AI가 남긴 확인 필요 사항</b> (PDF에는 안 나와요)<br>${data.notes_for_user.filter(has).map(esc).join('<br>')}</div>`;
    }
    if (w.length) box.innerHTML += `<div class="warn"><b>확인해 주세요</b><br>${w.map(esc).join('<br>')}</div>`;
  }

  /* ───────── ③ 편집기 ───────── */
  const LABEL = {
    series: '시리즈명', date: '설교 날짜', title: '설교 제목', subtitle: '부제 / 중심 질문', intro: '들어가는 글',
    scripture: '본문 말씀', ref: '본문 범위', translation: '번역본', verses: '절', v: '절 번호', text: '내용',
    key_sentence: '핵심 문장', opening_question: '여는 질문', q: '질문', examples: '예시 (괄호 안)',
    recall: '오늘 설교 기억해보기 — 정답은 [[ ]]', hint: '→ 힌트', points: '설교 중심 포인트', title_: '제목', body: '설명',
    questions: '나눔 질문', memo_title: '메모 칸 제목 (MEMO / SERMON NOTE)', teacher: '교사 가이드',
    goals: '이 공과의 목표', core_question: '핵심 질문', core_sentence: '핵심 문장 (교사용)', tips: '교사 진행 TIP',
    opening_tip: '여는 질문 진행 TIP', recall_tip: '설교 기억해보기 연결 TIP', theology: '반드시 이해해야 할 신학적 핵심',
    question_guides: '핵심 나눔 질문 진행 가이드', no: '질문 번호', pastoral_notes: '목회적 주의 사항', prayer: '마무리 기도',
    application_intro: '적용 가이드 안내', applications: '적용 가이드', series_link: '시리즈 연결',
  };
  const HIDE = new Set(['dept', 'notes_for_user']);
  const label = (k, parent) => (k === 'title' && parent !== 'root') ? '제목' : (LABEL[k] || k);

  function blankLike(x) {
    if (Array.isArray(x)) return [];
    if (x && typeof x === 'object') { const o = {}; for (const k in x) o[k] = blankLike(x[k]); return o; }
    return typeof x === 'number' ? 1 : '';
  }
  function autosize(t) { t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; }

  function field(obj, key, parentName) {
    const val = obj[key];
    if (Array.isArray(val)) return arrayField(obj, key);
    if (val && typeof val === 'object') {
      const g = document.createElement('div'); g.className = 'ed-group';
      g.innerHTML = `<div class="ed-title">${esc(label(key, parentName))}</div>`;
      for (const k in val) if (!HIDE.has(k)) g.append(field(val, k, key));
      return g;
    }
    const l = document.createElement('label');
    l.textContent = label(key, parentName);
    const isNum = typeof val === 'number';
    const inp = document.createElement(isNum ? 'input' : 'textarea');
    if (isNum) inp.type = 'number'; else inp.rows = 1;
    inp.value = val ?? '';
    inp.oninput = () => { obj[key] = isNum ? Number(inp.value) : inp.value; if (!isNum) autosize(inp); save(); };
    l.append(inp);
    if (!isNum) requestAnimationFrame(() => autosize(inp));
    return l;
  }
  function arrayField(obj, key) {
    const arr = obj[key];
    const g = document.createElement('div'); g.className = 'ed-group';
    const head = document.createElement('div'); head.className = 'ed-title';
    head.innerHTML = `<span>${esc(label(key))} <small>(${arr.length})</small></span>`;
    const add = document.createElement('button'); add.className = 'ed-add'; add.textContent = '+ 추가';
    add.onclick = () => {
      const tmpl = arr.length ? blankLike(arr[0]) : (SAMPLE_SHAPE[key] !== undefined ? blankLike(SAMPLE_SHAPE[key]) : '');
      arr.push(tmpl); save(); buildEditor();
    };
    head.append(add); g.append(head);
    arr.forEach((item, i) => {
      const box = document.createElement('div'); box.className = 'ed-item';
      const h = document.createElement('div'); h.className = 'ed-item-head';
      h.innerHTML = `<span>${i + 1}</span>`;
      const del = document.createElement('button'); del.textContent = '삭제';
      del.onclick = () => { if (confirm(`${label(key)} ${i + 1}번을 지울까요?`)) { arr.splice(i, 1); save(); buildEditor(); } };
      h.append(del); box.append(h);
      if (item && typeof item === 'object') { for (const k in item) box.append(field(item, k, key)); }
      else {
        const t = document.createElement('textarea'); t.rows = 1; t.value = item;
        t.oninput = () => { arr[i] = t.value; autosize(t); save(); };
        requestAnimationFrame(() => autosize(t)); box.append(t);
      }
      g.append(box);
    });
    return g;
  }
  const SAMPLE_SHAPE = (() => {
    const s = window.SAMPLE_YOUTH, t = s.teacher;
    return { scripture: s.scripture[0], verses: s.scripture[0].verses[0], recall: s.recall[0], points: s.points[0], questions: s.questions[0],
      goals: '', tips: t.tips[0], theology: t.theology[0], question_guides: t.question_guides[0], applications: t.applications[0] };
  })();

  function buildEditor() {
    const ed = $('#editor'); ed.innerHTML = '';
    if (!data) return;
    for (const k in data) if (!HIDE.has(k)) ed.append(field(data, k, 'root'));
  }
  $('#btn-save').onclick = () => {
    if (!data) return;
    const name = fileBase() + '.json';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = name; a.click(); URL.revokeObjectURL(a.href);
  };
  const fileBase = () => [data.date, data.title].filter(has).join('_').replace(/[\\/:*?"<>|.\s]+/g, '_').replace(/^_|_$/g, '') || '공과';

  /* ───────── ④ 페이지 그리기 ───────── */
  const blankify = (s, teacher) => esc(s).replace(/\[\[(.+?)\]\]/g, (_, a) =>
    teacher ? `(<span class="ans">${a}</span>)` : `(<span class="blank" style="min-width:${Math.max(14, a.length * 5 + 6)}mm"></span>)`);
  const exParen = e => has(e) ? ` <span class="ex">(${esc(e)})</span>` : '';

  function studentPages(d) {
    const p1 = `
      <div class="topline"><span>${esc(d.series)}</span><span>${has(d.date) ? esc(d.date) : '20&nbsp;&nbsp;&nbsp;.&nbsp;&nbsp;&nbsp;&nbsp;.&nbsp;&nbsp;&nbsp;&nbsp;.'}</span></div>
      <h1>${esc(d.title)}</h1>
      ${has(d.subtitle) ? `<div class="sub">${esc(d.subtitle)}</div>` : ''}
      <p class="intro">${br(d.intro)}</p>
      <div class="scripture">${d.scripture.map(s => `
        <div class="sref">[${esc(s.ref)}${has(s.translation) ? ' | ' + esc(s.translation) : ''}]</div>
        <div class="cols">${(s.verses || []).map(v => `<p><span class="vn">${esc(v.v)}</span>${esc(v.text)}</p>`).join('')}</div>`).join('<br>')}
      </div>`;
    const p2 = (teacher) => `
      <h1>${esc(d.title)}</h1>
      <div class="ref">${d.scripture.map(s => esc(s.ref)).join(', ')}</div>
      <div class="keybox">${br(d.key_sentence)}</div>
      <h2 style="text-align:center;margin-top:3mm">여는 질문</h2>
      <div class="opening"><div class="q">${esc(d.opening_question.q)}</div>${has(d.opening_question.examples) ? `<div class="ex">(${esc(d.opening_question.examples)})</div>` : ''}</div>
      <h2>오늘 설교 기억해보기</h2>
      <ol>${d.recall.map(r => `<li>${blankify(r.text, teacher)}${has(r.hint) ? `<span class="hint">→ ${esc(r.hint)}</span>` : ''}</li>`).join('')}</ol>`;
    const p3 = `
      <h2 style="margin-top:0">설교 중심 포인트</h2>
      ${d.points.map(p => `<div class="point-t">${esc(p.title)}</div><p class="point-b">${br(p.body)}</p>`).join('')}
      <h2 style="margin-top:7mm">나눔 질문</h2>
      <ol>${d.questions.map(q => `<li>${esc(q.q)}${exParen(q.examples)}</li>`).join('')}</ol>`;
    const p4 = `
      <h2 style="margin-top:0">${esc(d.memo_title || 'MEMO')}</h2>
      <div class="memo-lines">${'<i></i>'.repeat(20)}</div>
      <div class="ask"><span class="big">무</span><span class="small">엇이든 </span><span class="big">물</span><span class="small">어</span><span class="big">보</span><span class="small">세요</span></div>`;
    return { p1, p2, p3, p4 };
  }

  function teacherPages(d) {
    const t = d.teacher;
    const g2 = `
      <div class="gbox"><h2>이 공과의 목표</h2><ol>${t.goals.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>
      <div class="gbox"><h2>교사 진행 TIP!</h2>
        ${has(t.core_question) ? `<p><span class="label">핵심 질문</span><br>${esc(t.core_question)}</p>` : ''}
        ${has(t.core_sentence) ? `<p><span class="label">핵심 문장</span><br>${esc(t.core_sentence)}</p>` : ''}
        ${t.tips.map(x => `<h3>${esc(x.title)}</h3><p>${br(x.body)}</p>`).join('')}
      </div>
      <div class="gbox"><h2>전체 흐름 한 눈에 보기</h2>
        <table class="flow"><tr><th>단계</th><th>시간</th><th>핵심</th></tr>
          <tr><td>들어가며</td><td>3분</td><td>설교 한 문장 + 입 떼기</td></tr>
          <tr><td>본문 복습</td><td>5분</td><td>빈칸 채우며 흐름 정리</td></tr>
          <tr><td>조별 나눔</td><td>10~12분</td><td>모든 질문이 아닌, 맞는 걸 골라서 깊게 나누기</td></tr>
          <tr><td>실천 고민</td><td>2분</td><td>더 깊은 실천과 나눔으로 간략한 교사의 고백</td></tr>
          <tr><td>마무리 기도</td><td>1분</td><td>함께</td></tr></table>
      </div>`;
    const g4 = `
      <div class="gbox"><h2>여는 질문</h2>
        <p>${esc(d.opening_question.q)}${exParen(d.opening_question.examples)}</p>
        ${has(t.opening_tip) ? `<p class="tipline"><span class="label">진행 TIP</span> ${br(t.opening_tip)}</p>` : ''}</div>
      <div class="gbox"><h2>오늘 설교 기억해보기</h2>
        <ol>${d.recall.map(r => `<li>${blankify(r.text, true)}${has(r.hint) ? `<span class="hint">→ ${esc(r.hint)}</span>` : ''}</li>`).join('')}</ol>
        ${has(t.recall_tip) ? `<p class="tipline"><span class="label">진행 TIP</span> ${br(t.recall_tip)}</p>` : ''}</div>`;
    const g6 = `
      <div class="gbox"><h2>반드시 이해해야 할 신학적 핵심</h2>
        ${t.theology.map((x, i) => `<h3>${'①②③④⑤'[i] || (i + 1) + '.'} ${esc(x.title)}</h3><p>${br(x.body)}</p>`).join('')}</div>
      <div class="gbox"><h2>핵심 나눔 질문 진행 가이드</h2>
        ${t.question_guides.map(x => `<h3>${esc(x.no)}번 | ${esc(x.title)}</h3><p>${br(x.body)}</p>`).join('')}</div>
      ${has(t.pastoral_notes) ? `<div class="gbox"><h2>목회적 주의 사항</h2><p>${br(t.pastoral_notes)}</p></div>` : ''}`;
    const g8 = `
      <div class="gbox"><h2>마무리 기도</h2>
        <p class="ex" style="margin-bottom:2mm">교사가 짧게 기도하거나, 학생 한 명씩 한 문장 기도로 마쳐도 좋습니다.</p>
        <p class="prayer">${br(t.prayer)}</p></div>
      <div class="gbox"><h2>적용 가이드</h2>
        ${has(t.application_intro) ? `<p>${br(t.application_intro)}</p>` : ''}
        ${t.applications.map(x => `<h3>${esc(x.title)}</h3><p>${br(x.body)}</p>`).join('')}</div>
      ${has(t.series_link) ? `<div class="gbox"><h2>시리즈 연결</h2><p>${br(t.series_link)}</p></div>` : ''}`;
    return { g2, g4, g6, g8 };
  }

  function page(inner, { guide = false, pno = '' } = {}) {
    return `<section class="page${guide ? ' guide' : ''}"><div class="fit">${guide ? '<div class="ghead">교사 가이드</div>' : ''}${inner}</div>${pno ? `<div class="pno">${pno}</div>` : ''}</section>`;
  }

  function renderPages(which = view) {
    const d = data, s = studentPages(d);
    let html;
    if (which === 'student') {
      html = page(s.p1, { pno: 1 }) + page(s.p2(false), { pno: 2 }) + page(s.p3, { pno: 3 }) + page(s.p4, { pno: 4 });
    } else {
      const g = teacherPages(d);
      html = page(s.p1, { pno: 1 }) + page(g.g2, { guide: true }) + page(s.p2(false), { pno: 2 }) + page(g.g4, { guide: true })
           + page(s.p3, { pno: 3 }) + page(g.g6, { guide: true }) + page(s.p4, { pno: 4 }) + page(g.g8, { guide: true });
    }
    $('#pages').innerHTML = html;
    document.fonts.ready.then(fitAll);
  }

  // 내용이 페이지를 넘치면 글자 크기를 조금씩 줄여서 한 장에 맞춤
  function fitAll() {
    $$('#pages .page').forEach(pg => {
      const fit = $('.fit', pg);
      let k = 1;
      pg.style.setProperty('--k', k);
      const over = () => fit.scrollHeight > fit.clientHeight + 1 || [...fit.children].some(c => c.getBoundingClientRect().bottom > fit.getBoundingClientRect().bottom + 1);
      while (over() && k > 0.72) { k -= 0.02; pg.style.setProperty('--k', k.toFixed(2)); }
      pg.dataset.k = k.toFixed(2);
      pg.classList.toggle('overflow', over());
    });
  }

  $$('input[name=view]').forEach(r => r.onchange = () => { view = r.value; renderPages(); });
  $$('[data-print]').forEach(b => b.onclick = () => {
    if (!data) return;
    const which = b.dataset.print;
    renderPages(which);
    const old = document.title;
    document.title = fileBase() + (which === 'teacher' ? '_교사용' : '_학생용');
    document.fonts.ready.then(() => setTimeout(() => {
      window.print();
      document.title = old;
      if (which !== view) renderPages(view);
    }, 150));
  });

  window.__gonggwa = { get data() { return data; }, setData, renderPages, buildPrompt };
  restore();
})();
