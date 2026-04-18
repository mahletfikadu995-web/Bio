/* Chapter Summaries viewer */

(async function () {
  const docSelect = document.getElementById('doc-select');
  const chapterList = document.getElementById('chapter-list');
  const main = document.getElementById('summary-main');
  const noDocs = document.getElementById('no-docs');
  const layout = document.getElementById('layout');

  const urlParams = new URLSearchParams(location.search);
  let currentDocId = urlParams.get('doc');
  let currentChapterId = urlParams.get('chapter');

  let docs = [];
  let chapters = [];

  // Load documents
  try {
    const res = await api.list('documents', { sort: 'uploaded_at' });
    docs = (res.data || []).filter(d => !d.deleted);
    docs.sort((a, b) => (b.uploaded_at || 0) - (a.uploaded_at || 0));
  } catch (e) {
    console.error(e);
    showToast('Could not load your library', 'error');
  }

  if (!docs.length) {
    noDocs.style.display = 'block';
    layout.style.display = 'none';
    return;
  }
  layout.style.display = 'grid';

  // Populate doc select
  docs.forEach(d => {
    const opt = document.createElement('option');
    opt.value = d.id;
    opt.textContent = `${d.title} (${d.total_chapters} ch)`;
    docSelect.appendChild(opt);
  });

  if (!currentDocId || !docs.find(d => d.id === currentDocId)) {
    currentDocId = docs[0].id;
  }
  docSelect.value = currentDocId;

  docSelect.addEventListener('change', async () => {
    currentDocId = docSelect.value;
    currentChapterId = null;
    await loadChapters();
  });

  async function loadChapters() {
    chapterList.innerHTML = '<li style="padding:10px;color:var(--ink-muted);"><i class="fas fa-spinner fa-spin"></i> Loading…</li>';
    main.innerHTML = '<div class="empty-state"><div class="spinner" style="margin:0 auto 16px;"></div><p>Loading chapters…</p></div>';

    try {
      const res = await api.list('chapters', { limit: 500 });
      chapters = (res.data || []).filter(c => c.document_id === currentDocId && !c.deleted);
      chapters.sort((a, b) => (a.chapter_number || 0) - (b.chapter_number || 0));
    } catch (e) {
      showToast('Could not load chapters', 'error');
      return;
    }

    renderChapterList();

    if (!currentChapterId || !chapters.find(c => c.id === currentChapterId)) {
      currentChapterId = chapters[0]?.id;
    }
    if (currentChapterId) renderChapter(currentChapterId);
  }

  function renderChapterList() {
    if (!chapters.length) {
      chapterList.innerHTML = '<li style="padding:10px;color:var(--ink-muted);">No chapters found</li>';
      return;
    }
    chapterList.innerHTML = chapters.map(c => `
      <li class="chapter-item ${c.id === currentChapterId ? 'active' : ''}" data-id="${c.id}">
        <span class="ch-num">${c.chapter_number}</span>
        <span class="ch-title">${escapeHtml(c.title)}</span>
      </li>
    `).join('');
    chapterList.querySelectorAll('.chapter-item').forEach(el => {
      el.addEventListener('click', () => {
        currentChapterId = el.dataset.id;
        chapterList.querySelectorAll('.chapter-item').forEach(x => x.classList.remove('active'));
        el.classList.add('active');
        renderChapter(currentChapterId);
      });
    });
  }

  function renderChapter(id) {
    const c = chapters.find(x => x.id === id);
    if (!c) return;
    let definitions = [];
    try { definitions = typeof c.definitions === 'string' ? JSON.parse(c.definitions) : (c.definitions || []); }
    catch { definitions = []; }

    const keyConcepts = c.key_concepts || [];
    const importantPoints = c.important_points || [];
    const status = c.progress_status || 'not_started';

    main.innerHTML = `
      <div class="summary-head">
        <div>
          <div class="badge badge-blue" style="margin-bottom:8px;">Chapter ${c.chapter_number}</div>
          <h1>${escapeHtml(c.title)}</h1>
          <div class="meta">
            <span><i class="fas fa-align-left"></i> ${(c.word_count || 0).toLocaleString()} words</span>
            <span><i class="fas fa-lightbulb"></i> ${keyConcepts.length} concepts</span>
            <span><i class="fas fa-book-open"></i> ${definitions.length} definitions</span>
          </div>
        </div>
        <div class="summary-actions">
          <button class="btn btn-ghost btn-sm" id="print-btn"><i class="fas fa-print"></i> Print</button>
          <button class="btn btn-blue btn-sm" id="pdf-btn"><i class="fas fa-file-pdf"></i> Export PDF</button>
          <a href="questions.html?doc=${c.document_id}&chapter=${c.id}" class="btn btn-primary btn-sm">
            <i class="fas fa-question-circle"></i> Practice
          </a>
        </div>
      </div>

      <div class="section-block">
        <label class="form-label">Study progress</label>
        <div class="progress-pill">
          <button class="pill-btn ${status==='not_started'?'active':''}" data-status="not_started">📘 Not started</button>
          <button class="pill-btn ${status==='studying'?'active':''}" data-status="studying">📖 Studying</button>
          <button class="pill-btn ${status==='revised'?'active':''}" data-status="revised">🔄 Revised</button>
          <button class="pill-btn ${status==='completed'?'active':''}" data-status="completed">✅ Mastered</button>
        </div>
      </div>

      <div class="section-block">
        <h2><span class="section-icon green"><i class="fas fa-file-alt"></i></span> Summary</h2>
        <div class="summary-text">${escapeHtml(c.summary || 'No summary available.').replace(/\n/g, '<br>')}</div>
      </div>

      ${keyConcepts.length ? `
      <div class="section-block">
        <h2><span class="section-icon blue"><i class="fas fa-lightbulb"></i></span> Key Concepts</h2>
        <div class="concepts-grid">
          ${keyConcepts.map(k => `<span class="concept-chip">${escapeHtml(k)}</span>`).join('')}
        </div>
      </div>
      ` : ''}

      ${definitions.length ? `
      <div class="section-block">
        <h2><span class="section-icon yellow"><i class="fas fa-book-open"></i></span> Definitions</h2>
        <div class="def-list">
          ${definitions.map(d => `
            <div class="def-item">
              <div class="def-term">${escapeHtml(d.term)}</div>
              <div class="def-text">${escapeHtml(d.definition)}</div>
            </div>
          `).join('')}
        </div>
      </div>
      ` : ''}

      ${importantPoints.length ? `
      <div class="section-block">
        <h2><span class="section-icon coral"><i class="fas fa-star"></i></span> Important Points</h2>
        <ul class="points-list">
          ${importantPoints.map(p => `
            <li class="point-item"><i class="fas fa-check-circle"></i><span>${escapeHtml(p)}</span></li>
          `).join('')}
        </ul>
      </div>
      ` : ''}
    `;

    // Progress buttons
    main.querySelectorAll('.pill-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const status = btn.dataset.status;
        main.querySelectorAll('.pill-btn').forEach(x => x.classList.remove('active'));
        btn.classList.add('active');
        try {
          await api.update('chapters', c.id, { progress_status: status });
          c.progress_status = status;
          showToast(`Marked as "${btn.textContent.trim()}"`);
          // Log progress activity
          await api.create('study_progress', {
            id: uid('p_'),
            document_id: c.document_id,
            chapter_id: c.id,
            activity_type: 'read_summary',
            score: 0,
            total: 0,
            timestamp: Date.now()
          });
        } catch { showToast('Could not save progress', 'error'); }
      });
    });

    // Print
    main.querySelector('#print-btn').addEventListener('click', () => window.print());

    // Export PDF
    main.querySelector('#pdf-btn').addEventListener('click', () => exportChapterPDF(c, definitions));
  }

  function exportChapterPDF(chapter, definitions) {
    try {
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth();
      const margin = 50;
      let y = margin;

      // Header
      doc.setFillColor(52, 199, 122);
      doc.rect(0, 0, pageW, 60, 'F');
      doc.setTextColor(255);
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text('BioBuddy — Chapter Summary', margin, 38);
      y = 90;

      doc.setTextColor(30);
      doc.setFontSize(20);
      doc.text(`Chapter ${chapter.chapter_number}: ${chapter.title}`, margin, y, { maxWidth: pageW - margin * 2 });
      y += 30;

      doc.setFontSize(10);
      doc.setTextColor(100);
      doc.text(`${(chapter.word_count || 0).toLocaleString()} words · Generated by BioBuddy`, margin, y);
      y += 25;

      const addSection = (title, body) => {
        if (y > 720) { doc.addPage(); y = margin; }
        doc.setFontSize(13);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(39, 167, 100);
        doc.text(title, margin, y);
        y += 16;
        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(30);
        const lines = doc.splitTextToSize(body, pageW - margin * 2);
        lines.forEach(line => {
          if (y > 770) { doc.addPage(); y = margin; }
          doc.text(line, margin, y);
          y += 14;
        });
        y += 10;
      };

      addSection('📄 Summary', chapter.summary || '—');

      const concepts = chapter.key_concepts || [];
      if (concepts.length) addSection('💡 Key Concepts', concepts.join(' · '));

      if (definitions.length) {
        if (y > 700) { doc.addPage(); y = margin; }
        doc.setFontSize(13);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(39, 167, 100);
        doc.text('📖 Definitions', margin, y);
        y += 16;
        doc.setFontSize(10);
        definitions.forEach(d => {
          if (y > 750) { doc.addPage(); y = margin; }
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(30);
          doc.text(d.term + ':', margin, y);
          y += 13;
          doc.setFont('helvetica', 'normal');
          const lines = doc.splitTextToSize(d.definition, pageW - margin * 2);
          lines.forEach(l => {
            if (y > 770) { doc.addPage(); y = margin; }
            doc.text(l, margin + 15, y);
            y += 13;
          });
          y += 6;
        });
        y += 8;
      }

      const points = chapter.important_points || [];
      if (points.length) {
        if (y > 700) { doc.addPage(); y = margin; }
        doc.setFontSize(13);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(39, 167, 100);
        doc.text('⭐ Important Points', margin, y);
        y += 16;
        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(30);
        points.forEach(p => {
          if (y > 760) { doc.addPage(); y = margin; }
          const lines = doc.splitTextToSize('• ' + p, pageW - margin * 2 - 10);
          lines.forEach((l, i) => {
            if (y > 770) { doc.addPage(); y = margin; }
            doc.text(l, margin + (i === 0 ? 0 : 10), y);
            y += 13;
          });
          y += 4;
        });
      }

      doc.save(`BioBuddy_Chapter${chapter.chapter_number}_${chapter.title.replace(/[^\w]+/g,'_').slice(0,30)}.pdf`);
      showToast('PDF downloaded!');
    } catch (err) {
      console.error(err);
      showToast('Could not export PDF', 'error');
    }
  }

  await loadChapters();

})();
