#!/usr/bin/env bun
/**
 * Dry run of the in-app Evernote (ENEX) import conversion. Reads .enex files,
 * converts every note exactly as the importer does (ENML → Markdown → note
 * document), and reports what is kept and what would be lost. Writes nothing.
 *
 *   bun scripts/evernote-import-dry-run.mjs <folder-with-enex-files> [--verbose]
 */
import { createReadStream, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { readEnex } from "../packages/shared/src/note-import/evernote.ts";
import { convertImportHtml } from "../packages/shared/src/note-import/html.ts";
import { markdownToDoc } from "../packages/shared/src/content.ts";

const root = process.argv[2];
const verbose = process.argv.includes("--verbose");
if (!root) {
  console.error("Usage: bun scripts/evernote-import-dry-run.mjs <folder-with-enex-files> [--verbose]");
  process.exit(1);
}

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (name.toLowerCase().endsWith(".enex")) files.push(path);
  }
};
walk(root);

const count = (text, pattern) => (text.match(pattern) ?? []).length;
const countNodes = (doc) => {
  const totals = { table: 0, taskItem: 0, image: 0, highlight: 0, bulletList: 0, orderedList: 0, heading: 0, link: 0, literalHtml: 0 };
  const visit = (node) => {
    if (node.type in totals) totals[node.type] += 1;
    for (const mark of node.marks ?? []) {
      if (mark.type === "highlight") totals.highlight += 1;
      if (mark.type === "link") totals.link += 1;
    }
    if (node.type === "text" && /<\/?(table|tr|td|th|div|span|mark|ul|li)\b/i.test(node.text)) totals.literalHtml += 1;
    node.content?.forEach(visit);
  };
  visit(doc);
  return totals;
};

const summary = {
  notes: 0,
  source: { tables: 0, checklistItems: 0, media: 0, missingAttachments: 0, highlights: 0, noteLinks: 0, failures: 0 },
  result: { tables: 0, checklistItems: 0, images: 0, highlights: 0, notesWithLiteralHtml: 0 },
  notesLosingTables: [],
  notesWithMissingAttachments: [],
  notesWithLiteralHtml: [],
  errors: [],
};

for (const file of files) {
  const source = (async function* () {
    for await (const chunk of createReadStream(file)) yield new Uint8Array(chunk);
  })();
  try {
    for await (const note of readEnex(source, relative(root, file))) {
      summary.notes += 1;
      const enml = note.content;
      const sourceTables = count(enml, /<table\b/gi);
      summary.source.tables += sourceTables;
      summary.source.checklistItems += count(enml, /<en-todo\b/gi) + count(enml, /--en-checked\s*:/gi);
      summary.source.media += count(enml, /<en-media\b/gi);
      const hashes = new Set(note.resources.map((resource) => resource.hash));
      const missing = [...enml.matchAll(/<en-media\b[^>]*\bhash=["']([^"']+)["'][^>]*>/gi)].filter((match) => !hashes.has(match[1]));
      if (missing.length) {
        summary.source.missingAttachments += missing.length;
        summary.notesWithMissingAttachments.push(`${note.title}: ${missing.map((match) => /\btype=["']([^"']+)["']/i.exec(match[0])?.[1] ?? "file").join(", ")}`);
      }
      summary.source.highlights += count(enml, /--en-highlight\s*:/gi);
      summary.source.noteLinks += count(enml, /evernote:\/\/\/view\//gi);
      let doc;
      try {
        doc = markdownToDoc(convertImportHtml(enml, note.resources));
      } catch (error) {
        summary.source.failures += 1;
        summary.errors.push(`${note.title}: ${error.message}`);
        continue;
      }
      const nodes = countNodes(doc);
      summary.result.tables += nodes.table;
      summary.result.checklistItems += nodes.taskItem;
      summary.result.images += nodes.image;
      summary.result.highlights += nodes.highlight;
      if (nodes.table < sourceTables) summary.notesLosingTables.push(`${note.title} (${nodes.table}/${sourceTables})`);
      if (nodes.literalHtml) {
        summary.result.notesWithLiteralHtml += 1;
        summary.notesWithLiteralHtml.push(note.title);
      }
    }
  } catch (error) {
    summary.errors.push(`${relative(root, file)}: ${error.message}`);
  }
}

console.log(JSON.stringify({
  files: files.length,
  notes: summary.notes,
  source: summary.source,
  result: summary.result,
  notesLosingTables: verbose ? summary.notesLosingTables : summary.notesLosingTables.length,
  notesWithLiteralHtml: verbose ? summary.notesWithLiteralHtml : summary.notesWithLiteralHtml.length,
  // Imported with a "Missing Evernote attachment" line; Evernote no longer has these files.
  notesWithMissingAttachments: summary.notesWithMissingAttachments,
  errors: summary.errors,
}, null, 2));
