/**
 * questionEngine.js — BANAFSHA v2
 * Modul validasi & generator soal untuk Kelas 2 SD.
 *
 * Catatan integrasi:
 *  - Versi index.html memuat fungsi validator yang MIRIP di global scope
 *    (window.isAmbiguousQuestion) agar bisa dipakai onclick HTML.
 *  - Modul ini menyediakan logika yang sama dalam bentuk ESM untuk dipakai
 *    di build modern / test unit.
 */

const NON_LEARNING_PATTERNS = [
  /^hak cipta\b/i, /^copyright\b/i, /^isbn\b/i,
  /^penulis\s*[:：]/i, /^pengarang\s*[:：]/i,
  /^penerbit\s*[:：]/i, /^editor\s*[:：]/i,
  /^desain sampul\s*[:：]/i, /^ukuran buku\s*[:：]/i,
  /^cetakan ke-/i, /^diterbitkan oleh\b/i,
  /^undang[- ]undang hak cipta\b/i,
  /^©/, /^katalog dalam terbitan\b/i,
  /^perpustakaan nasional\b/i
];

const PLACEHOLDER_OPTION_REGEX = /^(pilihan lain [a-c]|arti [a-c]|jawaban alternatif [1-9]|lorem ipsum)$/i;

/**
 * Normalisasi teks untuk perbandingan (case-insensitive, tanpa tanda baca).
 */
export function normalizeText(value) {
  return String(value || '')
    .toLocaleLowerCase('id-ID')
    .normalize('NFKC')
    .replace(/[“”"'`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Cek apakah soal ambigu / placeholder / tidak layak.
 */
export function isPlaceholderOrAmbiguous(question) {
  if (!question || typeof question !== 'object') return true;
  const prompt = String(question.prompt || '').trim();
  const options = Array.isArray(question.options)
    ? question.options.map((o) => String(o || '').trim())
    : [];
  const answer = String(question.answer || question.answer_key || '').trim();

  if (!prompt || prompt.length < 8) return true;
  if (prompt.toUpperCase().includes('[DIAGRAM]')) return true;
  if (/\b(?:pilihan lain [a-c]|arti [a-c]|jawaban alternatif [1-9])\b/i.test(prompt)) return true;
  if (/kosakata\s+.+?\s+bagian\s+\d+/i.test(prompt)) return true;
  if (/kosakata\s+.+?\s+bagian\s+\d+/i.test(answer)) return true;

  const blankCount = (prompt.match(/_{2,}/g) || []).length;
  if (blankCount > 1) return true;

  if (options.some((opt) => PLACEHOLDER_OPTION_REGEX.test(opt))) return true;

  // Validasi MCQ: harus ada opsi yang cocok dengan jawaban
  if (question.q_type === 'MCQ' || question.question_type === 'multiple_choice') {
    if (options.length < 2) return true;
    if (!options.some((o) => normalizeText(o) === normalizeText(answer))) return true;
  }

  // Validasi TF: jawaban harus Benar/Salah
  if (question.q_type === 'TF' || question.question_type === 'true_false') {
    if (!['benar', 'salah'].includes(String(answer).toLowerCase())) return true;
  }

  return false;
}

/**
 * Cek apakah soal adalah soal audio (tidak bisa diprint).
 */
export function isAudioQuestion(question) {
  if (!question || typeof question !== 'object') return false;
  const prompt = String(question.prompt || '').trim();
  return (
    Boolean(question.audio) ||
    question.modality === 'audio_interactive' ||
    /dengarkan pelafalan suara|dengarkan pengucapan|putar suara|audio/i.test(prompt)
  );
}

/**
 * Filter soal yang layak dicetak.
 */
export function getPrintableQuestions(questions) {
  return (Array.isArray(questions) ? questions : []).filter((q) => {
    if (!q || typeof q !== 'object') return false;
    if (isPlaceholderOrAmbiguous(q)) return false;
    if (isAudioQuestion(q)) return false;
    if (q.is_print_ready === false) return false;
    if (['Gemini AI', 'Lokal Cerdas'].includes(q.source)) {
      if (q.quality_status !== 'passed') return false;
      if (!String(q.source_evidence || '').trim()) return false;
      if (!String(q.blueprint_indicator || '').trim()) return false;
    }
    return true;
  });
}

/**
 * Bersihkan baris materi dari metadata buku.
 */
export function cleanSourceLines(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s•\-*]+/, '').replace(/^\d+[\s.)]+/, '').trim())
    .filter((l) => l.length >= 5)
    .filter((l) => !NON_LEARNING_PATTERNS.some((p) => p.test(l)))
    .filter((l) => !/^(daftar isi|kata pengantar|glosarium|indeks|rangkuman|latihan soal)$/i.test(l));
}

/**
 * Bangun soal lokal dari pasangan istilah-definisi, dengan fallback TF.
 * Ini adalah versi "murni" yang tidak menyentuh DOM, cocok untuk unit test.
 */
export function buildLocalQuestions({
  subject,
  chapter,
  materialLines,
  blueprintLines,
  targetCount = 12,
  skillId = 'IND-01'
}) {
  const material = Array.isArray(materialLines) ? materialLines : cleanSourceLines(materialLines);
  const blueprint = Array.isArray(blueprintLines) ? blueprintLines : cleanSourceLines(blueprintLines);

  const uniqueLines = [...new Map(material.map((line) => [normalizeText(line), line])).values()];
  const output = [];
  const now = Date.now();

  const pairs = uniqueLines
    .map((line) => {
      const m = line.match(/^(.{2,80}?)\s*(?:artinya|berarti|adalah|=|:)\s*(.{3,180})$/i);
      return m ? { line, term: m[1].trim(), definition: m[2].trim() } : null;
    })
    .filter(Boolean);

  // Fallback TF jika tidak cukup pasangan
  if (pairs.length < 3) {
    for (const line of uniqueLines) {
      if (output.length >= targetCount) break;
      if (line.length < 25) continue;
      const keywords = normalizeText(line).split(' ').filter((w) => w.length > 4).slice(0, 3);
      const indicator = blueprint.find((bp) => keywords.some((k) => normalizeText(bp).includes(k)));
      if (!indicator) continue;
      output.push({
        id: `LOC-TF-${now}-${output.length}`,
        skill_id: skillId,
        subject,
        chapter_label: chapter,
        q_type: 'TF',
        question_type: 'true_false',
        difficulty: 'Mudah',
        prompt: `Benar atau Salah pernyataan berikut berdasarkan materi "${chapter}": "${line}"`,
        options: ['Benar', 'Salah'],
        answer: 'Benar',
        explain: `Pernyataan bersumber langsung dari materi: "${line}".`,
        source: 'Lokal Cerdas',
        source_evidence: line,
        blueprint_indicator: indicator,
        quality_status: 'passed',
        is_print_ready: true
      });
    }
    return output;
  }

  for (const pair of pairs) {
    if (output.length >= targetCount) break;
    const matchedIndicator = blueprint.find((ind) => normalizeText(ind).includes(normalizeText(pair.term)));
    if (!matchedIndicator) continue;

    const distractors = pairs
      .filter((o) => normalizeText(o.definition) !== normalizeText(pair.definition))
      .map((o) => o.definition);
    const options = [...new Set([pair.definition, ...distractors])].slice(0, 4);
    if (options.length < 3) continue;

    for (let i = options.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }

    output.push({
      id: `LOC-${now}-${output.length}`,
      skill_id: skillId,
      subject,
      chapter_label: chapter,
      q_type: 'MCQ',
      question_type: 'multiple_choice',
      difficulty: 'Mudah',
      prompt: `Menurut materi, apa arti atau pengertian dari "${pair.term}"?`,
      options,
      answer: pair.definition,
      explain: `Jawaban diambil dari materi: "${pair.line}".`,
      source: 'Lokal Cerdas',
      source_evidence: pair.line,
      blueprint_indicator: matchedIndicator,
      quality_status: 'passed',
      is_print_ready: true
    });
  }

  return output;
}
