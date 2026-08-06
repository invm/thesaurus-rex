import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  confirmAlert,
  environment,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useState } from "react";
import {
  DICTIONARIES,
  downloadDatasets,
  hasOfflineData,
  installedCounts,
  removeOfflineData,
  SOURCES,
  TOTAL_BYTES,
} from "./offline";

export default function ManageDictionaries() {
  const dir = environment.supportPath;
  const [hasData, setHasData] = useState(() => hasOfflineData(dir));
  const [isBusy, setBusy] = useState(false);
  const counts = hasData ? installedCounts(dir) : undefined;

  const download = useCallback(async () => {
    setBusy(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Downloading dictionaries",
      message: `0 of ${mb(TOTAL_BYTES)} MB`,
    });
    try {
      const built = await downloadDatasets(dir, (bytes) => {
        toast.message = `${mb(bytes)} of ${mb(TOTAL_BYTES)} MB`;
      });
      toast.style = Toast.Style.Success;
      toast.title = "Ready";
      toast.message = `${built.synonyms.toLocaleString()} words with synonyms, ${built.definitions.toLocaleString()} defined`;
      setHasData(true);
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Download failed";
      toast.message = String(error);
    } finally {
      setBusy(false);
    }
  }, [dir]);

  const remove = useCallback(async () => {
    const confirmed = await confirmAlert({
      title: "Delete dictionaries?",
      message:
        "Frees about 40 MB. Lookups stop working until you download it again.",
      icon: Icon.Trash,
    });
    if (!confirmed) return;
    await removeOfflineData(dir);
    setHasData(false);
    await showToast({ title: "Dictionaries deleted" });
  }, [dir]);

  const actions = (
    <ActionPanel>
      <Action
        title={hasData ? "Download Again" : "Download Dictionaries"}
        icon={Icon.Download}
        onAction={download}
      />
      {hasData && (
        <Action
          title="Delete Dictionaries"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={{ modifiers: ["ctrl"], key: "x" }}
          onAction={remove}
        />
      )}
    </ActionPanel>
  );

  return (
    <List isLoading={isBusy}>
      <List.Section
        title="Dictionaries"
        subtitle={hasData ? "Installed" : `${mb(TOTAL_BYTES)} MB to download`}
      >
        {DICTIONARIES.map((dictionary) => (
          <List.Item
            key={dictionary.source}
            icon={
              hasData
                ? { source: Icon.CheckCircle, tintColor: Color.Green }
                : Icon.Circle
            }
            title={SOURCES[dictionary.source]}
            subtitle={dictionary.supplies.join(" · ")}
            accessories={[
              {
                text: counts
                  ? `${counts[dictionary.source].toLocaleString()} entries`
                  : `${mb(dictionary.bytes)} MB`,
              },
              { tag: dictionary.licence },
            ]}
            actions={actions}
          />
        ))}
      </List.Section>
    </List>
  );
}

const mb = (bytes: number) => (bytes / 1_000_000).toFixed(1);
