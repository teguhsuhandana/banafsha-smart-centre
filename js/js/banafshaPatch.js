import { buildQuestionsFromMaterial, getPrintableQuestions } from "./questionEngine.js";

window.BanafshaEngine = {
  buildQuestionsFromMaterial,
  getPrintableQuestions,
  safeGenerateFromMaterial(params) {
    try {
      return {
        ok: true,
        questions: buildQuestionsFromMaterial(params),
      };
    } catch (error) {
      return {
        ok: false,
        error: error.message || "Gagal membuat soal dari materi.",
        questions: [],
      };
    }
  },
};
