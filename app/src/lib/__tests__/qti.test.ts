import { describe, expect, it } from "vitest";
import { parseQtiImport, parseQtiXmlToQuestions } from "../qti";

const SAMPLE_QTI_21_XML = `<?xml version="1.0" encoding="UTF-8"?>
<assessmentTest identifier="test-1">
  <assessmentItem identifier="Q-QTI-1" title="Algoritma Graf">
    <responseDeclaration identifier="RESPONSE" cardinality="single" baseType="identifier">
      <correctResponse>
        <value>B</value>
      </correctResponse>
    </responseDeclaration>
    <itemBody>
      <choiceInteraction responseIdentifier="RESPONSE" maxChoices="1">
        <prompt>Berapakah kompleksitas Binary Search?</prompt>
        <simpleChoice identifier="A">O(N)</simpleChoice>
        <simpleChoice identifier="B">O(log N)</simpleChoice>
        <simpleChoice identifier="C">O(N^2)</simpleChoice>
      </choiceInteraction>
    </itemBody>
  </assessmentItem>
  <assessmentItem identifier="Q-QTI-2" title="Esai Refleksi">
    <itemBody>
      <extendedTextInteraction responseIdentifier="RESPONSE">
        <prompt>Jelaskan prinsip kerja Dijkstra.</prompt>
      </extendedTextInteraction>
    </itemBody>
  </assessmentItem>
</assessmentTest>`;

describe("QTI 2.1 XML & JSON parser", () => {
  it("parses standard QTI 2.1 XML choice and essay items", () => {
    const questions = parseQtiXmlToQuestions(SAMPLE_QTI_21_XML);
    expect(questions).toHaveLength(2);
    expect(questions[0].id).toBe("Q-QTI-1");
    expect(questions[0].type).toBe("pilihan-ganda");
    expect(questions[0].correctOption).toBe("B");
    expect(questions[0].options).toHaveLength(3);
    expect(questions[0].options[1].title).toBe("O(log N)");
    expect(questions[1].type).toBe("esai");
  });

  it("auto-detects QTI XML vs JSON in parseQtiImport", () => {
    expect(parseQtiImport(SAMPLE_QTI_21_XML)).toHaveLength(2);
    const jsonResult = parseQtiImport(
      JSON.stringify({
        questions: [
          {
            id: "Q-J1",
            section: "JSON",
            prompt: "Test?",
            points: 10,
            correctOption: "A",
            options: [{ id: "A", title: "Ya", desc: "" }],
          },
        ],
      })
    );
    expect(jsonResult).toHaveLength(1);
    expect(jsonResult[0].id).toBe("Q-J1");
  });
});
