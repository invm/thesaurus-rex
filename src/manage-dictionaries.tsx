import {
  Action,
  ActionPanel,
  Icon,
  List,
  confirmAlert,
  environment,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useState } from "react";
import {
  downloadDatasets,
  hasOfflineData,
  offlineStatus,
  removeOfflineData,
  TOTAL_BYTES,
} from "./offline";

export default function ManageDictionaries() {
  const dir = environment.supportPath;
  const [hasData, setHasData] = useState(() => hasOfflineData(dir));
  const [isBusy, setBusy] = useState(false);
  const status = hasData ? offlineStatus(dir) : undefined;

  const download = useCallback(async () => {
    setBusy(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Downloading dictionaries",
      message: `0 of ${mb(TOTAL_BYTES)} MB`,
    });
    try {
      const counts = await downloadDatasets(dir, (bytes) => {
        toast.message = `${mb(bytes)} of ${mb(TOTAL_BYTES)} MB`;
      });
      toast.style = Toast.Style.Success;
      toast.title = "Ready";
      toast.message = `${counts.synonyms.toLocaleString()} words with synonyms, ${counts.definitions.toLocaleString()} defined`;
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
        "Frees about 80 MB. Lookups stop working until you download them again.",
      icon: Icon.Trash,
    });
    if (!confirmed) return;
    await removeOfflineData(dir);
    setHasData(false);
    await showToast({ title: "Dictionaries deleted" });
  }, [dir]);

  return (
    <List isLoading={isBusy}>
      <List.Item
        icon={hasData ? Icon.CheckCircle : Icon.Download}
        title={hasData ? "Dictionaries installed" : "Download dictionaries"}
        subtitle={
          hasData
            ? `${status?.entries.toLocaleString() ?? "?"} words with synonyms · about 80 MB on disk`
            : `${mb(TOTAL_BYTES)} MB download`
        }
        actions={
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
        }
      />
    </List>
  );
}

const mb = (bytes: number) => (bytes / 1_000_000).toFixed(1);
