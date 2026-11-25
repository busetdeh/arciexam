import type { ExamQuestion, QuestionOption } from "@/store/examStore";

function stripXmlTags(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

export function parseQtiXmlToQuestions(xml: string): ExamQuestion[] {
  const items: ExamQuestion[] = [];
  const itemMatches = xml.match(/<assessmentItem\b[\s\S]*?<\/assessmentItem>/gi);
  const blocks = itemMatches && itemMatches.length > 0 ? itemMatches : [xml];

  blocks.forEach((block, idx) => {
    const idAttr = block.match(/<assessmentItem[^>]*\bidentifier=["']([^"']+)["']/i)?.[1];
    const titleAttr = block.match(/<assessmentItem[^>]*\btitle=["']([^"']+)["']/i)?.[1];

    const correctVal =
      block.match(/<correctResponse[\s\S]*?<value[^>]*>([\s\S]*?)<\/value>/i)?.[1] ??
      "";
    const correctOption = stripXmlTags(correctVal) || "A";

    const promptMatch =
      block.match(/<prompt[^>]*>([\s\S]*?)<\/prompt>/i)?.[1] ??
      block.match(/<itemBody[^>]*>([\s\S]*?)<(?:choiceInteraction|extendedTextInteraction|textEntryInteraction)/i)?.[1] ??
      "";
    const prompt = stripXmlTags(promptMatch);

    const choices: QuestionOption[] = [];
    const choiceRegex =
      /<simpleChoice[^>]*\bidentifier=["']([^"']+)["'][^>]*>([\s\S]*?)<\/simpleChoice>/gi;
    let cMatch: RegExpExecArray | null;
    while ((cMatch = choiceRegex.exec(block)) !== null) {
      const choiceId = cMatch[1].trim();
      const choiceText = stripXmlTags(cMatch[2]);
      choices.push({
        id: choiceId,
        title: choiceText || `Opsi ${choiceId}`,
        desc: "",
      });
    }

    const isEssay = /<extendedTextInteraction/i.test(block);
    const isNumeric = /<textEntryInteraction/i.test(block);

    if (!prompt && choices.length === 0) return;

    items.push({
      id: idAttr || `QTI-${Date.now().toString(36)}-${idx + 1}`,
      type: choices.length > 0 ? "pilihan-ganda" : isEssay ? "esai" : isNumeric ? "numerik" : "pilihan-ganda",
      section: titleAttr || "QTI 2.1 IMPORT",
      prompt: prompt || titleAttr || `Soal QTI #${idx + 1}`,
      points: 20,
      correctOption: isEssay ? "" : correctOption,
      options: choices,
    });
  });

  return items;
}

export function parseQtiImport(rawText: string): ExamQuestion[] {
  const trimmed = rawText.trim();
  if (trimmed.startsWith("<")) {
    return parseQtiXmlToQuestions(trimmed);
  }
  const parsed = JSON.parse(trimmed) as
    | { questions?: ExamQuestion[] }
    | Array<{ questions?: ExamQuestion[] }>;
  if (Array.isArray(parsed)) {
    return parsed.flatMap((item) =>
      Array.isArray(item.questions) ? item.questions : []
    );
  }
  return Array.isArray(parsed.questions) ? parsed.questions : [];
}
