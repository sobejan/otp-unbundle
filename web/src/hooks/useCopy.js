import { useCallback } from "react";
import { useSnackbar } from "../ui/Snackbar.jsx";

/** Returns copy(text, message): writes to the clipboard and confirms with a snackbar. */
export function useCopy() {
  const toast = useSnackbar();
  return useCallback(
    async (text, message) => {
      try {
        await navigator.clipboard.writeText(text);
        toast({ body: message });
      } catch {
        toast({ body: "Copy failed. Select the text and copy it manually." });
      }
    },
    [toast]
  );
}
