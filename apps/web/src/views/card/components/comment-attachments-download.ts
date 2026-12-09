import { Zip, ZipPassThrough } from "fflate";

function uniqueArchiveName(filename: string, names: Set<string>) {
  const safe =
    filename
      .normalize("NFC")
      .replace(/[<>:"/\\|?*\p{Cc}]/gu, "_")
      .replace(/[. ]+$/u, "") || "file";
  const base = safe === "__proto__" ? "___proto__" : safe;
  const extensionIndex = base.lastIndexOf(".");
  const stem = extensionIndex > 0 ? base.slice(0, extensionIndex) : base;
  const extension = extensionIndex > 0 ? base.slice(extensionIndex) : "";
  let name = base;
  for (let suffix = 2; names.has(name.toLowerCase()); suffix++) {
    name = `${stem} (${suffix})${extension}`;
  }
  names.add(name.toLowerCase());
  return name;
}

export async function downloadCommentAttachments(
  files: { filename: string; url: string }[],
) {
  const names = new Set<string>();
  const chunks: BlobPart[] = [];
  const request = new AbortController();
  const archive = new Zip((error, chunk) => {
    if (error) throw error;
    chunks.push(chunk);
  });

  try {
    for (const { filename, url } of files) {
      const response = await fetch(url, {
        credentials: "include",
        signal: request.signal,
      });
      if (!response.ok || !response.body) {
        throw new Error("Unable to download comment attachment");
      }
      const entry = new ZipPassThrough(uniqueArchiveName(filename, names));
      archive.add(entry);
      const reader = response.body.getReader();
      try {
        for (
          let chunk = await reader.read();
          !chunk.done;
          chunk = await reader.read()
        ) {
          entry.push(chunk.value);
        }
        entry.push(new Uint8Array(), true);
      } finally {
        reader.releaseLock();
      }
    }
    archive.end();
  } catch (error) {
    request.abort();
    archive.terminate();
    throw error;
  }

  const url = URL.createObjectURL(
    new Blob(chunks, { type: "application/zip" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "attachments.zip";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
