/* Mock Exam Builder */

(async function () {
  const noDocs = document.getElementById('no-docs');
  const examArea = document.getElementById('exam-area');
  const docSelect = document.getElementById('doc-select');
  const examTitle = document.getElementById('exam-title');
  const chapterPicker = document.getElementById('chapter-picker');
  const typeGrid = document.getElementById('type-grid');
  const difficulty = document.getElementById('difficulty');
  const countRange = document.getElementById('count-range');
  const countVal = document.getElementById('count-val');
  const countLabel = document.getElementById('count-label');
  const durRange = document.getElementById('dur-range');
  const durVal = document.getElementById('dur-val');
  const durLabel = document.getElementById('dur-label');
  const generateBtn = document.getElementById('generate-btn');
  const output = document.getElementById('exam-output');

  const sChapters = document.getElementById('s-chapters');
  const sTypes = document.getElementById('s-types');
  const sCount = document.getElementById('s-count');
  const sDiff = document.getElementById('s-diff');
  const sDur = document.getElementById('s-dur');

  let docs = [];
  let chapters = [];

  try {
    const res = await api.list('documents');
    docs = (res.data || []).filter(d => !d.deleted);
    docs.sort((a, b) => (b.uploaded_at || 0) - (a.uploaded_at || 0));
  } catch {}

  if (!docs.length) {
    noDocs.style.display = 'block';
    return;
  }
  examArea.style.display = 'block';

  docs.forEach(d => {
    const opt = document.createElement('option');
    opt.value = d.id;
    opt.textContent = d.title;
    docSelect.appendChild(opt);
  });

  async function loadChapters() {
    chapterPicker.innerHTML = '<div class="text-muted" style="padding:10px;"><i class="fas fa-spinner fa-spin"></i> Loading…</div>';
    try {
      const res = await api.list('chapters', { limit: 500 });
      chapters = (res.data || []).filter(c => c.document_id === docSelect.value && !c.deleted);
      chapters.sort((a, b) => (a.chapter_number || 0) - (b.chapter_number || 0));
      renderChapterChecks();
    } catch { chapterPicker.innerHTML = '<div class="text-muted">Could not load chapters</div>'; }
  }

  function renderChapterChecks() {
    if (!chapters.length) {
      chapterPicker.innerHTML = '<div class="text-muted" style="padding:10px;">No chapters in this textbook</div>';
      updateSummary();
      return;
    }
    chapterPicker.innerHTML = chapters.map(c => `
      <label class="chapter-check">
        <input type="checkbox" value="${c.id}" checked>
        <span class="ch-label">Ch ${c.chapter_number}: ${escapeHtml(c.title)}</span>
      </label>
    `).join('');
    chapterPicker.querySelectorAll('input').forEach(i => i.addEventListener('change', updateSummary));
    updateSummary();
  }

  docSelect.addEventListener('change', loadChapters);
  await loadChapters();

  // Type toggles
  typeGrid.querySelectorAll('.type-toggle').forEach(t => {
    t.addEventListener('click', () => {
      t.classList.toggle('active');
      updateSummary();
    });
  });

  // Ranges
  countRange.addEventListener('input', () => {
    countVal.textContent = countRange.value;
    countLabel.textContent = countRange.value;
    updateSummary();
  });
  durRange.addEventListener('input', () => {
    durVal.textContent = durRange.value;
    durLabel.textContent = durRange.value;
    updateSummary();
  });
  difficulty.addEventListener('change', updateSummary);

  function getSelectedChapterIds() {
    return Array.from(chapterPicker.querySelectorAll('input:checked')).map(i => i.value);
  }
  function getSelectedTypes() {
    return Array.from(typeGrid.querySelectorAll('.type-toggle.active')).map(t => t.dataset.type);
  }

  function updateSummary() {
    sChapters.textContent = getSelectedChapterIds().length;
    sTypes.textContent = getSelectedTypes().length;
    sCount.textContent = countRange.value;
    sDiff.textContent = difficulty.value.charAt(0).toUpperCase() + difficulty.value.slice(1);
    sDur.textContent = durRange.value + ' min';
  }

  generateBtn.addEventListener('click', generateExam);

  async function generateExam() {
    const chIds = getSelectedChapterIds();
    const types = getSelectedTypes();
    const count = parseInt(countRange.value);
    const diff = difficulty.value;

    if (!chIds.length) return showToast('Please select at least one chapter', 'error');
    if (!types.length) return showToast('Please select at least one question type', 'error');

    generateBtn.disabled = true;
    generateBtn.innerHTML = '<div class="spinner" style="width:18px;height:18px;border-width:2px;"></div> Generating…';

    try {
      const res = await api.list('questions', { limit: 1000 });
      let all = (res.data || []).filter(q => !q.deleted && chIds.includes(q.chapter_id) && types.includes(q.question_type));
      if (diff !== 'mixed') all = all.filter(q => q.difficulty === diff);

      if (!all.length) {
        showToast('No questions match your filters. Try a different setup.', 'error');
        return;
      }

      // Smart pick: distribute across chapters and types
      const picked = smartPick(all, count, chIds, types);

      // Build exam record
      const examId = uid('exam_');
      const totalMarks = picked.reduce((a, q) => a + (q.marks || 1), 0);
      const examRow = {
        id: examId,
        title: examTitle.value || 'Biology Mock Exam',
        document_id: docSelect.value,
        chapter_ids: chIds,
        question_ids: picked.map(q => q.id),
        total_questions: picked.length,
        total_marks: totalMarks,
        duration_minutes: parseInt(durRange.value),
        difficulty: diff,
        created_at: Date.now()
      };
      await api.create('mock_exams', examRow);
      showToast('Exam generated and saved!');

      renderExam(examRow, picked);

      // Log progress
      await api.create('study_progress', {
        id: uid('p_'),
        document_id: docSelect.value,
        chapter_id: '',
        activity_type: 'took_exam',
        score: 0,
        total: totalMarks,
        timestamp: Date.now()
      });
    } catch (e) {
      console.error(e);
      showToast('Failed to generate exam', 'error');
    } finally {
      generateBtn.disabled = false;
      generateBtn.innerHTML = '<i class="fas fa-bolt"></i> Generate Exam';
    }
  }

  function smartPick(pool, count, chIds, types) {
    // Group by chapter & type, round-robin pick
    const perType = {};
    types.forEach(t => { perType[t] = pool.filter(q => q.question_type === t); });
    types.forEach(t => perType[t].sort(() => Math.random() - 0.5));

    const result = [];
    let idx = 0;
    let safety = 0;
    while (result.length < count && safety < count * 5) {
      const t = types[idx % types.length];
      const bucket = perType[t];
      if (bucket && bucket.length) {
        const q = bucket.shift();
        if (q && !result.includes(q)) result.push(q);
      }
      idx++;
      safety++;
      if (types.every(x => !perType[x].length)) break;
    }
    // If we still need more, fill from rest of pool
    if (result.length < count) {
      const rest = pool.filter(q => !result.includes(q));
      rest.sort(() => Math.random() - 0.5);
      while (result.length < count && rest.length) result.push(rest.shift());
    }
    // Order by chapter
    result.sort((a, b) => {
      const ca = chapters.find(c => c.id === a.chapter_id)?.chapter_number || 0;
      const cb = chapters.find(c => c.id === b.chapter_id)?.chapter_number || 0;
      if (ca !== cb) return ca - cb;
      const typeOrder = ['mcq', 'true_false', 'fill_blank', 'short_answer', 'concept'];
      return typeOrder.indexOf(a.question_type) - typeOrder.indexOf(b.question_type);
    });
    return result;
  }

  function groupByType(questions) {
    const groups = {};
    questions.forEach(q => {
      if (!groups[q.question_type]) groups[q.question_type] = [];
      groups[q.question_type].push(q);
    });
    return groups;
  }

  function renderExam(exam, questions) {
    const groups = groupByType(questions);
    const typeLabels = {
      mcq: 'Section A — Multiple Choice Questions',
      true_false: 'Section B — True or False',
      fill_blank: 'Section C — Fill in the Blanks',
      short_answer: 'Section D — Short Answer Questions',
      concept: 'Section E — Concept Questions',
    };
    const order = ['mcq', 'true_false', 'fill_blank', 'short_answer', 'concept'];
    const doc = docs.find(d => d.id === exam.document_id);

    let html = `
      <div class="exam-paper" id="exam-paper">
        <h1>${escapeHtml(exam.title)}</h1>
        <div class="exam-header-info">
          ${escapeHtml(doc?.title || 'Biology')} · ${escapeHtml(doc?.grade_level || 'Grade 9')}
          <br>Total Marks: ${exam.total_marks} &nbsp; · &nbsp; Duration: ${exam.duration_minutes} minutes
        </div>

        <div class="exam-instructions no-print-section">
          <h3>📋 Instructions</h3>
          <ul>
            <li>Read all questions carefully before answering.</li>
            <li>Total questions: ${exam.total_questions}. Total marks: ${exam.total_marks}.</li>
            <li>Time allowed: ${exam.duration_minutes} minutes.</li>
            <li>Attempt all questions.</li>
            <li>Marks for each question are shown in brackets.</li>
          </ul>
        </div>
    `;

    let qNum = 1;
    for (const type of order) {
      const bucket = groups[type];
      if (!bucket || !bucket.length) continue;
      html += `<div class="exam-section">
        <div class="exam-section-head">${typeLabels[type]} [${bucket.reduce((a, q) => a + (q.marks || 1), 0)} marks]</div>`;
      bucket.forEach(q => {
        html += `<div class="exam-q">
          <div class="exam-q-text"><strong>${qNum}.</strong> ${escapeHtml(q.question_text)} <em style="color:#888;">[${q.marks || 1}]</em></div>`;
        if (q.question_type === 'mcq' && q.options?.length) {
          html += `<div class="exam-opts">` +
            q.options.map((o, i) => `<div>(${String.fromCharCode(65 + i)}) ${escapeHtml(o)}</div>`).join('') +
            `</div>`;
        } else if (q.question_type === 'true_false') {
          html += `<div class="exam-opts"><div>(A) True &nbsp;&nbsp; (B) False</div></div>`;
        } else if (q.question_type === 'short_answer' || q.question_type === 'concept') {
          html += `<div class="exam-answer-space"></div>`.repeat(q.question_type === 'concept' ? 5 : 3);
        } else if (q.question_type === 'fill_blank') {
          html += `<div class="exam-answer-space"></div>`;
        }
        html += `</div>`;
        qNum++;
      });
      html += `</div>`;
    }

    // Answer key
    html += `<div class="answer-key">
      <h2>🔑 Answer Key</h2>`;
    let aNum = 1;
    for (const type of order) {
      const bucket = groups[type];
      if (!bucket || !bucket.length) continue;
      bucket.forEach(q => {
        html += `<div class="answer-key-item">
          <span class="answer-key-num">${aNum}.</span>
          <span><strong>${escapeHtml(q.correct_answer || '—')}</strong>${q.explanation ? `<br><small style="color:#666;">${escapeHtml(q.explanation)}</small>` : ''}</span>
        </div>`;
        aNum++;
      });
    }
    html += `</div></div>`;

    // Action buttons
    html = `
      <div class="mt-4" style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin:30px 0;">
        <button class="btn btn-primary" id="pdf-exam"><i class="fas fa-file-pdf"></i> Export PDF</button>
        <button class="btn btn-blue" id="print-exam"><i class="fas fa-print"></i> Print</button>
        <a href="dashboard.html" class="btn btn-outline"><i class="fas fa-chart-line"></i> View Dashboard</a>
      </div>
    ` + html;

    output.innerHTML = html;
    output.querySelector('#exam-paper').scrollIntoView({ behavior: 'smooth', block: 'start' });

    output.querySelector('#print-exam').addEventListener('click', () => window.print());
    output.querySelector('#pdf-exam').addEventListener('click', () => exportExamPDF(exam, questions, doc));
  }

  function exportExamPDF(exam, questions, doc) {
    try {
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = 50;
      let y = margin;

      const check = (addHeight = 0) => {
        if (y + addHeight > pageH - margin) {
          pdf.addPage();
          y = margin;
        }
      };

      // Title
      pdf.setFillColor(52, 199, 122);
      pdf.rect(0, 0, pageW, 50, 'F');
      pdf.setTextColor(255);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(16);
      pdf.text('BioBuddy Mock Exam', margin, 32);
      y = 70;

      pdf.setTextColor(30);
      pdf.setFontSize(18);
      pdf.text(exam.title, margin, y, { maxWidth: pageW - margin * 2 });
      y += 24;

      pdf.setFontSize(10);
      pdf.setTextColor(100);
      pdf.text(`${doc?.title || 'Biology'} · ${doc?.grade_level || 'Grade 9'}`, margin, y);
      y += 14;
      pdf.text(`Total Marks: ${exam.total_marks}   |   Duration: ${exam.duration_minutes} minutes   |   Questions: ${exam.total_questions}`, margin, y);
      y += 22;

      // Instructions
      pdf.setDrawColor(230);
      pdf.line(margin, y, pageW - margin, y);
      y += 16;
      pdf.setFontSize(11);
      pdf.setTextColor(30);
      pdf.setFont('helvetica', 'bold');
      pdf.text('Instructions:', margin, y); y += 14;
      pdf.setFont('helvetica', 'normal');
      const inst = [
        '• Read all questions carefully before answering.',
        '• Attempt all questions.',
        '• Marks are shown in brackets [  ].',
        `• Time allowed: ${exam.duration_minutes} minutes.`
      ];
      inst.forEach(i => { check(14); pdf.text(i, margin, y); y += 13; });
      y += 10;

      const groups = groupByType(questions);
      const typeLabels = {
        mcq: 'Section A — Multiple Choice Questions',
        true_false: 'Section B — True or False',
        fill_blank: 'Section C — Fill in the Blanks',
        short_answer: 'Section D — Short Answer Questions',
        concept: 'Section E — Concept Questions',
      };
      const order = ['mcq', 'true_false', 'fill_blank', 'short_answer', 'concept'];

      let qNum = 1;
      for (const type of order) {
        const bucket = groups[type];
        if (!bucket || !bucket.length) continue;
        check(40);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(12);
        pdf.setTextColor(39, 167, 100);
        pdf.text(typeLabels[type], margin, y);
        y += 16;
        pdf.setDrawColor(39, 167, 100);
        pdf.line(margin, y - 10, pageW - margin, y - 10);
        pdf.setTextColor(30);

        for (const q of bucket) {
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(10);
          const qText = `${qNum}. ${q.question_text}  [${q.marks || 1}]`;
          const lines = pdf.splitTextToSize(qText, pageW - margin * 2);
          check(lines.length * 13 + 20);
          lines.forEach(l => { pdf.text(l, margin, y); y += 13; });

          pdf.setFont('helvetica', 'normal');
          if (q.question_type === 'mcq' && q.options?.length) {
            q.options.forEach((o, i) => {
              const ol = pdf.splitTextToSize(`(${String.fromCharCode(65 + i)}) ${o}`, pageW - margin * 2 - 15);
              ol.forEach(l => { check(12); pdf.text(l, margin + 15, y); y += 12; });
            });
          } else if (q.question_type === 'true_false') {
            check(12); pdf.text('(A) True     (B) False', margin + 15, y); y += 12;
          } else if (q.question_type === 'short_answer' || q.question_type === 'concept') {
            const lineCount = q.question_type === 'concept' ? 5 : 3;
            for (let i = 0; i < lineCount; i++) {
              check(18);
              pdf.setDrawColor(200);
              pdf.line(margin + 15, y + 5, pageW - margin, y + 5);
              y += 18;
            }
          } else if (q.question_type === 'fill_blank') {
            check(18);
            pdf.setDrawColor(200);
            pdf.line(margin + 15, y + 5, pageW - margin, y + 5);
            y += 18;
          }
          y += 6;
          qNum++;
        }
        y += 10;
      }

      // Answer key on new page
      pdf.addPage();
      y = margin;
      pdf.setFillColor(52, 199, 122);
      pdf.rect(0, 0, pageW, 40, 'F');
      pdf.setTextColor(255);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(14);
      pdf.text('🔑 Answer Key', margin, 26);
      y = 60;
      pdf.setTextColor(30);
      pdf.setFontSize(10);

      let aNum = 1;
      for (const type of order) {
        const bucket = groups[type];
        if (!bucket || !bucket.length) continue;
        bucket.forEach(q => {
          check(28);
          pdf.setFont('helvetica', 'bold');
          pdf.text(`${aNum}. ${q.correct_answer || '—'}`, margin, y);
          y += 13;
          if (q.explanation) {
            pdf.setFont('helvetica', 'normal');
            pdf.setTextColor(100);
            const lines = pdf.splitTextToSize(q.explanation, pageW - margin * 2 - 10);
            lines.forEach(l => { check(12); pdf.text(l, margin + 10, y); y += 12; });
            pdf.setTextColor(30);
          }
          y += 4;
          aNum++;
        });
      }

      pdf.save(`BioBuddy_Exam_${exam.title.replace(/[^\w]+/g,'_').slice(0,30)}.pdf`);
      showToast('Exam PDF downloaded!');
    } catch (err) {
      console.error(err);
      showToast('Could not export PDF', 'error');
    }
  }

})();
