// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { exampleFor } from "./example-text";

/** Boxes that ask for a reason or note must say what to write: a shared example cannot know the action. */
const NEEDS_OWN_TEXT = /^(ReasonDialog|TextAreaField|Textarea)$/;

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? files(join(dir, entry.name)) : entry.name.endsWith(".tsx") && !entry.name.includes(".test.") ? [join(dir, entry.name)] : []);

function missing(path: string): string[] {
  const source = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && NEEDS_OWN_TEXT.test(node.tagName.getText())) {
      const names = node.attributes.properties.map((property) => (ts.isJsxAttribute(property) ? property.name.getText() : "..."));
      const label = node.attributes.properties.find((property) => ts.isJsxAttribute(property) && property.name.getText() === "label");
      const literal = label && ts.isJsxAttribute(label) && label.initializer && ts.isStringLiteral(label.initializer) ? label.initializer.text : undefined;
      // A spread may carry it; a label with its own example rule (for example "Description") is covered.
      if (!names.includes("placeholder") && !names.includes("...") && !exampleFor(literal)) found.push(`${path}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("placeholder guard", () => {
  it("gives every reason and note box its own guide text", () => {
    expect(files("src").filter((path) => !path.includes(join("shared", "ui"))).flatMap(missing)).toEqual([]);
  });
});
