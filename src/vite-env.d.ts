/// <reference types="vite/client" />

interface MissioneTurnoDesktopApi {
  notify: (payload: { title: string; body: string }) => Promise<boolean>;
  alarm: (payload: { title: string; body: string }) => Promise<boolean>;
  stopFlash: () => Promise<boolean>;
  getLaunchOnStartup: () => Promise<boolean>;
  setLaunchOnStartup: (enabled: boolean) => Promise<boolean>;
  saveBackup: (
    jsonText: string,
  ) => Promise<{ canceled: boolean; filePath?: string }>;
  loadBackup: () => Promise<{
    canceled: boolean;
    content?: string;
    filePath?: string;
  }>;
}

interface Window {
  missioneTurnoDesktop?: MissioneTurnoDesktopApi;
}
