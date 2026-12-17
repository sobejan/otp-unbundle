import { Banner } from "@astryxdesign/core/Banner";
import { VStack } from "@astryxdesign/core/VStack";

/** Dismissable errors and warnings about the last inputs. */
export function Notices({ notices, onDismiss }) {
  if (!notices.length) return null;
  return (
    <VStack gap={2}>
      {notices.map((n) => (
        <Banner
          key={n.id}
          status={n.status}
          title={n.title}
          isDismissable
          dismissLabel="Dismiss"
          onDismiss={() => onDismiss(n.id)}
        />
      ))}
    </VStack>
  );
}
