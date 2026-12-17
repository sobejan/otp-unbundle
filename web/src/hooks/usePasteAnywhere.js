import { useEffect } from "react";

/** Paste a screenshot, or text holding an otpauth URI, anywhere on the page. */
export function usePasteAnywhere(onFiles, onText) {
  useEffect(() => {
    const onPaste = (e) => {
      const files = [...(e.clipboardData?.files || [])];
      if (files.length) {
        e.preventDefault();
        onFiles(files);
        return;
      }
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      const text = e.clipboardData?.getData("text/plain");
      if (text && /otpauth/i.test(text)) {
        e.preventDefault();
        onText(text, "Pasted text");
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [onFiles, onText]);
}
