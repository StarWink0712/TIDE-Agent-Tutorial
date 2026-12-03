import type { ResearchSession, ResearchContext } from "./research";
import type { AgentTask } from "./tasks";
import type { ResearchRecord } from "./records";
import type { SkillPackage } from "./skillDetails";
import type {
  AssistantContent,
  ContentView,
  ContentReference,
} from "./content";

export interface InstructionDocument {
  id: string;
  name: string;
  content: string;
  enabled: boolean;
  revision: number;
}

export interface SkillDefinition {
  persisted?: boolean;
  id: string;
  name: string;
  identifier: string;
  description: string;
  instructions: string;
  enabled: boolean;
  revision: number;
  package?: SkillPackage;
  source:
    | { kind: "created" }
    | { kind: "package"; url: string }
    | { kind: "local"; files: File[] }
    | { kind: "repository"; url: string; ref: string; path: string };
}
export type SkillDraft = Pick<
  SkillDefinition,
  "name" | "identifier" | "description" | "instructions"
>;
export interface ConversationDraft {
  persisted?: boolean;
  contentView?: ContentView;
  linkedContent?: ContentReference | null;
  activeTaskId?: string;
  taskContext?: ResearchContext | null;
  taskModelId?: string | null;
  taskTitle?: string;
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  archived: boolean;
  draft: string;
  skillIds: string[];
  documentIds: string[];
  toolSelections: { serviceId: string; toolId: string; version: string }[];
  research?: ResearchSession;
}
export interface AgentWorkspace {
  contents: AssistantContent[];
  tasks: AgentTask[];
  skills: SkillDefinition[];
  documents: InstructionDocument[];
  conversations: ConversationDraft[];
  activeConversationId: string;
  records: ResearchRecord[];
}
