import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";

const STEPS = [
  ["Open the export screen", "In Google Authenticator, open the menu and choose Transfer accounts, then Export accounts."],
  ["Pick accounts", "Select the accounts and tap Next. More than about ten accounts are split across several QR codes."],
  ["Capture each QR code", "Take screenshots on iPhone. Android blocks them there, so use the Camera tab from another device or take a photo."],
  ["Import and verify", "Scan each account's new QR code in your new app and check the code matches before deleting anything."],
];

export function ExportGuide() {
  return (
    <VStack gap={4} paddingBlock={1}>
      <Heading level={2}>Getting the export out of Google Authenticator</Heading>
      <VStack as="ol" gap={4} style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {STEPS.map(([title, body], i) => (
          <HStack as="li" key={title} gap={3} align="start">
            <span className="step-number">
              <Text type="label" color="secondary" hasTabularNumbers>{`${i + 1}.`}</Text>
            </span>
            <VStack gap={0.5}>
              <Text type="label">{title}</Text>
              <Text type="supporting" color="secondary">{body}</Text>
            </VStack>
          </HStack>
        ))}
      </VStack>
    </VStack>
  );
}
