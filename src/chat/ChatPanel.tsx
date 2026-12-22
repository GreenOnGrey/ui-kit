import { useCallback, useState, type ReactNode } from "react";
import { Icon } from "../components/Icon";
import { useKitT } from "../i18n";
import { AgentButton } from "./AgentMenu";
import { AgentSettingsMenu, type AgentModelChoice, type AgentModelState } from "./AgentSettingsMenu";
import { Chat } from "./Chat";
import { ChatLayout, ConversationList } from "./ConversationList";
import type { AgentOption } from "./AgentMenu";
import type { ChatProps, ConversationListProps } from "./types";

/** The agent in the header of the side chat: the name, the model and the icon. */
export interface ChatPanelAgent {
  name: string;
  icon?: Parameters<typeof Icon>[0]["name"];
  model?: { name?: string; connection?: string } | null;
  /** The tooltip of the agent button, already worded by the product. */
  title?: string;
}

/** What the menu of the agent changes: the options, the models and saving are the product's. */
export interface ChatPanelAgentMenu {
  options: AgentOption[];
  value?: string;
  models?: AgentModelState;
  onRename?(name: string): void;
  onPick?(key: string): void;
  onModel?(choice: AgentModelChoice): void;
}

export interface ChatPanelProps {
  /** The id of the panel, for `aria-controls` of the collapse and rail buttons. */
  id?: string;
  className?: string;
  label?: string;
  agent?: ChatPanelAgent | null;
  agentMenu?: ChatPanelAgentMenu;
  /** The context line under the header: the subject of the conversation or a dashboard. */
  context?: ReactNode;
  contextIcon?: Parameters<typeof Icon>[0]["name"];
  contextTitle?: string;
  contextPinned?: boolean;
  /** Warnings and errors of the product under the context line. */
  notices?: ReactNode;
  /** The conversations of the user; in a narrow panel the list lies over the messages. */
  conversations?: Omit<ConversationListProps, "open" | "onClose">;
  /** A pinned topic has no list and no toggle (FTR.HMR.DISC-0001, FTR.HMR.DEV-0001). */
  pinned?: boolean;
  /** The chat of the kit; ignored when `conversation` or `body` is given. */
  chat?: ChatProps;
  /** A conversation view of the product inside the `ChatLayout` (for example a topic pinned to a page). */
  conversation?: ReactNode;
  /** The whole body of the panel: a pinned topic or a custom conversation view. */
  body?: ReactNode;
  /** Folded to a 40 px rail on a desktop (FTR.HMR.SPEC-0001 R8–R10). */
  collapsed?: boolean;
  onCollapse?(): void;
  onExpand?(): void;
  unread?: boolean;
  /** Open on a phone as a full-screen overlay. */
  open?: boolean;
  onClose?(): void;
  /** The mobile button that opens the chat; hidden on desktop. */
  fabLabel?: string;
  onFab?(): void;
}

const FALLBACK_ICON = "msg" as const;

/** The side chat of a product (FTR.NAB.CMN-0005 R30): the panel, its header with
 * the agent settings, the list of conversations and the chat of the kit. The
 * component does not talk to a server: the product passes the data and handlers. */
export function ChatPanel({
  id, className = "", label, agent, agentMenu, context, contextIcon, contextTitle, contextPinned,
  notices, conversations, pinned, chat, conversation, body, collapsed, onCollapse, onExpand, unread, open, onClose, fabLabel, onFab,
}: ChatPanelProps) {
  const t = useKitT();
  const [agentMenuOpen, setAgentMenuOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const closeAgentMenu = useCallback(() => setAgentMenuOpen(false), []);
  const icon = agent?.icon ?? FALLBACK_ICON;
  const agentName = agent?.name ?? t("chat.title");
  const buttonTitle = agent?.title ?? t("agent.menu");
  const cls = `chatpanel${collapsed ? " collapsed" : ""}${open ? " open" : ""}${className ? ` ${className}` : ""}`;
  const hasList = Boolean(conversations) && !pinned;
  const bodyNode = body ?? (
    <ChatLayout narrow>
      {conversations && hasList && (
        <ConversationList {...conversations} open={listOpen} onClose={() => setListOpen(false)}
          onPick={(cid) => { conversations.onPick(cid); setListOpen(false); }}
          onCreate={conversations.onCreate ? async (title) => {
            await conversations.onCreate?.(title);
            setListOpen(false);
          } : undefined} />
      )}
      {conversation ?? (chat && <Chat {...chat} agentName={chat.agentName || agentName} />)}
    </ChatLayout>
  );
  const rail = onExpand ? (
    <button type="button" className="chatpanel-rail" onClick={onExpand}
      aria-label={unread ? `${t("chat.expand", { name: agentName })}. ${t("chat.unread", { count: 1 })}` : t("chat.expand", { name: agentName })}
      title={t("chat.expand", { name: agentName })} aria-controls={id} aria-expanded={false}>
      <span className="chatpanel-rail-av">
        <span className="agentbtn s" aria-hidden="true"><Icon name={icon} size={15} /></span>
        {unread && <span className="chatpanel-rail-dot" />}
      </span>
      <span className="chatpanel-rail-name">{agentName}</span>
    </button>
  ) : null;
  return (
    <>
      <aside id={id} className={cls} aria-label={label ?? t("chat.title")}>
        <div className="chatpanel-inner">
          <div className="chatpanel-h">
            <div className="who">
              <AgentButton icon={icon} label={t("agent.menu")} title={buttonTitle}
                expanded={agentMenuOpen && !!agent && !!agentMenu} disabled={!agent || !agentMenu}
                onClick={() => setAgentMenuOpen((v) => !v)} />
              <div style={{ minWidth: 0 }}>
                <b>{agentName}</b>
                {agent?.model?.name && <div className="small muted mono" title={agent.model.connection}>{agent.model.name}</div>}
              </div>
              {hasList ? (
                <button type="button" className={`iconbtn${listOpen ? " on" : ""}`} style={{ marginLeft: "auto" }}
                  onClick={() => setListOpen((v) => !v)} aria-label={t("chat.conversations")} aria-expanded={listOpen}>
                  <Icon name="msg2" />
                </button>
              ) : <span style={{ marginLeft: "auto" }} />}
              {onCollapse && (
                <button type="button" className="iconbtn chatpanel-collapse" onClick={onCollapse}
                  aria-label={t("chat.collapse")} title={t("chat.collapse")} aria-controls={id} aria-expanded>
                  <Icon name="chevrons" />
                </button>
              )}
              {onClose && (
                <button type="button" className="iconbtn chatpanel-close" onClick={onClose}
                  aria-label={t("close")} title={t("close")}>
                  <Icon name="x" />
                </button>
              )}
            </div>
            {agentMenuOpen && agent && agentMenu && (
              <AgentSettingsMenu name={agent.name} value={agentMenu.value ?? ""} options={agentMenu.options}
                models={agentMenu.models} narrow
                onRename={(name) => agentMenu.onRename?.(name)} onPick={(key) => agentMenu.onPick?.(key)}
                onModel={(choice) => agentMenu.onModel?.(choice)} onClose={closeAgentMenu} />
            )}
            {(context || contextIcon) && (
              <div className={`chatpanel-ctx${contextPinned ? " topic" : ""}`} title={contextTitle}>
                {contextIcon && <Icon name={contextIcon} size={13} />}
                {context}
              </div>
            )}
            {notices && <div className="chatpanel-notices">{notices}</div>}
          </div>
          {bodyNode}
        </div>
        {rail}
      </aside>
      {fabLabel && onFab && (
        <button type="button" className="btn primary chatpanel-fab" onClick={onFab}>
          <Icon name={icon} />{fabLabel}
        </button>
      )}
    </>
  );
}
