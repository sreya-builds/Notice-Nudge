import type { NoticeAnalysis } from "./notice-analysis";

interface SpeakActionPlanOptions {
  analysis: NoticeAnalysis;
  onEnd: () => void;
  onError: () => void;
}

function joinItems(items: string[]): string {
  if (items.length === 0) {
    return "";
  }

  if (items.length === 1) {
    return items[0];
  }

  return `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

export function isSpeechSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    "SpeechSynthesisUtterance" in window
  );
}

export function createActionPlanSpeech(
  analysis: NoticeAnalysis,
): string {
  const parts = [
    `NoticeNudge action plan for ${analysis.title}.`,
    analysis.summary,
  ];

  if (analysis.deadline) {
    parts.push(`Important deadline. ${analysis.deadline.text}`);
  } else {
    parts.push(
      "No clear deadline was found. Please verify the original notice.",
    );
  }

  if (analysis.eligibility.length > 0) {
    parts.push(
      `Potential eligibility. ${joinItems(
        analysis.eligibility.map((item) => item.text),
      )}`,
    );
  }

  if (analysis.documents.length > 0) {
    parts.push(
      `Documents mentioned. ${joinItems(
        analysis.documents.map((item) => item.text),
      )}`,
    );
  }

  if (analysis.contact) {
    parts.push(`Help or contact. ${analysis.contact.text}`);
  }

  if (analysis.tasks.length > 0) {
    parts.push(
      `Your next steps. ${analysis.tasks
        .map((task, index) => `${index + 1}. ${task.text}`)
        .join(" ")}`,
    );
  }

  parts.push(
    "Please verify important details with the original notice and your college office.",
  );

  return parts.join(" ");
}

export function speakActionPlan({
  analysis,
  onEnd,
  onError,
}: SpeakActionPlanOptions): void {
  if (!isSpeechSupported()) {
    throw new Error("Browser speech is not supported.");
  }

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(
    createActionPlanSpeech(analysis),
  );

  utterance.lang = "en-IN";
  utterance.rate = 0.95;
  utterance.pitch = 1;

  utterance.onend = onEnd;
  utterance.onerror = onError;

  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking(): void {
  if (isSpeechSupported()) {
    window.speechSynthesis.cancel();
  }
}