import { useEffect, useRef, useState } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Divider } from "@astryxdesign/core/Divider";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { DownloadIcon, EyeIcon } from "./icons.jsx";

const LOW_SECONDS = 5;
const QR_PIXELS_PER_MODULE = 6;
const MASK = "•••• •••• •••• ••••";

const groupInFours = (s) => s.replace(/(.{4})/g, "$1 ").trim();
const formatCode = (code) =>
  code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code.length === 8 ? `${code.slice(0, 4)} ${code.slice(4)}` : code;

function useLiveCode(account, now) {
  const [code, setCode] = useState(null);
  const [isUnsupported, setUnsupported] = useState(false);
  const step = account.type === "hotp" ? account.counter : Math.floor(now / 1000 / account.period);
  useEffect(() => {
    let isCurrent = true;
    window.OTPU.output
      .currentCode(account, now)
      .then((value) => {
        if (!isCurrent) return;
        setCode(value);
        setUnsupported(value === null);
      })
      .catch(() => isCurrent && setUnsupported(true));
    return () => {
      isCurrent = false;
    };
    // Recompute only when the time step changes, not every second.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account, step]);
  return { code, isUnsupported };
}

export function AccountCard({ account, now, isKeyRevealed, onCopy, onError }) {
  const out = window.OTPU.output;
  const uri = window.OTPU.accounts.buildUri(account);
  const title = account.issuer || account.account || "Unnamed account";
  const subtitle = account.issuer ? account.account : "";
  const canvasRef = useRef(null);
  const [isRevealed, setRevealed] = useState(isKeyRevealed);
  const { code, isUnsupported } = useLiveCode(account, now);

  useEffect(() => setRevealed(isKeyRevealed), [isKeyRevealed]);
  useEffect(() => {
    if (canvasRef.current) out.drawQr(canvasRef.current, uri, QR_PIXELS_PER_MODULE);
  }, [out, uri]);

  const isTotp = account.type === "totp";
  const left = isTotp ? out.secondsLeft(account, now) : 0;
  const details = [account.algorithm, `${account.digits} digits`, isTotp ? `${account.period}s` : `counter ${account.counter}`].join(" · ");

  const downloadPng = async () => {
    try {
      out.download(await out.pngBlob(uri), `${out.slugify(`${title} ${account.account}`)}.png`);
    } catch (e) {
      onError(`PNG download failed: ${e.message}`);
    }
  };

  return (
    <Card padding={4}>
      <VStack gap={4}>
        <HStack gap={3} align="center">
          <Avatar name={title} shape="rounded" size="md" tooltip={false} />
          <VStack gap={0.5} style={{ minWidth: 0, flex: 1 }}>
            <Heading level={3} maxLines={1}>{title}</Heading>
            {subtitle ? <Text type="supporting" color="secondary" maxLines={1}>{subtitle}</Text> : null}
          </VStack>
          {isTotp ? null : <Badge label="HOTP" variant="info" />}
        </HStack>

        <HStack gap={4} align="center" className="account-body">
          <canvas ref={canvasRef} className="qr-tile" role="img" aria-label={`QR code for ${title}`} />
          <VStack gap={2} style={{ flex: 1, minWidth: 0 }}>
            <Text type="label" color="secondary">{isTotp ? "Current code" : "Next code"}</Text>
            {isUnsupported ? (
              <Text color="secondary">
                {account.algorithm === "MD5" ? "MD5 codes can't be computed in a browser" : "Code unavailable here"}
              </Text>
            ) : (
              <button
                type="button"
                className="otp-code"
                title="Copy code"
                onClick={() => code && onCopy(code, "Code copied")}
              >
                {code ? formatCode(code) : "··· ···"}
              </button>
            )}
            {isTotp && !isUnsupported ? (
              <VStack gap={1}>
                <ProgressBar
                  label="Time until the code changes"
                  isLabelHidden
                  value={left}
                  max={account.period}
                  variant={left <= LOW_SECONDS ? "warning" : "accent"}
                />
                <Text type="supporting" color="secondary" hasTabularNumbers>{`Changes in ${left}s`}</Text>
                <Text type="supporting" color="secondary">{details}</Text>
              </VStack>
            ) : (
              <Text type="supporting" color="secondary">{details}</Text>
            )}
          </VStack>
        </HStack>

        <Divider />

        <VStack gap={1.5}>
          <Text type="label" color="secondary">Setup key</Text>
          <HStack gap={1} align="center" justify="between">
            <span className="secret" data-masked={String(!isRevealed)}>
              {isRevealed ? groupInFours(account.secret) : MASK}
            </span>
            <HStack gap={1}>
              <IconButton
                label={isRevealed ? "Hide setup key" : "Show setup key"}
                tooltip={isRevealed ? "Hide" : "Show"}
                variant="ghost"
                size="sm"
                icon={<Icon icon={isRevealed ? "eyeSlash" : EyeIcon} />}
                onClick={() => setRevealed((v) => !v)}
              />
              <IconButton
                label="Copy setup key"
                tooltip="Copy key"
                variant="ghost"
                size="sm"
                icon={<Icon icon="copy" />}
                onClick={() => onCopy(account.secret, "Setup key copied")}
              />
            </HStack>
          </HStack>
        </VStack>

        <HStack gap={2} wrap="wrap">
          <Button label="Download PNG" size="sm" icon={<Icon icon={DownloadIcon} />} onClick={downloadPng} />
          <Button
            label="Copy otpauth URI"
            size="sm"
            variant="ghost"
            icon={<Icon icon="copy" />}
            onClick={() => onCopy(uri, "otpauth URI copied")}
          />
        </HStack>
      </VStack>
    </Card>
  );
}
