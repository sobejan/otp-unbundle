import { useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useCopy } from "../hooks/useCopy.js";
import { useNow } from "../hooks/useNow.js";
import { AccountCard } from "./AccountCard.jsx";
import { DownloadIcon } from "./icons.jsx";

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
    <VStack as="section" gap={4} aria-labelledby="accounts-heading">
      <HStack gap={3} align="center" justify="between" wrap="wrap">
        <HStack gap={2} align="center">
          <Heading level={2} id="accounts-heading">Accounts</Heading>
          <Badge label={String(accounts.length)} />
        </HStack>
        <HStack gap={3} align="center" wrap="wrap">
          <Switch label="Show setup keys" value={isKeysRevealed} onChange={setKeysRevealed} />
          <Button
            label="Download all (.zip)"
            variant="primary"
            icon={<Icon icon={DownloadIcon} />}
            isLoading={isZipping}
            onClick={downloadZip}
          />
          <Button label="Clear" variant="destructive" onClick={onClear} />
        </HStack>
      </HStack>
      <Text color="secondary">
        Scan each QR code with your new app and check the code matches before you delete anything from Google
        Authenticator. Close this tab when you are done.
      </Text>
      <Grid columns={{ minWidth: 300 }} gap={4}>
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
      </Grid>
    </VStack>
  );
}
