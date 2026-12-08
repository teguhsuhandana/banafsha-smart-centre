export function getPrintableQuestions(questions) {
  return (questions || []).filter((q) => {
    const isAudioPrompt = /dengarkan pelafalan suara|putar suara|audio/i.test(q.prompt || "");
    const hasPlaceholderOption = (q.options || []).some((opt) =>
      /pilihan lain [a-c]|arti [a-c]/i.test(opt)
    );
    return (
      q.modality !== "audio_interactive" &&
      q.is_print_ready !== false &&
      !isAudioPrompt &&
      !hasPlaceholderOption
    );
  });
}

export function buildQuestionsFromMaterial({ subject, chapter, summaryText, analyzedImages }) {
  const cleanLines = (summaryText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 4);

  const verifiedImages = (analyzedImages || []).filter(
    (img) => img.caption && img.caption.trim().length >= 8
  );

  if (cleanLines.length === 0 && verifiedImages.length === 0) {
    throw new Error(
      "Ringkasan materi dan analisis gambar masih kosong. Isi ringkasan atau proses analisis isi gambar terlebih dahulu."
    );
  }

  const generated = [];

  cleanLines.forEach((line, idx) => {
    generated.push({
      id: `q-txt-${Date.now()}-${idx}`,
      subject,
      chapter_label: chapter,
      modality: "text_only",
      question_type: "short_answer",
      prompt: `[${chapter}] Jelaskan atau lengkapi pernyataan berikut berdasarkan materi: "${line}"`,
      options: [],
      answer_key: line,
      is_print_ready: true,
    });
  });

  verifiedImages.forEach((img, idx) => {
    generated.push({
      id: `q-img-${Date.now()}-${idx}`,
      subject,
      chapter_label: chapter,
      modality: "image_assisted",
      question_type: "short_answer",
      prompt: `[${chapter}] Berdasarkan gambar (${img.caption}), informasi penting apa yang ditunjukkan?`,
      image_url: img.dataUrl,
      image_caption: img.caption,
      options: [],
      answer_key: img.caption,
      is_print_ready: true,
    });
  });

  return generated;
}
