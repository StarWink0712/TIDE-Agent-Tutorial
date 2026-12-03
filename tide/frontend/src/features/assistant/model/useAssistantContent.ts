import { useAgentWorkspace } from "./AgentWorkspaceContext";
import { updateConversation } from "./workspace";
import { useAgentTasks } from "./AgentTasksContext";
import {
  closeContent,
  emptyContentView,
  latestContent,
  mergeContent,
  openContent,
  reviseContent,
  type ContentBody,
  type ContentView,
} from "./content";

export function useAssistantContent(conversationId: string) {
  const { workspace, setWorkspace } = useAgentWorkspace();
  const { saveRemoteContent } = useAgentTasks();
  const conversation = workspace.conversations.find(
    (item) => item.id === conversationId,
  );
  const items = workspace.contents.filter(
    (item) => item.conversationId === conversationId,
  );
  const view = conversation?.contentView ?? emptyContentView;
  const changeView = (transform: (view: ContentView) => ContentView) =>
    setWorkspace((current) => {
      const conversation = current.conversations.find(
        (item) => item.id === conversationId,
      );
      return conversation
        ? updateConversation(current, conversationId, {
            contentView: transform(
              conversation.contentView ?? emptyContentView,
            ),
          })
        : current;
    });
  const open = (id: string) =>
    setWorkspace((current) => {
      const item = current.contents.find(
        (item) => item.id === id && item.conversationId === conversationId,
      );
      const conversation = current.conversations.find(
        (item) => item.id === conversationId,
      );
      if (!item || !conversation) return current;
      return updateConversation(current, conversationId, {
        contentView: openContent(
          conversation.contentView ?? emptyContentView,
          id,
        ),
        linkedContent: { id, revision: latestContent(item).revision },
      });
    });
  const publish = async (
    title: string,
    body: ContentBody,
    id: string = crypto.randomUUID(),
  ) => {
    const existing = items.find((item) => item.id === id);
    const saved =
      !existing && saveRemoteContent
        ? await saveRemoteContent(conversationId, id, 0, title, body)
        : null;
    setWorkspace((current) => {
      const conversation = current.conversations.find(
        (item) => item.id === conversationId,
      );
      if (!conversation) return current;
      const existing = current.contents.find(
        (item) => item.id === id && item.conversationId === conversationId,
      );
      const item = existing ??
        saved ?? {
          id,
          conversationId,
          versions: [
            {
              revision: 1,
              title,
              body: structuredClone(body),
              updatedAt: new Date().toISOString(),
            },
          ],
        };
      return updateConversation(
        {
          ...current,
          contents: mergeContent(current.contents, item),
        },
        conversationId,
        {
          persisted: conversation.persisted || !!saved,
          contentView: openContent(
            conversation.contentView ?? emptyContentView,
            id,
          ),
          linkedContent: { id, revision: latestContent(item).revision },
        },
      );
    });
  };
  const revise = async (
    id: string,
    expectedRevision: number,
    title: string,
    body: ContentBody,
  ) => {
    const item = items.find((item) => item.id === id);
    if (!item || latestContent(item).revision !== expectedRevision)
      throw new Error("内容已更新，请重新打开后修改。");
    const updated = saveRemoteContent
      ? await saveRemoteContent(
          conversationId,
          id,
          expectedRevision,
          title,
          body,
        )
      : reviseContent(item, expectedRevision, title, body);
    setWorkspace((current) => {
      const item = current.contents.find(
        (item) => item.id === id && item.conversationId === conversationId,
      );
      if (!item || latestContent(item).revision !== expectedRevision)
        return current;
      return updateConversation(
        {
          ...current,
          contents: mergeContent(current.contents, updated),
        },
        conversationId,
        {
          linkedContent: { id, revision: latestContent(updated).revision },
        },
      );
    });
  };
  return {
    link: (id: string, revision: number) =>
      setWorkspace((current) => {
        const item = current.contents.find(
          (item) => item.id === id && item.conversationId === conversationId,
        );
        return item?.versions.some((version) => version.revision === revision)
          ? updateConversation(current, conversationId, {
              linkedContent: { id, revision },
            })
          : current;
      }),
    items,
    view,
    open,
    publish,
    revise,
    active: items.find((item) => item.id === view.activeId),
    close: (id: string) => {
      changeView((current) => closeContent(current, id));
      setWorkspace((current) => {
        const conversation = current.conversations.find(
          (item) => item.id === conversationId,
        );
        return conversation?.linkedContent?.id === id
          ? updateConversation(current, conversationId, { linkedContent: null })
          : current;
      });
    },
    setMode: (mode: ContentView["mode"]) =>
      changeView((current) => ({ ...current, mode })),
  };
}
