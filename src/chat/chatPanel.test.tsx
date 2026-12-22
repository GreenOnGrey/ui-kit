import { describe, expect, it } from "vitest";
import { html } from "../testing";
import { ChatPanel } from "./ChatPanel";

const chat = {
  agentName: "Nabu",
  messages: [],
  onSend: async () => {},
};

describe("the side panel of the chat (CP)", () => {
  it("CP-01 draws the header, the agent menu button, the context and the chat", () => {
    const out = html(
      <ChatPanel id="chat-panel" label="Chat" agent={{ name: "Nabu", icon: "tBusiness", model: { name: "flash", connection: "DeepSeek" } }}
        agentMenu={{ options: [{ key: "formal", label: "Formal", icon: "tBusiness" }], value: "formal", onRename: () => {}, onPick: () => {} }}
        context="Dashboard: Sales" onCollapse={() => {}} chat={chat} />,
      "ru",
    );
    expect(out).toContain('id="chat-panel"');
    expect(out).toContain("Nabu");
    expect(out).toContain("flash");
    expect(out).toContain("Dashboard: Sales");
    expect(out).toContain('aria-label="Агент"');
    expect(out).not.toContain("chatpanel-close");
    expect(out).toContain("chatpanel-collapse");
    expect(out).not.toContain("agentmenu");
  });

  it("CP-02 the folded panel shows the rail with the agent and the unread mark", () => {
    const out = html(
      <ChatPanel agent={{ name: "Nabu", icon: "tBusiness" }} chat={chat}
        collapsed onCollapse={() => {}} onExpand={() => {}} unread open onClose={() => {}} fabLabel="Nabu" onFab={() => {}} />,
      "en",
    );
    expect(out).toContain("chatpanel collapsed open");
    expect(out).toContain("chatpanel-rail");
    expect(out).toContain("chatpanel-rail-dot");
    expect(out).toContain("chatpanel-fab");
    expect(out).toContain("Expand Nabu");
  });

  it("CP-03 a pinned topic has no conversation list toggle", () => {
    const out = html(
      <ChatPanel agent={{ name: "Nabu" }} conversation={<div>Pinned</div>} pinned
        conversations={{ conversations: [], currentId: "main", onPick: () => {} }} />,
      "en",
    );
    expect(out).toContain("Pinned");
    expect(out).not.toContain('aria-label="Conversations"');
  });
});
