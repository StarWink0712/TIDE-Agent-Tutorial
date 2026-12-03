export interface ToolPreferences {
  revision: number;
  web_enabled: boolean;
  web_provider_id: string | null;
  search_engine:
    "search_std" | "search_pro" | "search_pro_sogou" | "search_pro_quark";
  files_enabled: boolean;
  documents_enabled: boolean;
  calculation_enabled: boolean;
  python_enabled: boolean;
}
export type ToolGroupId =
  "web" | "files" | "documents" | "calculation" | "python";
export interface ToolSettings {
  preferences: ToolPreferences;
  groups: {
    id: ToolGroupId;
    title: string;
    description: string;
    tools: string[];
    enabled: boolean;
    status: "ready" | "disabled" | "unavailable" | "unconfigured";
    detail: string;
  }[];
}
export interface WorkspaceFile {
  name: string;
  size: number;
  updated_at: string;
}
export interface GeneralToolServices {
  readSettings(signal: AbortSignal): Promise<ToolSettings>;
  saveSettings(preferences: ToolPreferences): Promise<ToolSettings>;
  listFiles(
    conversationId: string,
    signal: AbortSignal,
  ): Promise<WorkspaceFile[]>;
  uploadFile(conversationId: string, file: File): Promise<WorkspaceFile>;
  downloadFile(conversationId: string, name: string): Promise<void>;
}
