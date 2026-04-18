/* Practice Questions page */

(async function () {
  const docSelect = document.getElementById('doc-select');
  const chapterSelect = document.getElementById('chapter-select');
  const typeSelect = document.getElementById('type-select');
  const diffSelect = document.getElementById('diff-select');
  const startBtn = document.getElementById('start-btn');
  const practiceArea = document.getElementById('practice-area');
  const noDocs = document.getElementById('no-docs');
  const quizArea = document.getElementById('quiz-area');
  const quizHost = document.getElementById('quiz-host');
  const finishArea = document.getElementById('finish-area');
  const progressText = document.getElementById('q-progress-text');
  const progressFill = document.getElementById('q-progress-fill');
  const scoreEl = document.getElementById('q-score');

  const urlParams = new URLSearchParams(location.search);
  const preDoc = urlParams.get('doc');
  const preChapter = urlParams.get('chapter');

  let docs = [];
  let allChapters = [];

  try {
    const res = await api.list('documents');
    docs = (res.data || []).filter(d => !d.deleted);
    docs.sort((a, b) => (b.uploaded_at || 0) - (a.uploaded_at || 0));
  } catch { /* ignore */ }

  if (!docs.length) {
    noDocs.style.display = 'block';
    return;
  }
  practiceArea.style.display = 'block';

  docs.forEach(d => {
    const opt = document.createElement('option');
    opt.value = d.id;
    opt.textContent = d.title;
    docSelect.appendChild(opt);
  });

  if (preDoc && docs.find(d => d.id === preDoc)) docSelect.value = preDoc;

  async function loadChaptersForDoc() {
    chapterSelect.innerHTML = '<option value="">All chapters</option>';
    try {
      const res = await api.list('chapters', { limit: 500 });
      allChapters = (res.data || []).filter(c => c.document_id === docSelect.value && !c.deleted);
      allChapters.sort((a, b) => (a.chapter_number || 0) - (b.chapter_number || 0));
      allChapters.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = `Ch ${c.chapter_number}: ${c.title}`;
        chapterSelect.appendChild(opt);
      });
      if (preChapter && allChapters.find(c => c.id === preChapter)) {
        chapterSelect.value = preChapter;
      }
    } catch { /* ignore */ }
  }

  docSelect.addEventListener('change', loadChaptersForDoc);
  await loadChaptersForDoc();

  startBtn.addEventListener('click', startQuiz);

  let questions = [];
  let currentIdx = 0;
  let score = 0;
  let answered = [];

  async function startQuiz() {
    finishArea.style.display = 'none';
    quizArea.style.display = 'none';
    quizHost.innerHTML = '<div class="empty-state"><div class="spinner" style="margin:0 auto 16px;"></div><p>Loading questions…</p></div>';
    quizArea.style.display = 'block';

    try {
      const res = await api.list('questions', { limit: 500 });
      let all = (res.data || []).filter(q => q.document_id === docSelect.value && !q.deleted);
      if (chapterSelect.value) all = all.filter(q => q.chapter_id === chapterSelect.value);
      if (typeSelect.value) all = all.filter(q => q.question_type === typeSelect.value);
      if (diffSelect.value) all = all.filter(q => q.difficulty === diffSelect.value);

      // Shuffle and cap
      all.sort(() => Math.random() - 0.5);
      questions = all.slice(0, 20);

      if (!questions.length) {
        quizHost.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon">🤔</div>
            <h3>No questions match your filters</h3>
            <p>Try a different chapter, type, or difficulty.</p>
          </div>`;
        return;
      }

      currentIdx = 0;
      score = 0;
      answered = new Array(questions.length).fill(null);
      renderQuestion();
    } catch (e) {
      console.error(e);
      showToast('Could not load questions', 'error');
    }
  }

  function renderQuestion() {
    const q = questions[currentIdx];
    progressText.innerHTML = `<strong>Question ${currentIdx + 1}</strong> of ${questions.length}`;
    progressFill.style.width = ((currentIdx) / questions.length * 100) + '%';
    scoreEl.innerHTML = `<i class="fas fa-star" style="color:var(--bio-yellow)"></i> ${score} pts`;

    const typeLabels = {
      mcq: 'MCQ', true_false: 'True / False',
      fill_blank: 'Fill in the Blank',
      short_answer: 'Short Answer',
      concept: 'Concept'
    };
    const diffBadge = {
      easy: 'badge', medium: 'badge badge-yellow', hard: 'badge badge-coral'
    };

    let body = '';
    if (q.question_type === 'mcq' || q.question_type === 'true_false') {
      const opts = q.options || [];
      body = `
        <div class="options-list" id="opts">
          ${opts.map((opt, i) => `
            <div class="option" data-value="${escapeHtml(opt)}">
              <span class="opt-letter">${String.fromCharCode(65 + i)}</span>
              <span>${escapeHtml(opt)}</span>
            </div>
          `).join('')}
        </div>
      `;
    } else if (q.question_type === 'fill_blank') {
      body = `
        <input type="text" id="short-input" class="form-control" placeholder="Type your answer…" style="font-size:1.05rem;">
      `;
    } else {
      // short_answer, concept
      body = `
        <textarea id="short-input" class="answer-input" placeholder="Write your answer here…"></textarea>
        <p class="text-muted" style="font-size:0.85rem;margin-top:6px;"><i class="fas fa-info-circle"></i> Compare your answer with the suggested answer after submitting.</p>
      `;
    }

    quizHost.innerHTML = `
      <div class="q-card">
        <div class="q-header">
          <div class="q-badges">
            <span class="badge badge-blue">${typeLabels[q.question_type] || q.question_type}</span>
            <span class="${diffBadge[q.difficulty] || 'badge'}">${q.difficulty || 'medium'}</span>
            <span class="badge badge-purple">${q.marks || 1} pt${(q.marks || 1) === 1 ? '' : 's'}</span>
          </div>
          <div class="q-count">${currentIdx + 1} / ${questions.length}</div>
        </div>
        <div class="q-text">${escapeHtml(q.question_text)}</div>
        ${body}
        <div class="feedback" id="feedback"></div>
        <div class="q-nav">
          <button class="btn btn-outline" id="prev-btn" ${currentIdx === 0 ? 'disabled' : ''}>
            <i class="fas fa-arrow-left"></i> Previous
          </button>
          <button class="btn btn-primary" id="submit-btn">Submit Answer</button>
          <button class="btn btn-primary" id="next-btn" style="display:none;">
            ${currentIdx === questions.length - 1 ? 'Finish' : 'Next'} <i class="fas fa-arrow-right"></i>
          </button>
        </div>
      </div>
    `;

    // Wire up option clicks
    if (q.question_type === 'mcq' || q.question_type === 'true_false') {
      quizHost.querySelectorAll('.option').forEach(o => {
        o.addEventListener('click', () => {
          quizHost.querySelectorAll('.option').forEach(x => x.classList.remove('selected'));
          o.classList.add('selected');
        });
      });
    }

    quizHost.querySelector('#submit-btn').addEventListener('click', submitAnswer);
    quizHost.querySelector('#next-btn').addEventListener('click', nextQuestion);
    quizHost.querySelector('#prev-btn').addEventListener('click', () => {
      if (currentIdx > 0) { currentIdx--; renderQuestion(); }
    });

    // If already answered, show the result
    if (answered[currentIdx]) {
      replayAnswer();
    }
  }

  function replayAnswer() {
    const q = questions[currentIdx];
    const a = answered[currentIdx];
    const feedback = quizHost.querySelector('#feedback');

    if (q.question_type === 'mcq' || q.question_type === 'true_false') {
      quizHost.querySelectorAll('.option').forEach(o => {
        const val = o.dataset.value;
        o.classList.add('disabled');
        if (val === q.correct_answer) o.classList.add('correct');
        if (val === a.userAnswer && val !== q.correct_answer) o.classList.add('wrong');
      });
    } else {
      const input = quizHost.querySelector('#short-input');
      if (input) { input.value = a.userAnswer || ''; input.disabled = true; }
    }

    showFeedback(q, a);
    quizHost.querySelector('#submit-btn').style.display = 'none';
    quizHost.querySelector('#next-btn').style.display = 'inline-flex';
  }

  function submitAnswer() {
    const q = questions[currentIdx];
    let userAnswer = '';

    if (q.question_type === 'mcq' || q.question_type === 'true_false') {
      const sel = quizHost.querySelector('.option.selected');
      if (!sel) { showToast('Please pick an option', 'error'); return; }
      userAnswer = sel.dataset.value;
    } else {
      userAnswer = (quizHost.querySelector('#short-input')?.value || '').trim();
      if (!userAnswer) { showToast('Please write an answer', 'error'); return; }
    }

    // Determine correctness
    let correct = false;
    if (q.question_type === 'mcq' || q.question_type === 'true_false') {
      correct = userAnswer === q.correct_answer;
    } else if (q.question_type === 'fill_blank') {
      correct = userAnswer.toLowerCase().trim() === (q.correct_answer || '').toLowerCase().trim();
    } else {
      // For short answer & concept, check keyword overlap as heuristic
      correct = checkKeywordOverlap(userAnswer, q.correct_answer || q.explanation || '');
    }

    const marks = q.marks || 1;
    if (correct) score += marks;

    answered[currentIdx] = { userAnswer, correct };

    // Update UI
    if (q.question_type === 'mcq' || q.question_type === 'true_false') {
      quizHost.querySelectorAll('.option').forEach(o => {
        o.classList.add('disabled');
        const val = o.dataset.value;
        if (val === q.correct_answer) o.classList.add('correct');
        else if (val === userAnswer) o.classList.add('wrong');
      });
    } else {
      const input = quizHost.querySelector('#short-input');
      if (input) input.disabled = true;
    }

    showFeedback(q, { userAnswer, correct });
    scoreEl.innerHTML = `<i class="fas fa-star" style="color:var(--bio-yellow)"></i> ${score} pts`;
    quizHost.querySelector('#submit-btn').style.display = 'none';
    quizHost.querySelector('#next-btn').style.display = 'inline-flex';
  }

  function checkKeywordOverlap(userText, correctText) {
    const user = (userText.toLowerCase().match(/[a-z]{4,}/g) || []);
    const correct = (correctText.toLowerCase().match(/[a-z]{4,}/g) || []);
    if (!correct.length) return userText.length > 10;
    const correctSet = new Set(correct);
    const hits = user.filter(w => correctSet.has(w)).length;
    return hits / Math.max(correct.length, 4) > 0.25;
  }

  function showFeedback(q, a) {
    const fb = quizHost.querySelector('#feedback');
    const isOpen = q.question_type === 'short_answer' || q.question_type === 'concept';
    if (a.correct) {
      fb.classList.add('active', 'correct');
      fb.classList.remove('wrong');
      fb.innerHTML = `
        <h4><i class="fas fa-check-circle"></i> ${isOpen ? 'Great answer!' : 'Correct!'} 🎉</h4>
        ${q.explanation ? `<p>${escapeHtml(q.explanation)}</p>` : ''}
      `;
    } else {
      fb.classList.add('active', 'wrong');
      fb.classList.remove('correct');
      fb.innerHTML = `
        <h4><i class="fas fa-times-circle"></i> ${isOpen ? 'Not quite — check the suggested answer.' : 'Not quite'}</h4>
        ${q.correct_answer ? `<p class="correct-answer">💡 Answer: ${escapeHtml(q.correct_answer)}</p>` : ''}
        ${q.explanation ? `<p>${escapeHtml(q.explanation)}</p>` : ''}
      `;
    }
  }

  function nextQuestion() {
    if (currentIdx < questions.length - 1) {
      currentIdx++;
      renderQuestion();
    } else {
      finishQuiz();
    }
  }

  async function finishQuiz() {
    quizArea.style.display = 'none';
    finishArea.style.display = 'block';

    const total = questions.reduce((acc, q) => acc + (q.marks || 1), 0);
    const pct = total ? Math.round(score / total * 100) : 0;
    const deg = Math.min(360, pct * 3.6);

    let emoji = '🎉', comment = 'Great work!';
    if (pct >= 90) { emoji = '🌟'; comment = 'Outstanding! You\'re a biology superstar!'; }
    else if (pct >= 75) { emoji = '🎉'; comment = 'Great work! You know your stuff.'; }
    else if (pct >= 50) { emoji = '📖'; comment = 'Good effort — review a few chapters and try again.'; }
    else { emoji = '💪'; comment = 'Don\'t worry! Revisit the summaries and give it another go.'; }

    finishArea.innerHTML = `
      <div class="finish-card">
        <div class="score-circle" style="--score-deg:${deg}deg;"><span>${pct}%</span></div>
        <h2>${emoji} Practice Complete!</h2>
        <p class="text-muted mb-3">${comment}</p>
        <div style="display:flex;justify-content:center;gap:30px;flex-wrap:wrap;margin-bottom:24px;">
          <div><strong style="font-size:1.8rem;color:var(--bio-green-dark);">${score}</strong><div class="text-muted">Points earned</div></div>
          <div><strong style="font-size:1.8rem;color:var(--ink);">${total}</strong><div class="text-muted">Possible points</div></div>
          <div><strong style="font-size:1.8rem;color:var(--bio-blue-dark);">${answered.filter(a => a && a.correct).length}</strong><div class="text-muted">Correct</div></div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;">
          <button class="btn btn-primary" id="retry"><i class="fas fa-redo"></i> Try Again</button>
          <button class="btn btn-outline" id="change"><i class="fas fa-filter"></i> Change Filters</button>
          <a href="mock-exam.html" class="btn btn-blue"><i class="fas fa-file-signature"></i> Try Mock Exam</a>
        </div>
      </div>
    `;

    finishArea.querySelector('#retry').addEventListener('click', startQuiz);
    finishArea.querySelector('#change').addEventListener('click', () => {
      finishArea.style.display = 'none';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // Log progress
    try {
      await api.create('study_progress', {
        id: uid('p_'),
        document_id: docSelect.value,
        chapter_id: chapterSelect.value || '',
        activity_type: 'practiced_questions',
        score,
        total,
        timestamp: Date.now()
      });
    } catch { /* ignore */ }
  }

})();
