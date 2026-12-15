// Read text locally. The original PDF is never sent to the practice endpoint.
export async function pdfNotes(file) {
  if (file.size > 10 * 1024 * 1024) throw new Error("pdf.size");
  const [pdf, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    disableFontFace: true, useWorkerFetch: false, useSystemFonts: false,
  });
  try {
    const doc = await task.promise;
    if (doc.numPages > 40) throw new Error("pdf.size");
    const lines = [];
    let length = 0;
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const { items } = await page.getTextContent();
      let line = "";
      for (const item of items) {
        if (!("str" in item)) continue;
        length += item.str.length;
        if (length > 100000) throw new Error("pdf.size");
        line += item.str;
        if (item.hasEOL) {
          if (line.trim()) lines.push(line.trim());
          line = "";
        }
      }
      if (line.trim()) lines.push(line.trim());
      page.cleanup();
    }
    const text = lines.join("\n").replace(/\u0000/g, "").trim();
    if (!text) throw new Error("pdf.empty");
    return text;
  } finally {
    await task.destroy();
  }
}
