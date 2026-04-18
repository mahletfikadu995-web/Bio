/* Upload page — file ingestion + AI processing pipeline */

(function () {
  const dropzone = document.getElementById('dropzone');
  const fileInput = document.getElementById('file-input');
  const browseBtn = document.getElementById('browse-btn');
  const useSample = document.getElementById('use-sample');
  const progressCard = document.getElementById('progress-card');
  const progressBar = document.getElementById('progress-bar');
  const progressPercent = document.getElementById('progress-percent');
  const progressTitle = document.getElementById('progress-title');
  const progressSubtitle = document.getElementById('progress-subtitle');

  const subjectInput = document.getElementById('subject');
  const gradeInput = document.getElementById('grade');
  const qCountInput = document.getElementById('qcount');

  // Click/keyboard triggers
  dropzone.addEventListener('click', e => {
    if (e.target.closest('#browse-btn') || e.target === dropzone || e.target.closest('.dropzone-icon') || e.target.tagName === 'H3' || e.target.tagName === 'P') {
      fileInput.click();
    }
  });
  browseBtn.addEventListener('click', e => { e.stopPropagation(); fileInput.click(); });
  dropzone.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }});

  // Drag & drop
  ['dragenter', 'dragover'].forEach(ev => dropzone.addEventListener(ev, e => {
    e.preventDefault(); e.stopPropagation();
    dropzone.classList.add('drag-over');
  }));
  ['dragleave', 'drop'].forEach(ev => dropzone.addEventListener(ev, e => {
    e.preventDefault(); e.stopPropagation();
    dropzone.classList.remove('drag-over');
  }));
  dropzone.addEventListener('drop', e => {
    const files = e.dataTransfer.files;
    if (files && files.length) handleFile(files[0]);
  });

  fileInput.addEventListener('change', e => {
    if (e.target.files[0]) handleFile(e.target.files[0]);
  });

  useSample.addEventListener('click', () => {
    const blob = new Blob([window.SAMPLE_TEXTBOOK], { type: 'text/plain' });
    const file = new File([blob], 'Sample_Grade9_Biology.txt', { type: 'text/plain' });
    handleFile(file);
  });

  // Step tracking
  function setStep(stepKey, state) {
    const steps = document.querySelectorAll('.p-step');
    const order = ['extract', 'chapters', 'summarize', 'questions', 'save'];
    const currentIdx = order.indexOf(stepKey);
    steps.forEach(el => {
      const k = el.dataset.step;
      const i = order.indexOf(k);
      el.classList.remove('active', 'done');
      if (i < currentIdx) el.classList.add('done');
      else if (i === currentIdx) el.classList.add(state === 'done' ? 'done' : 'active');
    });
  }

  function setProgress(pct, title, subtitle) {
    progressBar.style.width = pct + '%';
    progressPercent.textContent = Math.round(pct) + '%';
    if (title) progressTitle.textContent = title;
    if (subtitle) progressSubtitle.textContent = subtitle;
  }

  async function handleFile(file) {
    // Validation
    const maxSize = 25 * 1024 * 1024;
    if (file.size > maxSize) {
      showToast('File is too large (max 25 MB). Try a smaller textbook.', 'error');
      return;
    }
    const name = file.name.toLowerCase();
    if (!/\.(pdf|docx|txt)$/.test(name)) {
      showToast('Unsupported file. Please use PDF, DOCX, or TXT.', 'error');
      return;
    }

    progressCard.classList.add('active');
    progressCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setProgress(0, 'Starting up…', `Reading ${file.name}`);

    try {
      // 1. Extract text
      setStep('extract', 'active');
      setProgress(8, 'Extracting text…', 'Reading your file page by page');
      await sleep(50);
      const rawText = await BioAI.extractText(file);
      if (!rawText || rawText.length < 200) {
        throw new Error('The file seems mostly empty or contains only images. Try a text-based textbook.');
      }
      setStep('extract', 'done');
      setProgress(20, 'Text extracted!', `Read ${BioAI.wordCount(rawText).toLocaleString()} words`);
      await sleep(200);

      // 2. Detect chapters
      setStep('chapters', 'active');
      setProgress(30, 'Detecting chapters…', 'Looking for headings and sections');
      await sleep(100);
      const chapters = BioAI.detectChapters(rawText);
      if (!chapters.length) throw new Error('Could not detect any chapters.');
      setStep('chapters', 'done');
      setProgress(40, `Found ${chapters.length} chapter${chapters.length === 1 ? '' : 's'}!`, `Ready to summarize`);
      await sleep(200);

      // 3. Create document record
      const docId = uid('doc_');
      const documentRow = {
        id: docId,
        title: file.name.replace(/\.[^.]+$/, ''),
        file_type: name.endsWith('.pdf') ? 'pdf' : name.endsWith('.docx') ? 'docx' : 'txt',
        file_size: file.size,
        total_chapters: chapters.length,
        total_words: BioAI.wordCount(rawText),
        status: 'processing',
        subject: subjectInput.value || 'Biology',
        grade_level: gradeInput.value || 'Grade 9',
        uploaded_at: Date.now()
      };
      await api.create('documents', documentRow);

      // 4. Summarize + generate questions for each chapter
      setStep('summarize', 'active');
      const qPerType = parseInt(qCountInput.value) || 3;
      const totalSteps = chapters.length * 2;
      let stepIdx = 0;

      for (let i = 0; i < chapters.length; i++) {
        const ch = chapters[i];
        setProgress(40 + (stepIdx / totalSteps) * 30, `Summarizing Chapter ${i + 1}…`, `"${ch.title}"`);
        await sleep(20);

        const processed = BioAI.processChapter(ch);
        const chapterId = uid('ch_');

        const chapterRow = {
          id: chapterId,
          document_id: docId,
          chapter_number: ch.number,
          title: ch.title,
          raw_text: ch.text.slice(0, 8000), // cap for storage
          word_count: processed.wordCount,
          summary: processed.summary,
          key_concepts: processed.keyConcepts,
          definitions: JSON.stringify(processed.definitions),
          important_points: processed.importantPoints,
          progress_status: 'not_started'
        };
        await api.create('chapters', chapterRow);
        stepIdx++;

        // Questions
        if (i === 0) setStep('questions', 'active');
        setProgress(40 + (stepIdx / totalSteps) * 50, `Generating questions for Chapter ${i + 1}…`, `"${ch.title}"`);
        await sleep(20);
        const questions = BioAI.generateQuestionsForChapter(ch, processed, qPerType);
        for (const q of questions) {
          const qRow = {
            id: uid('q_'),
            chapter_id: chapterId,
            document_id: docId,
            question_type: q.question_type,
            difficulty: q.difficulty,
            question_text: q.question_text,
            options: q.options || [],
            correct_answer: q.correct_answer || '',
            explanation: q.explanation || '',
            marks: q.marks || 1
          };
          await api.create('questions', qRow);
        }
        stepIdx++;
      }

      setStep('summarize', 'done');
      setStep('questions', 'done');

      // 5. Finalize
      setStep('save', 'active');
      setProgress(95, 'Saving to your library…', 'Almost done');
      await api.update('documents', docId, { status: 'ready' });
      setStep('save', 'done');
      setProgress(100, '✅ All done!', `Your ${chapters.length}-chapter book is ready to study`);

      showToast(`Processed ${chapters.length} chapters successfully!`);

      // Show "go view" CTA
      setTimeout(() => {
        const existing = document.getElementById('done-ctas');
        if (existing) return;
        const ctaDiv = document.createElement('div');
        ctaDiv.id = 'done-ctas';
        ctaDiv.style.cssText = 'margin-top:24px;display:flex;gap:12px;flex-wrap:wrap;justify-content:center;';
        ctaDiv.innerHTML = `
          <a href="summaries.html?doc=${docId}" class="btn btn-primary btn-lg"><i class="fas fa-book-open"></i> View Summaries</a>
          <a href="questions.html?doc=${docId}" class="btn btn-blue btn-lg"><i class="fas fa-question-circle"></i> Practice Questions</a>
          <a href="dashboard.html" class="btn btn-outline btn-lg"><i class="fas fa-chart-line"></i> Go to Dashboard</a>
        `;
        progressCard.appendChild(ctaDiv);
      }, 400);

    } catch (err) {
      console.error(err);
      showToast(err.message || 'Something went wrong while processing your file.', 'error');
      setProgress(0, 'Oops — something went wrong', err.message || 'Please try again with a different file.');
      progressBar.style.background = 'linear-gradient(90deg, var(--bio-coral), #ff7158)';
    }
  }

  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

})();
