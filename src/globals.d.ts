// webpack extracts imported stylesheets into a .css file per page.
declare module "*.css";

// pdf.js ships no types for its worker module; StrideAI only hands it back to pdf.js.
declare module "pdfjs-dist/build/pdf.worker.mjs";
