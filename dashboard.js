/* Dashboard */

(async function () {
  const docList = document.getElementById('doc-list');
  const activityFeed = document.getElementById('activity-feed');
  const chapList = document.getElementById('chap-list');
  const progressDocSelect = document.getElementById('progress-doc-select');
  const examHistory = document.getElementById('exam-history');

  // Greeting
  const hr = new Date().getHours();
  let greet = 'Hi there';
  if (hr < 12) greet = 'Good morning';
  else if (hr < 17) greet = 'Good afternoon';
  else greet = 'Good evening';
  document.getElementById('greeting').innerHTML = `👋 ${greet}, future biologist!`;

  let docs = [], allChapters = [], allQuestions = [], exams = [], activities = [];

  try {
    const [docsR, chR, qR, exR, prR] = await Promise.all([
      api.list('documents'),
      api.list('chapters', { limit: 500 }),
      api.list('questions', { limit: 1000 }),
      api.list('mock_exams'),
      api.list('study_progress', { limit: 200 }),
    ]);
    docs = (docsR.data || []).filter(d => !d.deleted).sort((a, b) => (b.uploaded_at || 0) - (a.uploaded_at || 0));
    allChapters = (chR.data || []).filter(c => !c.deleted);
    allQuestions = (qR.data || []).filter(q => !q.deleted);
    exams = (exR.data || []).filter(e => !e.deleted).sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
    activities = (prR.data || []).filter(p => !p.deleted).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  } catch (e) {
    console.error(e);
    showToast('Could not load dashboard data', 'error');
  }

  // Stats
  document.getElementById('stat-books').textContent = docs.length;
  document.getElementById('stat-chapters').textContent = allChapters.length;
  document.getElementById('stat-questions').textContent = allQuestions.length;
  document.getElementById('stat-exams').textContent = exams.length;

  // Docs list
  if (!docs.length) {
    docList.innerHTML = `
      <div class="empty-state" style="padding:30px 10px;">
        <div class="empty-state-icon">📚</div>
        <p>No textbooks yet.</p>
        <a href="upload.html" class="btn btn-primary btn-sm mt-2"><i class="fas fa-cloud-upload-alt"></i> Upload Your First</a>
      </div>`;
  } else {
    docList.innerHTML = docs.map(d => {
      const chs = allChapters.filter(c => c.document_id === d.id);
      const completed = chs.filter(c => c.progress_status === 'completed' || c.progress_status === 'revised').length;
      const pct = chs.length ? Math.round(completed / chs.length * 100) : 0;
      const iconCls = d.file_type === 'pdf' ? 'fa-file-pdf' : d.file_type === 'docx' ? 'fa-file-word' : 'fa-file-alt';
      return `
        <div class="doc-card">
          <div class="doc-icon"><i class="fas ${iconCls}"></i></div>
          <div class="doc-info">
            <div class="title">${escapeHtml(d.title)}</div>
            <div class="meta">
              <span>📖 ${d.total_chapters || 0} chapters</span>
              <span>📝 ${d.total_words ? (d.total_words > 1000 ? (d.total_words/1000).toFixed(1) + 'k words' : d.total_words + ' words') : '—'}</span>
              <span>🗓️ ${formatRelative(d.uploaded_at)}</span>
              <span>✅ ${pct}% revised</span>
            </div>
            <div class="progress-bar-sm"><div class="progress-bar-sm-fill" style="width:${pct}%"></div></div>
          </div>
          <div class="doc-actions">
            <a href="summaries.html?doc=${d.id}" class="btn btn-outline btn-sm" title="Summaries"><i class="fas fa-book-open"></i></a>
            <a href="questions.html?doc=${d.id}" class="btn btn-outline btn-sm" title="Practice"><i class="fas fa-question-circle"></i></a>
            <button class="btn btn-outline btn-sm" data-del="${d.id}" title="Remove"><i class="fas fa-trash"></i></button>
          </div>
        </div>`;
    }).join('');
    // Delete handlers
    docList.querySelectorAll('[data-del]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Remove this textbook and all its chapters, questions, and exams?')) return;
        const docId = btn.dataset.del;
        setLoading(true, 'Deleting textbook…', 'Please wait');
        try {
          await api.remove('documents', docId);
          for (const c of allChapters.filter(x => x.document_id === docId)) await api.remove('chapters', c.id);
          for (const q of allQuestions.filter(x => x.document_id === docId)) await api.remove('questions', q.id);
          for (const e of exams.filter(x => x.document_id === docId)) await api.remove('mock_exams', e.id);
          showToast('Textbook removed');
          location.reload();
        } catch (err) {
          showToast('Failed to delete', 'error');
        } finally { setLoading(false); }
      });
    });
  }

  // Activity feed
  if (!activities.length) {
    activityFeed.innerHTML = `
      <div class="empty-state" style="padding:20px 10px;">
        <div class="empty-state-icon">✨</div>
        <p>Your activity will appear here as you study.</p>
      </div>`;
  } else {
    const labels = {
      read_summary: { icon: 'fa-book-reader', color: 'var(--bio-green)', text: 'Read a chapter summary' },
      practiced_questions: { icon: 'fa-question-circle', color: 'var(--bio-blue)', text: 'Practiced questions' },
      took_exam: { icon: 'fa-file-signature', color: 'var(--bio-coral)', text: 'Built a mock exam' },
      reviewed: { icon: 'fa-redo', color: 'var(--bio-purple)', text: 'Reviewed a chapter' }
    };
    activityFeed.innerHTML = activities.slice(0, 8).map(a => {
      const L = labels[a.activity_type] || labels.reviewed;
      const doc = docs.find(d => d.id === a.document_id);
      let extra = '';
      if (a.activity_type === 'practiced_questions' && a.total) {
        extra = ` · <strong>${a.score}/${a.total}</strong> pts`;
      }
      return `
        <div class="activity-item">
          <div class="activity-icon" style="background:${L.color};"><i class="fas ${L.icon}"></i></div>
          <div class="act-text">${L.text}${extra}<br><small style="color:var(--ink-muted);">${escapeHtml(doc?.title || 'Textbook')}</small></div>
          <div class="act-time">${formatRelative(a.timestamp)}</div>
        </div>
      `;
    }).join('');
  }

  // Chapter progress
  if (docs.length) {
    docs.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = d.title;
      progressDocSelect.appendChild(opt);
    });
    progressDocSelect.addEventListener('change', renderChapterProgress);
    renderChapterProgress();
  } else {
    chapList.innerHTML = '<div class="empty-state" style="padding:20px;"><p>No chapters yet.</p></div>';
  }

  function renderChapterProgress() {
    const docId = progressDocSelect.value;
    const chs = allChapters.filter(c => c.document_id === docId).sort((a, b) => (a.chapter_number || 0) - (b.chapter_number || 0));
    if (!chs.length) {
      chapList.innerHTML = '<div class="empty-state" style="padding:20px;"><p>No chapters.</p></div>';
      return;
    }
    const statusLabels = {
      not_started: '📘 Not started',
      studying: '📖 Studying',
      revised: '🔄 Revised',
      completed: '✅ Mastered'
    };
    chapList.innerHTML = chs.map(c => `
      <div class="chap-row">
        <div class="chap-num">${c.chapter_number}</div>
        <div><a href="summaries.html?doc=${c.document_id}&chapter=${c.id}" style="color:var(--ink);">${escapeHtml(c.title)}</a>
          <div style="font-size:0.75rem;color:var(--ink-muted);">${(c.word_count || 0).toLocaleString()} words</div>
        </div>
        <span class="status-chip ${c.progress_status || 'not_started'}">${statusLabels[c.progress_status || 'not_started']}</span>
      </div>
    `).join('');
  }

  // Exam history
  if (!exams.length) {
    examHistory.innerHTML = `
      <div class="empty-state" style="padding:20px 10px;">
        <div class="empty-state-icon">📝</div>
        <p>No mock exams yet.</p>
        <a href="mock-exam.html" class="btn btn-primary btn-sm mt-2"><i class="fas fa-plus"></i> Build One</a>
      </div>`;
  } else {
    examHistory.innerHTML = exams.slice(0, 10).map(e => {
      const doc = docs.find(d => d.id === e.document_id);
      return `
        <div class="doc-card" style="grid-template-columns: auto 1fr auto;">
          <div class="doc-icon" style="background:linear-gradient(135deg,var(--bio-coral),#ff7158);"><i class="fas fa-file-signature"></i></div>
          <div class="doc-info">
            <div class="title">${escapeHtml(e.title)}</div>
            <div class="meta">
              <span>📖 ${escapeHtml(doc?.title || 'Textbook')}</span>
              <span>❓ ${e.total_questions} qs</span>
              <span>⭐ ${e.total_marks} marks</span>
              <span>⏱️ ${e.duration_minutes} min</span>
              <span>🗓️ ${formatRelative(e.created_at)}</span>
            </div>
          </div>
          <div class="doc-actions">
            <button class="btn btn-outline btn-sm" data-del-exam="${e.id}" title="Remove"><i class="fas fa-trash"></i></button>
          </div>
        </div>
      `;
    }).join('');
    examHistory.querySelectorAll('[data-del-exam]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this mock exam record?')) return;
        try {
          await api.remove('mock_exams', btn.dataset.delExam);
          showToast('Exam removed');
          btn.closest('.doc-card').remove();
        } catch { showToast('Failed to delete', 'error'); }
      });
    });
  }

})();
