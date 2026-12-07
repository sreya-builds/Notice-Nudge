export const NOTICE_CATEGORIES = [
  {
    value: "scholarship",
    label: "Scholarship",
    description: "Scholarship, fee support, grant, or financial-aid notice",
  },
  {
    value: "placement",
    label: "Placement / Internship",
    description: "Placement drive, internship, hiring, or career notice",
  },
] as const;

export type NoticeCategory = (typeof NOTICE_CATEGORIES)[number]["value"];

export interface SourceBlock {
  id: string;
  label: string;
  text: string;
}

export function createSourceBlocks(noticeText: string): SourceBlock[] {
  const normalizedText = noticeText.replace(/\r\n/g, "\n").trim();

  if (!normalizedText) {
    return [];
  }

  const separator = normalizedText.includes("\n\n") ? /\n\s*\n/ : /\n+/;

  return normalizedText
    .split(separator)
    .map((block) => block.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((text, index) => ({
      id: `source-${index + 1}`,
      label: `Source section ${index + 1}`,
      text,
    }));
}