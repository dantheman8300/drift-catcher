import { Notification } from "electron";
import type { Notifier } from "../session/sessionService";

export function createElectronNotifier(): Notifier {
  return {
    notifyDrift({ intent }) {
      if (!Notification.isSupported()) return;

      new Notification({
        title: "Drift Catcher",
        body: `This may be unrelated to: "${intent}"`
      }).show();
    }
  };
}
