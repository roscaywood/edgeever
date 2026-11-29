import { expect, test } from "bun:test";
import { extractPageAssetUrls } from "./offline-warmup.ts";

test("extractPageAssetUrls returns each built script and stylesheet once", () => {
  const html = `<script type="module" crossorigin src="/assets/mobile-edit-AB.js"></script>
<link rel="modulepreload" crossorigin href="/assets/vendor-react-CD.js">
<link rel="modulepreload" href="/assets/vendor-react-CD.js">
<link rel="stylesheet" crossorigin href="/assets/mobile-edit-EF.css">
<link rel="icon" href="/favicon.svg">`;
  expect(extractPageAssetUrls(html)).toEqual([
    "/assets/mobile-edit-AB.js",
    "/assets/vendor-react-CD.js",
    "/assets/mobile-edit-EF.css",
  ]);
});
