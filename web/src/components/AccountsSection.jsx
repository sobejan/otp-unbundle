import { useState } from "react";
import { useCopy } from "../hooks/useCopy.js";
import { useNow } from "../hooks/useNow.js";
import { Button } from "../ui/Button.jsx";
import { Switch } from "../ui/Switch.jsx";
import { AccountCard } from "./AccountCard.jsx";

const ZIP_NAME = "otp-unbundle-accounts.zip";
const ZIP_WARNING = "The ZIP holds every secret unencrypted. Delete it once you have imported the accounts.";

/** The decoded accounts: bulk actions and one card each. Unmounts (and so forgets the
    reveal toggle) when the list is cleared. */
export function AccountsSection({ accounts, onClear, onNotice, onError }) {
  const now = useNow();
  const copy = useCopy();
  const [isKeysRevealed, setKeysRevealed] = useState(false);
  const [isZipping, setZipping] = useState(false);

  const downloadZip = async () => {
    setZipping(true);
    try {
      const out = window.OTPU.output;
      out.download(await out.buildZip(accounts), ZIP_NAME);
      onNotice([{ status: "warning", title: ZIP_WARNING }]);
    } catch (e) {
      onError(`ZIP failed: ${e.message}`);
    } finally {
      setZipping(false);
    }
  };

  return (
    <section className="accounts" aria-labelledby="accounts-heading">
      <div className="accounts__toolbar">
        <h2 id="accounts-heading" className="t-headline-small accounts__heading">
          Accounts <span className="count-badge">{accounts.length}</span>
        </h2>
        <div className="accounts__actions">
          <Switch label="Show setup keys" value={isKeysRevealed} onChange={setKeysRevealed} icon="visibility" />
          <Button label="Download all (.zip)" variant="filled" icon="folder_zip" isLoading={isZipping} onClick={downloadZip} />
          <Button label="Clear" variant="danger" onClick={onClear} />
        </div>
      </div>
      <p className="t-body-medium on-surface-variant accounts__hint">
        Scan each QR code with your new app and check the code matches before you delete anything from Google
        Authenticator. Close this tab when you are done.
      </p>
      <div className="account-grid">
        {accounts.map((account) => (
          <AccountCard
            key={window.OTPU.accounts.dedupeKey(account)}
            account={account}
            now={now}
            isKeyRevealed={isKeysRevealed}
            onCopy={copy}
            onError={onError}
          />
        ))}
      </div>
    </section>
  );
}
