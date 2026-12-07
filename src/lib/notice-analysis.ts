import type { NoticeCategory, SourceBlock } from "./notice";

export interface SourceEvidence {
  sourceId: string;
  sourceLabel: string;
  quote: string;
}

export interface ExtractedFact {
  text: string;
  evidence: SourceEvidence;
  needsVerification?: boolean;
}

export interface ActionTask {
  id: string;
  text: string;
  evidence?: SourceEvidence;
}

export interface NoticeAnalysis {
  title: string;
  category: NoticeCategory;
  summary: string;
  deadline?: ExtractedFact;
  eligibility: ExtractedFact[];
  documents: ExtractedFact[];
  contact?: ExtractedFact;
  tasks: ActionTask[];
  warnings: string[];
}

const DATE_PATTERN =
  /\b(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{4}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/i;

const DEADLINE_PATTERN =
  /\b(?:deadline|last date|final date|closing date|submit by|submission date|apply by|last day)\b/i;

const ELIGIBILITY_PATTERN =
  /\b(?:eligible|eligibility|must have|must be|students who|applicants? must|minimum|at least|scored|marks)\b/i;

const DOCUMENT_PATTERN =
  /\b(?:documents?|submit|attach|upload|enclose|following)\b/i;

const CONTACT_PATTERN =
  /\b(?:contact|room|office|email|phone|help desk|cell)\b/i;

const KNOWN_DOCUMENTS = [
  "income certificate",
  "previous-semester marksheet",
  "previous semester marksheet",
  "marksheet",
  "college id card",
  "college identity card",
  "identity card",
  "aadhaar card",
  "aadhaar",
  "bank passbook",
  "bonafide certificate",
  "caste certificate",
  "domicile certificate",
  "passport size photograph",
  "photograph",
  "resume",
  "curriculum vitae",
  "cv",
  "cover letter",
];

function getSentences(block: SourceBlock): string[] {
  const sentences =
    block.text.match(/[^.!?]+(?:[.!?]+|$)/g)?.map((item: string) => item.trim()) ?? [];

  return sentences.length > 0 ? sentences : [block.text];
}

function createEvidence(
  block: SourceBlock,
  quote: string,
): SourceEvidence {
  return {
    sourceId: block.id,
    sourceLabel: block.label,
    quote,
  };
}

function findFacts(
  sourceBlocks: SourceBlock[],
  pattern: RegExp,
): ExtractedFact[] {
  const facts: ExtractedFact[] = [];

  for (const block of sourceBlocks) {
    for (const sentence of getSentences(block)) {
      if (pattern.test(sentence)) {
        facts.push({
          text: sentence,
          evidence: createEvidence(block, sentence),
        });
      }
    }
  }

  return facts;
}

function removeDuplicateFacts(facts: ExtractedFact[]): ExtractedFact[] {
  const seen = new Set<string>();

  return facts.filter((fact) => {
    const key = fact.text.toLowerCase();

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

function formatDocumentName(name: string): string {
  return name.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function findDocumentFacts(sourceBlocks: SourceBlock[]): ExtractedFact[] {
  const facts: ExtractedFact[] = [];

  for (const block of sourceBlocks) {
    for (const sentence of getSentences(block)) {
      if (!DOCUMENT_PATTERN.test(sentence)) {
        continue;
      }

      const lowerSentence = sentence.toLowerCase();
      const foundDocuments = KNOWN_DOCUMENTS.filter((documentName) =>
        lowerSentence.includes(documentName),
      );

      if (foundDocuments.length === 0) {
        facts.push({
          text: sentence,
          evidence: createEvidence(block, sentence),
          needsVerification: true,
        });
        continue;
      }

      for (const documentName of foundDocuments) {
        facts.push({
          text: formatDocumentName(documentName),
          evidence: createEvidence(block, sentence),
        });
      }
    }
  }

  return removeDuplicateFacts(facts);
}

function findDeadline(sourceBlocks: SourceBlock[]): ExtractedFact | undefined {
  const deadlineFacts = findFacts(sourceBlocks, DEADLINE_PATTERN);

  if (deadlineFacts.length === 0) {
    return undefined;
  }

  const factWithDate = deadlineFacts.find((fact) =>
    DATE_PATTERN.test(fact.text),
  );

  if (factWithDate) {
    return factWithDate;
  }

  return {
    ...deadlineFacts[0],
    needsVerification: true,
  };
}

function findContact(sourceBlocks: SourceBlock[]): ExtractedFact | undefined {
  return findFacts(sourceBlocks, CONTACT_PATTERN)[0];
}

function buildTasks(analysis: {
  deadline?: ExtractedFact;
  eligibility: ExtractedFact[];
  documents: ExtractedFact[];
  contact?: ExtractedFact;
}): ActionTask[] {
  const tasks: ActionTask[] = [];

  if (analysis.eligibility.length > 0) {
    tasks.push({
      id: "check-eligibility",
      text: "Check whether you meet the stated eligibility requirement.",
      evidence: analysis.eligibility[0].evidence,
    });
  }

  if (analysis.documents.length > 0) {
    tasks.push({
      id: "collect-documents",
      text: "Collect the documents mentioned in the notice.",
      evidence: analysis.documents[0].evidence,
    });
  }

  if (analysis.deadline) {
    tasks.push({
      id: "submit-before-deadline",
      text: "Complete and submit the required form before the stated deadline.",
      evidence: analysis.deadline.evidence,
    });
  } else {
    tasks.push({
      id: "confirm-deadline",
      text: "Confirm the application deadline with the official notice or college office.",
    });
  }

  if (analysis.contact) {
    tasks.push({
      id: "contact-helpdesk",
      text: "Contact the listed office or help desk if you need clarification.",
      evidence: analysis.contact.evidence,
    });
  }

  return tasks;
}

export function analyzeNoticeLocally(input: {
  title: string;
  category: NoticeCategory;
  sourceBlocks: SourceBlock[];
}): NoticeAnalysis {
  const deadline = findDeadline(input.sourceBlocks);
  const eligibility = removeDuplicateFacts(
    findFacts(input.sourceBlocks, ELIGIBILITY_PATTERN),
  );
  const documents = findDocumentFacts(input.sourceBlocks);
  const contact = findContact(input.sourceBlocks);

  const categoryLabel =
    input.category === "scholarship"
      ? "scholarship"
      : "placement or internship";

  const summaryParts = [
    `This ${categoryLabel} notice was prepared from ${input.sourceBlocks.length} source section${input.sourceBlocks.length === 1 ? "" : "s"}.`,
  ];

  if (deadline) {
    summaryParts.push("A possible deadline was found.");
  }

  if (documents.length > 0) {
    summaryParts.push(
      `${documents.length} document-related item${documents.length === 1 ? "" : "s"} were found.`,
    );
  }

  const warnings = [
    "This is a local rule-based preview. Always verify important details with the original notice or college office.",
  ];

  if (!deadline) {
    warnings.push(
      "No clear deadline was found. Please check the original notice carefully.",
    );
  }

  return {
    title: input.title.trim() || "Untitled college notice",
    category: input.category,
    summary: summaryParts.join(" "),
    deadline,
    eligibility,
    documents,
    contact,
    tasks: buildTasks({
      deadline,
      eligibility,
      documents,
      contact,
    }),
    warnings,
  };
}