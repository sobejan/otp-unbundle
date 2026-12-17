import { useCallback, useRef, useState } from "react";
import { useSnackbar } from "../ui/Snackbar.jsx";
import {
  EMPTY_STATE,
  absorb,
  mergeFound,
  missingBatchWarnings,
  parseFile,
  parseText,
  sampleText,
} from "../lib/accounts-store.js";

const MAX_NOTICES = 5;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
let noticeId = 0;

function addedMessage({ added, duplicates }) {
  if (added) return `Added ${plural(added, "account")}${duplicates ? `, skipped ${plural(duplicates, "duplicate")}` : ""}`;
  return duplicates ? "Already added" : null;
}

/**
 * The decoded accounts and the notices about them. State lives only in memory: nothing is stored.
 * A ref mirrors the state so each ingest builds on the latest result, even while files are
 * still being decoded, and side effects stay out of React's state updaters.
 */
export function useAccounts() {
  const toast = useSnackbar();
  const stateRef = useRef(EMPTY_STATE);
  const [state, setState] = useState(EMPTY_STATE);
  const [notices, setNotices] = useState([]);

  const addNotices = useCallback((items) => {
    const fresh = items.map((n) => ({ ...n, id: ++noticeId }));
    setNotices((prev) => [...fresh, ...prev].slice(0, MAX_NOTICES));
  }, []);

  const dismissNotice = useCallback((id) => setNotices((prev) => prev.filter((n) => n.id !== id)), []);
  const reportError = useCallback((message) => addNotices([{ status: "error", title: message }]), [addNotices]);

  const ingest = useCallback(
    (found) => {
      const result = absorb(stateRef.current, found);
      stateRef.current = result.state;
      setState(result.state);
      const batchWarnings = found.batches.length ? missingBatchWarnings(result.state.batches) : [];
      addNotices([
        ...found.errors.map((title) => ({ status: "error", title })),
        ...[...(found.warnings || []), ...batchWarnings].map((title) => ({ status: "warning", title })),
      ]);
      const message = addedMessage(result);
      if (message) toast({ body: message });
    },
    [addNotices, toast]
  );

  const addFiles = useCallback(async (files) => ingest(mergeFound(await Promise.all(files.map(parseFile)))), [ingest]);
  const addText = useCallback((text, source) => ingest(parseText(text, source)), [ingest]);
  const addSample = useCallback(() => ingest(parseText(sampleText(), "Sample")), [ingest]);

  const clear = useCallback(() => {
    window.OTPU.output.clearKeys();
    stateRef.current = EMPTY_STATE;
    setState(EMPTY_STATE);
    setNotices([]);
    toast({ body: "Cleared. Nothing was stored anywhere." });
  }, [toast]);

  return { accounts: state.accounts, notices, addNotices, dismissNotice, reportError, addFiles, addText, addSample, clear };
}
