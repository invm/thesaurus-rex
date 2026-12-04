import { Alert, confirmAlert, showToast, Toast } from "@raycast/api";
import {
  clearInstallLock,
  downloadDatasets,
  InstallRunningError,
  TOTAL_BYTES,
} from "./offline";

const mb = (bytes: number) => (bytes / 1_000_000).toFixed(1);

let pending: Promise<boolean> | undefined;

// a second press joins the running download: the shared connection is mid-transaction
export function downloadWithToast(dir: string): Promise<boolean> {
  return (pending ??= download(dir).finally(() => (pending = undefined)));
}

async function download(dir: string): Promise<boolean> {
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
    return true;
  } catch (error) {
    if (error instanceof InstallRunningError) {
      await toast.hide();
      const startOver = await confirmAlert({
        title: "A download is already running",
        message:
          "If Raycast was closed during a download, it may have stopped. Start over?",
        primaryAction: {
          title: "Start Over",
          style: Alert.ActionStyle.Default,
        },
      });
      if (!startOver) return false;
      clearInstallLock(dir);
      return download(dir);
    }
    toast.style = Toast.Style.Failure;
    toast.title = "Download failed";
    toast.message = String(error);
    return false;
  }
}
