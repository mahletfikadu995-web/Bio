/* ===========================
   BioBuddy AI Engine
   Client-side intelligent processing of biology content
   - Chapter detection
   - Summarization (TextRank-style)
   - Key concept extraction
   - Definition extraction
   - Question generation (MCQ, short answer, T/F, fill-blank, concept)
   =========================== */

const BioAI = (() => {

  // ---------- English stopwords ----------
  const STOP = new Set(`a about above after again against all am an and any are aren as at be because been before being below between both but by can cannot could did do does doing don down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just let me more most my myself no nor not now of off on once only or other ought our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself yourselves also many may might often one two three four five six seven eight nine ten first second third new also one way get make made like use used using due however therefore thus e.g i.e etc`.split(/\s+/));

  // Biology-specific important terms we emphasize
  const BIO_TERMS = new Set(`cell cells membrane nucleus cytoplasm mitochondria mitochondrion ribosome ribosomes chloroplast chloroplasts photosynthesis respiration organ organism tissue organelle enzyme enzymes protein proteins dna rna gene genes chromosome chromosomes nucleic acid diffusion osmosis active transport glucose oxygen carbon dioxide water chlorophyll atp mitosis meiosis reproduction evolution species ecosystem habitat population community food chain food web producer consumer decomposer bacteria virus plant animal digestion circulation excretion nervous system hormone adaptation heredity genetics trait biodiversity vaccine antibody immune blood heart lung kidney skin skeleton muscle nerve neuron brain plasma tissue nutrient carbohydrate fat lipid vitamin mineral fiber disease pathogen absorption transpiration pollination fertilization embryo zygote stomata xylem phloem root stem leaf flower seed fruit`.split(/\s+/));

  // ---------- Text normalization ----------
  function normalize(text) {
    return text
      .replace(/\r\n/g, '\n')
      .replace(/\u00a0/g, ' ')
      .replace(/[\u2013\u2014]/g, '—') // Normalize en/em dashes
      .replace(/[\u2018\u2019]/g, "'") // Curly quotes
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function splitSentences(text) {
    // Basic sentence splitter that respects common abbreviations
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    // Protect common abbreviations
    const protectedText = clean.replace(/\b(Mr|Mrs|Ms|Dr|Prof|St|etc|e\.g|i\.e|vs|Fig|No)\./g, '$1<DOT>');
    const parts = protectedText.split(/(?<=[.!?])\s+(?=[A-Z0-9])/);
    return parts.map(s => s.replace(/<DOT>/g, '.').trim()).filter(s => s.length > 20);
  }

  function tokenize(text) {
    return text.toLowerCase().match(/[a-z][a-z\-]{1,}/g) || [];
  }

  function wordCount(text) {
    return (text.match(/\S+/g) || []).length;
  }

  // ---------- Chapter detection ----------
  function detectChapters(fullText) {
    const text = normalize(fullText);
    const lines = text.split('\n');

    // Patterns for chapter headings
    const patterns = [
      /^\s*chapter\s+(\d+|[ivxlcdm]+)\b[:\.\-\s]*(.*)$/i,
      /^\s*unit\s+(\d+|[ivxlcdm]+)\b[:\.\-\s]*(.*)$/i,
      /^\s*lesson\s+(\d+)\b[:\.\-\s]*(.*)$/i,
      /^\s*(\d+)\.\s+([A-Z][A-Za-z][^.!?]{4,80})$/,
    ];

    const markers = [];
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (trimmed.length < 3 || trimmed.length > 120) return;
      for (const p of patterns) {
        const m = trimmed.match(p);
        if (m) {
          let title = (m[2] || '').trim();
          if (!title || title.length < 3) {
            // Try using next non-empty line as title
            for (let j = idx + 1; j < Math.min(idx + 4, lines.length); j++) {
              const next = lines[j].trim();
              if (next.length > 3 && next.length < 100 && !next.match(/^\d+$/)) {
                title = next;
                break;
              }
            }
          }
          markers.push({ lineIdx: idx, title: title || `Chapter ${m[1]}`, marker: trimmed });
          break;
        }
      }
    });

    let chapters = [];
    if (markers.length >= 2) {
      // Use detected markers
      for (let i = 0; i < markers.length; i++) {
        const start = markers[i].lineIdx;
        const end = i + 1 < markers.length ? markers[i + 1].lineIdx : lines.length;
        const body = lines.slice(start + 1, end).join('\n').trim();
        if (wordCount(body) >= 80) {
          chapters.push({
            number: i + 1,
            title: cleanTitle(markers[i].title) || `Chapter ${i + 1}`,
            text: body
          });
        }
      }
    }

    if (chapters.length < 2) {
      // Fallback: split by length into ~equal chapters
      chapters = fallbackSplit(text);
    }

    // Cap to 20 chapters for performance
    if (chapters.length > 20) chapters = chapters.slice(0, 20);
    return chapters;
  }

  function cleanTitle(t) {
    return t.replace(/\s+/g, ' ').replace(/[:\-\.\s]+$/, '').trim().slice(0, 90);
  }

  function fallbackSplit(text) {
    const totalWords = wordCount(text);
    if (totalWords < 400) {
      return [{ number: 1, title: guessTitle(text) || 'Main Content', text }];
    }
    // Target ~500-800 words per chapter
    const target = Math.min(800, Math.max(400, Math.ceil(totalWords / 8)));
    const paragraphs = text.split(/\n{2,}/).filter(p => p.trim().length > 40);
    const chapters = [];
    let buf = [];
    let wc = 0;
    let idx = 1;
    for (const p of paragraphs) {
      buf.push(p);
      wc += wordCount(p);
      if (wc >= target) {
        const body = buf.join('\n\n');
        chapters.push({
          number: idx++,
          title: guessTitle(body) || `Section ${idx - 1}`,
          text: body
        });
        buf = [];
        wc = 0;
      }
    }
    if (buf.length) {
      const body = buf.join('\n\n');
      chapters.push({ number: idx, title: guessTitle(body) || `Section ${idx}`, text: body });
    }
    return chapters.length ? chapters : [{ number: 1, title: 'Main Content', text }];
  }

  function guessTitle(text) {
    // Find the most prominent biology term or first strong noun phrase
    const sentences = splitSentences(text).slice(0, 5);
    if (!sentences.length) return null;
    const first = sentences[0];
    // If it's short, use it
    if (first.length < 80) return cleanTitle(first.replace(/\.$/, ''));
    // Pick bio terms that appear
    const tokens = tokenize(first);
    const bio = tokens.find(t => BIO_TERMS.has(t));
    if (bio) return bio.charAt(0).toUpperCase() + bio.slice(1);
    return cleanTitle(first.slice(0, 60)) + '...';
  }

  // ---------- Keyword / concept extraction ----------
  function extractKeywords(text, n = 10) {
    const tokens = tokenize(text);
    const freq = {};
    tokens.forEach(t => {
      if (STOP.has(t) || t.length < 4) return;
      freq[t] = (freq[t] || 0) + 1 + (BIO_TERMS.has(t) ? 3 : 0);
    });
    // Also extract two-word phrases
    const bigrams = {};
    for (let i = 0; i < tokens.length - 1; i++) {
      const a = tokens[i], b = tokens[i + 1];
      if (STOP.has(a) || STOP.has(b) || a.length < 3 || b.length < 3) continue;
      const bi = a + ' ' + b;
      bigrams[bi] = (bigrams[bi] || 0) + 1;
    }
    const keywords = Object.entries(freq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, n * 2)
      .map(([w]) => w);
    const phrases = Object.entries(bigrams)
      .filter(([, c]) => c >= 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([w]) => w);
    // Merge, prefer phrases
    const seen = new Set();
    const result = [];
    [...phrases, ...keywords].forEach(k => {
      const key = k.toLowerCase();
      if (!seen.has(key) && !Array.from(seen).some(s => k.includes(s) || s.includes(k))) {
        seen.add(key);
        result.push(k);
      }
    });
    return result.slice(0, n).map(w => w.replace(/\b\w/g, c => c.toUpperCase()));
  }

  // ---------- Summarization (TextRank-lite) ----------
  function summarize(text, maxSentences = 5) {
    const sentences = splitSentences(text);
    if (sentences.length <= maxSentences) return sentences.join(' ');

    // Score each sentence by keyword overlap & position
    const tokens = tokenize(text);
    const freq = {};
    tokens.forEach(t => {
      if (STOP.has(t) || t.length < 4) return;
      freq[t] = (freq[t] || 0) + 1 + (BIO_TERMS.has(t) ? 2 : 0);
    });

    const scored = sentences.map((s, i) => {
      const stoks = tokenize(s).filter(t => !STOP.has(t));
      if (!stoks.length) return { s, score: 0, i };
      const sum = stoks.reduce((acc, t) => acc + (freq[t] || 0), 0);
      let score = sum / Math.sqrt(stoks.length);
      // Boost first few sentences (often introductory/important)
      if (i === 0) score *= 1.4;
      else if (i < 3) score *= 1.15;
      // Penalize very short sentences
      if (s.length < 50) score *= 0.7;
      if (s.length > 300) score *= 0.85;
      return { s, score, i };
    });

    const top = scored
      .sort((a, b) => b.score - a.score)
      .slice(0, maxSentences)
      .sort((a, b) => a.i - b.i)
      .map(x => x.s);

    return top.join(' ');
  }

  // ---------- Definitions extraction ----------
  function extractDefinitions(text) {
    const sentences = splitSentences(text);
    const defs = [];
    const seen = new Set();
    // Pattern: "X is a Y that ..." / "X is the ..." / "X refers to ..." / "X — ..."
    const patterns = [
      /^([A-Z][A-Za-z \-]{2,40})\s+(?:is|are)\s+(?:a|an|the)\s+(.{20,220})$/,
      /^([A-Z][A-Za-z \-]{2,40})\s+refers\s+to\s+(.{15,220})$/i,
      /^([A-Z][A-Za-z \-]{2,40})\s*[—\-–:]\s*(.{20,220})$/,
      /^([A-Z][A-Za-z \-]{2,40})\s+means\s+(.{15,220})$/i,
      /^([A-Z][A-Za-z \-]{2,40})\s+can\s+be\s+defined\s+as\s+(.{15,220})$/i,
    ];
    for (const sent of sentences) {
      for (const p of patterns) {
        const m = sent.match(p);
        if (m) {
          const term = m[1].trim();
          const def = m[2].trim().replace(/\.$/, '');
          const key = term.toLowerCase();
          if (!seen.has(key) && term.split(' ').length <= 5 && def.length > 15) {
            seen.add(key);
            defs.push({ term, definition: def + '.' });
            if (defs.length >= 10) return defs;
          }
          break;
        }
      }
    }
    // If few definitions found, extract terms with "called" pattern
    if (defs.length < 3) {
      for (const sent of sentences) {
        const m = sent.match(/\b(?:called|known\s+as|termed)\s+([a-z][a-z\- ]{2,30})\b/i);
        if (m) {
          const term = m[1].trim();
          const key = term.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            defs.push({ term: term.charAt(0).toUpperCase() + term.slice(1), definition: sent });
            if (defs.length >= 8) break;
          }
        }
      }
    }
    return defs;
  }

  // ---------- Important points ----------
  function extractImportantPoints(text, n = 6) {
    const sentences = splitSentences(text);
    const tokens = tokenize(text);
    const freq = {};
    tokens.forEach(t => {
      if (STOP.has(t) || t.length < 4) return;
      freq[t] = (freq[t] || 0) + 1 + (BIO_TERMS.has(t) ? 2 : 0);
    });

    // Prefer sentences with strong signal words
    const signals = /\b(important|key|main|primary|essential|crucial|note that|remember|process of|function of|role of|consists of|composed of|made up of|results in|caused by|helps|prevents|produces|converts|releases|contains)\b/i;

    const scored = sentences.map((s, i) => {
      const stoks = tokenize(s).filter(t => !STOP.has(t));
      if (stoks.length < 4) return { s, score: 0 };
      let score = stoks.reduce((a, t) => a + (freq[t] || 0), 0) / Math.sqrt(stoks.length);
      if (signals.test(s)) score *= 1.5;
      if (s.length < 40 || s.length > 250) score *= 0.7;
      return { s, score, i };
    });

    const top = scored
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, n)
      .sort((a, b) => a.i - b.i)
      .map(x => shortenPoint(x.s));

    return top;
  }

  function shortenPoint(s) {
    // Trim very long sentences
    if (s.length > 200) return s.slice(0, 197) + '...';
    return s;
  }

  // ---------- Chapter processing (all-in-one) ----------
  function processChapter(chapter) {
    const text = chapter.text;
    return {
      summary: summarize(text, 5),
      keyConcepts: extractKeywords(text, 8),
      definitions: extractDefinitions(text),
      importantPoints: extractImportantPoints(text, 6),
      wordCount: wordCount(text)
    };
  }

  // ---------- Question generation ----------

  function generateQuestionsForChapter(chapter, processed, countPerType = 3) {
    const questions = [];
    const text = chapter.text;
    const sentences = splitSentences(text);
    const defs = processed.definitions || [];
    const keywords = processed.keyConcepts || [];
    const points = processed.importantPoints || [];

    // 1. Multiple-choice questions from definitions
    defs.slice(0, countPerType).forEach(d => {
      const distractors = getDistractors(d.term, defs, keywords);
      const options = shuffle([d.definition, ...distractors.map(x => x.definition)]).slice(0, 4);
      // Ensure correct is present
      if (!options.includes(d.definition)) options[0] = d.definition;
      questions.push({
        question_type: 'mcq',
        difficulty: 'easy',
        question_text: `Which of the following best describes "${d.term}"?`,
        options,
        correct_answer: d.definition,
        explanation: `${d.term} is defined as: ${d.definition}`,
        marks: 1
      });
    });

    // MCQs from keywords (find sentence containing keyword → blank it)
    keywords.slice(0, countPerType).forEach(kw => {
      const kwLower = kw.toLowerCase();
      const src = sentences.find(s => s.toLowerCase().includes(kwLower) && s.length > 50 && s.length < 250);
      if (!src) return;
      const blanked = src.replace(new RegExp('\\b' + escapeRe(kw) + '\\b', 'i'), '_____');
      const distractors = pickDistractorWords(kw, keywords, 3);
      const options = shuffle([kw, ...distractors]);
      questions.push({
        question_type: 'mcq',
        difficulty: 'medium',
        question_text: `Fill in the blank:\n"${blanked}"`,
        options,
        correct_answer: kw,
        explanation: `The correct term is "${kw}". See: "${src}"`,
        marks: 1
      });
    });

    // 2. True / False
    points.slice(0, countPerType).forEach(p => {
      const isTrue = Math.random() > 0.4;
      let stmt = p;
      if (!isTrue) {
        stmt = invertStatement(p);
      }
      questions.push({
        question_type: 'true_false',
        difficulty: 'easy',
        question_text: stmt,
        options: ['True', 'False'],
        correct_answer: isTrue ? 'True' : 'False',
        explanation: isTrue ? `This statement is correct based on the chapter.` : `This statement has been modified; the correct statement is: "${p}"`,
        marks: 1
      });
    });

    // 3. Fill in the blank
    keywords.slice(0, countPerType).forEach(kw => {
      const kwLower = kw.toLowerCase();
      const src = sentences.find(s => s.toLowerCase().includes(kwLower) && s.length > 50);
      if (!src) return;
      const blanked = src.replace(new RegExp('\\b' + escapeRe(kw) + '\\b', 'i'), '__________');
      // Skip duplicates of MCQ fill-blanks
      if (questions.some(q => q.question_text.includes(blanked))) return;
      questions.push({
        question_type: 'fill_blank',
        difficulty: 'medium',
        question_text: blanked,
        options: [],
        correct_answer: kw,
        explanation: `The missing term is "${kw}".`,
        marks: 1
      });
    });

    // 4. Short-answer questions from definitions and key concepts
    defs.slice(0, countPerType).forEach(d => {
      questions.push({
        question_type: 'short_answer',
        difficulty: 'medium',
        question_text: `Define ${d.term}.`,
        options: [],
        correct_answer: d.definition,
        explanation: d.definition,
        marks: 2
      });
    });

    // Short-answer from key concepts
    keywords.slice(0, 2).forEach(kw => {
      const mention = sentences.find(s => s.toLowerCase().includes(kw.toLowerCase()) && s.length > 60);
      if (!mention) return;
      questions.push({
        question_type: 'short_answer',
        difficulty: 'medium',
        question_text: `Briefly explain what is meant by "${kw}" in the context of this chapter.`,
        options: [],
        correct_answer: mention,
        explanation: `Reference: ${mention}`,
        marks: 2
      });
    });

    // 5. Concept / long-answer questions
    const conceptStarters = [
      kw => `Describe the role of ${kw} in biology.`,
      kw => `Explain the importance of ${kw}.`,
      kw => `Discuss the structure and function of ${kw}.`,
      kw => `How does ${kw} contribute to the overall process described in this chapter?`,
    ];
    keywords.slice(0, countPerType).forEach((kw, i) => {
      const template = conceptStarters[i % conceptStarters.length];
      questions.push({
        question_type: 'concept',
        difficulty: 'hard',
        question_text: template(kw),
        options: [],
        correct_answer: `Refer to chapter content on ${kw}.`,
        explanation: `A complete answer should discuss ${kw} with reference to: ${(points[0] || '').slice(0, 120)}`,
        marks: 4
      });
    });

    return questions;
  }

  function getDistractors(term, defs, keywords) {
    const others = defs.filter(d => d.term.toLowerCase() !== term.toLowerCase());
    const picked = shuffle(others).slice(0, 3);
    while (picked.length < 3 && keywords.length) {
      const kw = keywords[Math.floor(Math.random() * keywords.length)];
      picked.push({ term: kw, definition: `A concept related to ${kw.toLowerCase()} in biology.` });
    }
    return picked.slice(0, 3);
  }

  function pickDistractorWords(correct, pool, n) {
    const others = pool.filter(k => k.toLowerCase() !== correct.toLowerCase());
    return shuffle(others).slice(0, n);
  }

  function invertStatement(s) {
    // Simple negation flipping for T/F
    const transforms = [
      [/\bis\b/, 'is not'], [/\bare\b/, 'are not'],
      [/\bdoes\b/, 'does not'], [/\bhas\b/, 'does not have'],
      [/\bcan\b/, 'cannot'], [/\bwill\b/, 'will not'],
      [/\balways\b/, 'never'], [/\bnever\b/, 'always'],
      [/\ball\b/i, 'no'], [/\bincreases\b/, 'decreases'],
      [/\bdecreases\b/, 'increases'], [/\bproduces\b/, 'does not produce'],
    ];
    for (const [re, rep] of transforms) {
      if (re.test(s)) return s.replace(re, rep);
    }
    // Fallback: prepend "It is false that"
    return 'It is false that ' + s.charAt(0).toLowerCase() + s.slice(1);
  }

  function escapeRe(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ---------- File extraction ----------

  async function extractFromPDF(file) {
    if (typeof pdfjsLib === 'undefined') {
      throw new Error('PDF library not loaded');
    }
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
    const buf = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
    let text = '';
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      // Reconstruct with line breaks
      let lastY = null;
      let line = '';
      const lines = [];
      for (const item of content.items) {
        if (lastY === null || Math.abs(item.transform[5] - lastY) < 2) {
          line += item.str + ' ';
        } else {
          lines.push(line.trim());
          line = item.str + ' ';
        }
        lastY = item.transform[5];
      }
      if (line.trim()) lines.push(line.trim());
      text += lines.join('\n') + '\n\n';
    }
    return normalize(text);
  }

  async function extractFromDOCX(file) {
    if (typeof mammoth === 'undefined') {
      throw new Error('DOCX library not loaded');
    }
    const buf = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer: buf });
    return normalize(result.value);
  }

  async function extractFromTXT(file) {
    return normalize(await file.text());
  }

  async function extractText(file) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.pdf')) return extractFromPDF(file);
    if (name.endsWith('.docx')) return extractFromDOCX(file);
    if (name.endsWith('.txt')) return extractFromTXT(file);
    throw new Error('Unsupported file type. Please upload PDF, DOCX, or TXT.');
  }

  return {
    normalize,
    splitSentences,
    wordCount,
    detectChapters,
    extractKeywords,
    summarize,
    extractDefinitions,
    extractImportantPoints,
    processChapter,
    generateQuestionsForChapter,
    extractText,
    BIO_TERMS,
  };

})();

window.BioAI = BioAI;
