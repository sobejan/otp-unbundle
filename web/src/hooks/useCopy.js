import { useCallback } from "react";
import { useToast } from "@astryxdesign/core/Toast";

/** Returns copy(text, message): writes to the clipboard and confirms with a toast. */
export function useCopy() {
  const toast = useToast();
  return useCallback(
    async (text, message) => {
      try {
        await navigator.clipboard.writeText(text);
        toast({ body: message });
      } catch {
        toast({ body: "Copy failed. Select the text and copy it manually.", type: "error" });
      }
    },
    [toast]
  );
}
