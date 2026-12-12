/**
 * Saves a file the browser already holds (for example an export the API returned as text).
 * Shared by the Finances page export and the AI assistant's finance Download CSV control.
 */
export function download(content: Blob, filename: string) {
  const url = URL.createObjectURL(content),
    a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
