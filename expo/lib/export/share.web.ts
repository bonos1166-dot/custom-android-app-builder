function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export async function shareBytes(name: string, bytes: Uint8Array, mime: string): Promise<void> {
  download(name, new Blob([bytes as BlobPart], { type: mime }));
}
export async function shareText(name: string, text: string, mime: string): Promise<void> {
  download(name, new Blob([text], { type: mime }));
}
/** The browser prints the report itself; "Save as PDF" is in its print dialog. */
export async function sharePdf(_name: string, html: string): Promise<void> {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.srcdoc = html;
  document.body.appendChild(frame);
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 60_000);
  };
}
export async function readPickedText(uri: string): Promise<string> {
  return (await fetch(uri)).text();
}
