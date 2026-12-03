import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  safeFailure,
  type FailureCode,
} from "../../../shared/lib/readResource";
import {
  parseSkillPackage,
  type SkillImportAdapter,
  type SkillPackage,
} from "./skillDetails";
import type { AgentWorkspace } from "./types";
import { saveSkill } from "./workspace";

type ImportState = { revision: number; adapter: SkillImportAdapter } & (
  | { status: "loading" }
  | { status: "failed"; error: FailureCode }
  | { status: "review"; result: SkillPackage }
);
export function useSkillImports(
  workspace: AgentWorkspace,
  setWorkspace: Dispatch<SetStateAction<AgentWorkspace>>,
  adapter?: SkillImportAdapter,
) {
  const [stored, setStored] = useState<Record<string, ImportState>>({});
  const pending = useRef(
    new Map<string, { revision: number; controller: AbortController }>(),
  );
  useEffect(() => {
    for (const [id, request] of pending.current) {
      if (
        !workspace.skills.some(
          (skill) => skill.id === id && skill.revision === request.revision,
        )
      ) {
        request.controller.abort();
        pending.current.delete(id);
      }
    }
  }, [workspace.skills]);
  useEffect(() => {
    const requests = pending.current;
    return () => {
      requests.forEach(({ controller }) => controller.abort());
      requests.clear();
    };
  }, [adapter]);
  const states = Object.fromEntries(
    workspace.skills.map((skill) => [
      skill.id,
      stored[skill.id]?.revision === skill.revision &&
      stored[skill.id]?.adapter === adapter
        ? stored[skill.id]
        : undefined,
    ]),
  );
  const cancel = (id: string) => {
    pending.current.get(id)?.controller.abort();
    pending.current.delete(id);
    setStored((current) =>
      Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)),
    );
  };
  const start = async (id: string) => {
    const skill = workspace.skills.find((item) => item.id === id);
    if (
      !adapter ||
      !skill ||
      skill.source.kind === "created" ||
      pending.current.has(id)
    )
      return;
    const controller = new AbortController();
    pending.current.set(id, { revision: skill.revision, controller });
    setStored((current) => ({
      ...current,
      [id]: { adapter, revision: skill.revision, status: "loading" },
    }));
    try {
      const result = parseSkillPackage(await adapter(skill, controller.signal));
      if (!controller.signal.aborted)
        setStored((current) => ({
          ...current,
          [id]: { adapter, revision: skill.revision, status: "review", result },
        }));
    } catch (error) {
      if (!controller.signal.aborted)
        setStored((current) => ({
          ...current,
          [id]: {
            adapter,
            revision: skill.revision,
            status: "failed",
            error: safeFailure(error),
          },
        }));
    } finally {
      if (pending.current.get(id)?.controller === controller)
        pending.current.delete(id);
    }
  };
  const confirm = (id: string) => {
    const state = states[id];
    if (state?.status !== "review") return;
    setWorkspace((current) => {
      const skill = current.skills.find(
        (item) => item.id === id && item.revision === state.revision,
      );
      return skill
        ? saveSkill(current, {
            ...skill,
            package: state.result,
            instructions: state.result.instructions,
            description: state.result.description,
            enabled: false,
          })
        : current;
    });
    cancel(id);
  };
  return { states, start, cancel, confirm, canImport: !!adapter };
}
