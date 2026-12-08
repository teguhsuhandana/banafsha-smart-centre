export function isPlaceholderOrAmbiguous(question) {
  if (!question || typeof question !== "object") return true;
  const prompt = String(question.prompt || "").trim();
  const options = Array.isArray(question.options)
    ? question.options.map((o) => String(o || "").trim())
    : [];
  const answer = String(question.answer || question.answer_key || "").trim();

  if (!prompt || prompt.length < 8) return true;
  if (prompt.toUpperCase().includes("[DIAGRAM]")) return true;
  if (/\b(?:pilihan lain [a-c]|arti [a-c]|jawaban alternatif [1-9])\b/i.test(prompt)) return true;
  if (/kosakata\s+.+?\s+bagian\s+\d+/i.test(prompt)) return true;
  if (/kosakata\s+.+?\s+bagian\s+\d+/i.test(answer)) return true;

  const blankCount = (prompt.match(/_{2,}/g) || []).length;
  if (blankCount > 1) return true;

  const hasPlaceholderOption = options.some((opt) =>
    /^(pilihan lain [a-c]|arti [a-c]|jawaban alternatif [1-9])$/i.test(opt)
  );
  if (hasPlaceholderOption) return true;

  return false;
}

export function isAudioQuestion(question) {
  if (!question || typeof question !== "object") return false;
  const prompt = String(question.prompt || "").trim();
  return (
    Boolean(question.audio) ||
    question.modality === "audio_interactive" ||
    /dengarkan pelafalan suara|dengarkan pengucapan|putar suara|audio/i.test(prompt)
  );
}

export function getPrintableQuestions(questions) {
  return (questions || []).filter((q) => {
    if (!q || typeof q !== "object") return false;
    if (isPlaceholderOrAmbiguous(q)) return false;
    if (isAudioQuestion(q)) return false;
    if (q.is_print_ready === false) return false;
    return true;
  });
}

export function buildQuestionsFromMaterial({
  subject,
  chapter,
  summaryText,
  analyzedImages,
  targetCount = 12,
  skillId = "IND-01",
}) {
  const cleanLines = String(summaryText || "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s•\-*\d.)]+/, "").trim())
    .filter((l) => l.length >= 4 && !/^kosakata\s+.+?\s+bagian\s+\d+$/i.test(l));

  const verifiedImages = (analyzedImages || []).filter(
    (img) => img && (img.dataUrl || img.visualImg) && (!img.caption || img.caption.trim().length >= 3)
  );

  if (cleanLines.length === 0 && verifiedImages.length === 0) {
    throw new Error(
      "Ringkasan materi dan analisis gambar masih kosong. Isi ringkasan teks atau proses OCR/analisis foto terlebih dahulu."
    );
  }

  const generated = [];
  const maxItems = Math.max(1, parseInt(targetCount, 10) || cleanLines.length + verifiedImages.length);

  if (cleanLines.length > 0) {
    for (let i = 0; i < maxItems; i++) {
      const line = cleanLines[i % cleanLines.length];
      const pairMatch = line.match(/^(.+?)\s*(?:artinya|=|:|-)\s*(.+)$/i);
      const imgItem =
        verifiedImages.length > 0 && i % 3 === 1
          ? verifiedImages[i % verifiedImages.length]
          : null;
      const visualImg = imgItem ? imgItem.dataUrl || imgItem.visualImg : null;

      if (pairMatch) {
        const leftTerm = pairMatch[1].trim();
        const rightTerm = pairMatch[2].trim();
        const distractorsPool = cleanLines
          .map((x) => {
            const m = x.match(/^(.+?)\s*(?:artinya|=|:|-)\s*(.+)$/i);
            return m ? m[2].trim() : null;
          })
          .filter((val) => val && val.toLowerCase() !== rightTerm.toLowerCase());

        const distractors = Array.from(new Set(distractorsPool)).slice(0, 3);
        const options =
          distractors.length >= 1 ? Array.from(new Set([rightTerm, ...distractors])) : [];

        generated.push({
          id: `MAT-${Date.now()}-${i}`,
          skill_id: skillId,
          subject,
          chapter_label: chapter,
          modality: visualImg ? "image_assisted" : "text_only",
          q_type: options.length >= 2 ? "MCQ" : "SA",
          question_type: options.length >= 2 ? "multiple_choice" : "short_answer",
          difficulty: i % 3 === 0 ? "Mudah" : "Sedang",
          prompt: visualImg
            ? `[${chapter}] Perhatikan gambar terkait "${leftTerm}" dan tentukan pasangan/arti yang tepat:`
            : `[${chapter}] Apa arti atau pasangan yang tepat untuk "${leftTerm}"?`,
          visualImg,
          image_url: visualImg,
          image_caption: (imgItem && imgItem.caption) || line,
          options,
          answer: rightTerm,
          answer_key: rightTerm,
          explain: `Berdasarkan materi "${chapter}" (${line}), jawaban yang tepat adalah "${rightTerm}".`,
          is_print_ready: true,
        });
      } else {
        const isTrueStatement = !/\b(bukan|salah|tidak pernah|keliru)\b/i.test(line);
        generated.push({
          id: `MAT-${Date.now()}-${i}`,
          skill_id: skillId,
          subject,
          chapter_label: chapter,
          modality: visualImg ? "image_assisted" : "text_only",
          q_type: "TF",
          question_type: "true_false",
          difficulty: "Mudah",
          prompt: visualImg
            ? `[${chapter}] Perhatikan gambar dan periksa pernyataan berikut: "${line}"`
            : `[${chapter}] Benar atau Salah pernyataan berikut berdasarkan materi: "${line}"?`,
          visualImg,
          image_url: visualImg,
          image_caption: (imgItem && imgItem.caption) || line,
          options: ["Benar", "Salah"],
          answer: isTrueStatement ? "Benar" : "Salah",
          answer_key: isTrueStatement ? "Benar" : "Salah",
          explain: `Pernyataan bersumber langsung dari ringkasan materi "${chapter}".`,
          is_print_ready: true,
        });
      }
    }
  } else {
    verifiedImages.forEach((img, idx) => {
      const captionText =
        (img.caption && img.caption.trim()) ||
        (img.name && img.name.trim()) ||
        `Foto Materi ${idx + 1}`;
      const visualImg = img.dataUrl || img.visualImg;
      generated.push({
        id: `IMG-${Date.now()}-${idx}`,
        skill_id: skillId,
        subject,
        chapter_label: chapter,
        modality: "image_assisted",
        q_type: "SA",
        question_type: "short_answer",
        difficulty: "Sedang",
        prompt: `[${chapter}] Jelaskan isi atau informasi penting yang tampak pada gambar (${captionText}):`,
        visualImg,
        image_url: visualImg,
        image_caption: captionText,
        options: [],
        answer: captionText,
        answer_key: captionText,
        explain: `Soal disusun dari gambar terverifikasi "${captionText}" pada bab "${chapter}".`,
        is_print_ready: true,
      });
    });
  }

  return generated;
}
