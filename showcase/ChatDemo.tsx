import { useRef, useState, type ReactNode } from "react";
import { Avatar, Icon } from "../src";
import { Chat, ChatLayout, ConversationList, type ChatMessage, type ChatUpload, type OfficePreview, type Sheet } from "../src/chat";
import { confirmations as fixtureConfirmations, conversations, history } from "./fixtures";

/** The chat of the showcase on invented data: the buttons work without a server
 * (design §3). `full` turns on what not every chat has — cancelling a turn and
 * confirming an action; `narrow` is the side panel of Hammurapi. */
export function ChatDemo({ demo, narrow, full, empty, readOnly, wait, typing, historyError, listOpen = false, modes, files, notices, draft, queue, subagents, upload }: {
  /** The name of the example: tests find the demo by it, not by its place on the page. */
  demo: string;
  narrow?: boolean; full?: boolean; empty?: boolean; readOnly?: boolean; wait?: "starting" | "queued"; typing?: boolean; historyError?: boolean;
  listOpen?: boolean; modes?: boolean;
  /** The agent has sent files: a chart, a PDF and Markdown with their preview (FTR.NAB.CHAT-0001 R34). */
  files?: boolean;
  /** Notices of a product, a short one and a folded one (FTR.NAB.CHAT-0002). */
  notices?: boolean;
  /** The draft of the topic of an issue: the empty conversation of the product and its placeholder (FTR.HMR.DISC-0001). */
  draft?: boolean;
  /** Messages in the queue behind the answer being written, a stopped answer, «Stop» (FTR.NAB.CHAT-0004). */
  queue?: boolean;
  /** The steps of subagents: one running, one done with a failed task (FTR.NAB.CMN-0009). */
  subagents?: boolean;
  /** FTR.NAB.CMN-0005 design §6.5: an upload that takes its time — the chip of the file stands in the composer,
   *  «Send» waits for it; `wave` is the product that reports no share at all. */
  upload?: "share" | "wave";
}) {
  const initial: ChatMessage[] = empty || draft ? [] : notices ? noticeHistory : queue ? queueHistory : subagents ? subagentHistory : typing
    ? [...history.slice(0, 1), { id: "t", role: "assistant", text: "", createdAt: "2026-10-11T14:02:00", status: "streaming",
        steps: [{ id: "s", text: "Specifications: reading FTR.NAB.CMN-0005", status: "running" }] }]
    : wait
    ? [...history.slice(0, 2), { id: "w", role: "user", text: "Collect a list of the changes", createdAt: "2026-10-11T14:12:00", status: "done",
        wait: wait === "queued" ? { state: "queued", position: 2 } : { state: "starting" } }]
    : files
    ? [...history.slice(0, 1), { id: "f", role: "assistant", text: "Done: the chart, the report and the release notes are attached.", createdAt: "2026-10-11T14:03:00",
        status: "done", attachments: demoFiles }]
    : history;
  const [messages, setMessages] = useState(initial);
  const [confirmations, setConfirmations] = useState(full ? fixtureConfirmations : []);
  const [busy, setBusy] = useState(!!typing);
  const [current, setCurrent] = useState("main");
  const [open, setOpen] = useState(listOpen);
  const [mode, setMode] = useState("spec");
  const [list, setList] = useState(conversations);
  const timer = useRef<number | undefined>(undefined);
  const n = useRef(0);
  const note = (text: string): ChatMessage => ({ id: `n${n.current++}`, role: "note", text, createdAt: new Date().toISOString(), status: "done" });

  const answer = (id: string) => {
    setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, status: "streaming", error: undefined, steps: [{ id: "s", text: "Specifications: reading", status: "running" }] } : m)));
    timer.current = window.setTimeout(() => {
      setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, status: "done", text: "Done.", steps: [{ id: "s", text: "Specifications: reading", status: "done" }] } : m)));
      setBusy(false);
    }, 1500);
  };
  const onSend = async (text: string, attachmentIds: string[], voice: boolean, skill?: string) => {
    const id = `m${n.current++}`;
    setBusy(true);
    setMessages((ms) => [...ms,
      { id: `u${id}`, role: "user", text, createdAt: new Date().toISOString(), status: "done",
        mark: skill ? { icon: "spark", text: skill } : voice ? { icon: "mic", text: "by voice" } : undefined,
        attachments: attachmentIds.map((a) => ({ id: a, fileName: a, href: "#" })) },
      { id, role: "assistant", text: "", createdAt: new Date().toISOString(), status: "pending" }]);
    answer(id);
  };
  // FTR.NAB.CHAT-0001 R1, R2: a reset or a compaction is a divider of the conversation
  const contextEvent = (name: "new" | "compact") => setMessages((ms) => [...ms, { id: `e${n.current++}`, role: "event", text: "", createdAt: new Date().toISOString(), status: "done",
    event: name === "new" ? { icon: "undo", text: "Context reset" } : { icon: "compress", text: "Context compacted: 42K → 3K tokens", details: "A summary of the conversation." } }]);
  const onRetry = (id: string) => { setBusy(true); answer(id); };
  // FTR.NAB.CHAT-0004: a message goes to the queue; a stop ends the answer in a moment
  const onSendQueued = async (text: string) => {
    setMessages((ms) => [...ms, { id: `q${n.current++}`, role: "user", text, createdAt: new Date().toISOString(), status: "done", queued: true }]);
  };
  const onStop = async (id: string) => {
    timer.current = window.setTimeout(() => setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, status: "stopped", steps: m.steps?.map((s) => ({ ...s, status: "done" as const })) } : m))), 1200);
  };
  const onCancel = () => {
    window.clearTimeout(timer.current);
    setBusy(false);
    setMessages((ms) => [...ms.filter((m) => m.status === "done" || m.status === "failed"), note("Turn cancelled")]);
  };

  const header: ReactNode = (
    <div className="hd">
      <button className="iconbtn" onClick={() => setOpen((v) => !v)} aria-label="Conversations"><Icon name="msg2" /></button>
      <Avatar name="Ada" agent icon="tBusiness" variant="business" />
      <div style={{ minWidth: 0 }}><b>Ada</b><div className="small muted">{list.find((c) => c.id === current)?.title}</div></div>
    </div>
  );
  return (
    <div className={`sc-chat${narrow ? " sc-narrow" : ""}`} data-demo={demo}>
      <ChatLayout narrow={narrow}>
        <ConversationList conversations={list} currentId={current} open={open} onClose={() => setOpen(false)}
          onPick={(id) => { setCurrent(id); setOpen(false); }}
          onCreate={async (title) => { const id = `t${n.current++}`; setList((l) => [...l, { id, group: "topic", title, when: "now" }]); setCurrent(id); }} />
        <Chat agentName="Ada" messages={messages} header={header} busy={busy} emptyHint="Ask about a specification, or ask for a reminder later."
          empty={draft ? (
            <div className="empty">
              <div className="ic"><Icon name="msg" /></div>
              <b>Discussion of the issue ISS.FMS-0007</b>
              The topic appears in the list of conversations after the first message
              <div className="row" style={{ marginTop: 12, flexDirection: "column", alignItems: "stretch" }}>
                {["Refine the metric", "Check the estimate", "Find duplicates"].map((s) => (
                  <button key={s} className="chip" onClick={() => void onSend(s, [], false)}>{s}</button>
                ))}
              </div>
            </div>
          ) : undefined}
          placeholder={draft ? "What should change in Discovery?" : undefined}
          readOnly={readOnly ? <><span className="small muted">The topic is archived</span><button className="btn sm">Restore from the archive</button></> : undefined}
          aboveComposer={modes ? (
            <div style={{ padding: "10px 10px 0" }}>
              <div className="mini-seg">
                {[["spec", "Specification"], ["general", "General"]].map(([k, l]) => (
                  <button key={k} className={mode === k ? "on" : ""} aria-pressed={mode === k} onClick={() => setMode(k)}>{l}</button>
                ))}
              </div>
            </div>
          ) : undefined}
          upload={{ maxBytes: 5_000_000 }} onSend={queue ? onSendQueued : onSend} onRetry={onRetry}
          allowQueue={queue} onStop={queue ? onStop : undefined}
          onCancelQueued={queue ? async (id) => setMessages((ms) => ms.filter((m) => m.id !== id)) : undefined}
          // design §6.5: the demo of an upload in flight — the share of the file is reported, the answer never comes
          onUpload={upload
            ? (_f, onProgress) => { if (upload === "share") onProgress?.(0.42); return new Promise<ChatUpload | null>(() => {}); }
            : async (f) => ({ id: f.name, fileName: f.name })}
          onTranscribe={async () => {
            // the server takes a moment: the wave of FTR.NAB.CHAT-0001 design §3.1 is seen
            await new Promise((ok) => window.setTimeout(ok, 1200));
            return "The transcript of the recording: check it before sending.";
          }}
          loadAttachment={files ? loadDemoFile : undefined}
          loadPreview={files ? loadDemoPreview : undefined}
          historyError={historyError ? "Could not load the history. Check the connection." : undefined} loadingOlder={historyError}
          hasOlder={!empty} onLoadOlder={() => setMessages((ms) => [{ id: `o${n.current++}`, role: "assistant", text: "An earlier message.", createdAt: "2026-10-10T09:00:00", status: "done" }, ...ms])}
          confirmations={confirmations}
          onConfirm={full ? (id, approve) => { setConfirmations((c) => c.filter((x) => x.id !== id)); setMessages((ms) => [...ms, note(approve ? "You approved: sending the letter" : "You declined: sending the letter")]); } : undefined}
          onCancel={full ? onCancel : undefined}
          commands={full ? [
            { kind: "command", name: "new", description: "Start with a clean context" },
            { kind: "command", name: "compact", description: "Compact the context", takesText: true },
            { kind: "skill", name: "contract-review", description: "Review a contract", source: "Lawyers" },
          ] : undefined}
          onCommand={full ? async (name) => { if (name === "new" || name === "compact") contextEvent(name); } : undefined}
          onReset={full ? () => contextEvent("new") : undefined}
          onCompact={full ? () => contextEvent("compact") : undefined}
          context={full ? { tokens: 912_000, window: 1_000_000 } : undefined} />
      </ChatLayout>
    </div>
  );
}

const demoFiles = [
  { id: "chart", fileName: "chart.png", href: "#", mimeType: "image/png", size: 48_210 },
  { id: "report", fileName: "report.pdf", href: "#", mimeType: "application/pdf", size: 612 },
  { id: "notes", fileName: "release-notes.md", href: "#", mimeType: "text/markdown", size: 220 },
  { id: "metrics", fileName: "metrics.csv", href: "#", mimeType: "text/csv", size: 14_200 },
  { id: "log", fileName: "build.log", href: "#", mimeType: "text/plain", size: 3_280 },
  { id: "page", fileName: "slides.html", href: "#", mimeType: "text/html", size: 520 },
  { id: "logo", fileName: "logo.svg", href: "#", mimeType: "image/svg+xml", size: 410 },
  { id: "data", fileName: "data.zip", href: "#", mimeType: "application/zip", size: 1_204_000 },
  // FTR.NAB.CHAT-0003: documents and spreadsheets — ready, being made and without a preview
  { id: "contract", fileName: "contract.docx", href: "#", size: 48_300 },
  { id: "budget", fileName: "budget.xlsx", href: "#", size: 21_700 },
  { id: "draft", fileName: "draft.docx", href: "#", size: 9_800_000 },
  { id: "legacy", fileName: "old.ppt", href: "#", size: 3_100_000 },
];

const BUDGET: Sheet[] = [
  { name: "Budget", rows: 640, cols: 4, merges: ["A1:D1"], cells: [
    [{ v: "Budget for Q4" }, {}, {}, {}],
    [{ v: "Item" }, { v: "October" }, { v: "November" }, { v: "Total" }],
    [{ v: "Servers" }, { v: "120,000", n: 120000 }, { v: "125,000", n: 125000 }, { f: "=SUM(B3:C3)" }],
    [{ v: "Licences" }, { v: "48,000", n: 48000 }, { v: "48,000", n: 48000 }, { f: "=SUM(B4:C4)" }],
    [{ v: "Total" }, { f: "=SUM(B3:B4)" }, { f: "=SUM(C3:C4)" }, { f: "=SUM(D3:D4)" }],
  ] },
  { name: "Assumptions", rows: 2, cols: 2, merges: [], cells: [[{ v: "Rate" }, { v: "92.5", n: 92.5 }], [{ v: "Growth" }, { v: "4%", n: 0.04 }]] },
];

/** FTR.NAB.CHAT-0003: the previews of the showcase — a converted contract, a budget with formulas, a large
 * draft still being made and an old deck the converter could not open. */
async function loadDemoPreview(a: { id: string }): Promise<OfficePreview> {
  if (a.id === "contract") return { state: "doc", blob: new Blob([MINI_PDF], { type: "application/pdf" }), shown: 3, total: 3, from: "DOCX" };
  if (a.id === "budget") return { state: "sheet", sheets: BUDGET };
  if (a.id === "draft") return { state: "pending" };
  return { state: "error", reason: "broken" };
}

const MINI_PDF = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 120]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 44>>stream
BT /F1 18 Tf 24 60 Td (Release report) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF`;

/** The files of the showcase, made in the browser. */
async function loadDemoFile(a: { id: string }): Promise<Blob> {
  if (a.id === "report") return new Blob([MINI_PDF], { type: "application/pdf" });
  if (a.id === "metrics") {
    const rows = Array.from({ length: 620 }, (_, i) => `2026-10-${String((i % 28) + 1).padStart(2, "0")},${1200 + i},${(i % 9) / 10},api-gateway,europe-west,accepted`);
    return new Blob([["date,requests,errors,service,region,status", ...rows].join("\n")], { type: "text/csv" });
  }
  if (a.id === "log") {
    // a long line without spaces: the preview wraps it within the screen
    return new Blob(["$ npm run build\n> vite build\n✓ 412 modules transformed.\ndist/assets/index-" + "a1b2c3d4".repeat(24) + ".js\n✓ built in 1.61s\n"], { type: "text/plain" });
  }
  if (a.id === "page") {
    // a slide wider than a desktop, as a deck may be: the preview scales it to the modal instead of cutting it
    return new Blob(['<!doctype html><title>A frame of slides</title><style>body{margin:24px;font:16px system-ui;color:#fff;background:#1d1838}' +
      '.slide{width:1440px;height:720px;box-sizing:border-box;padding:96px;background:linear-gradient(135deg,#2a2150,#3b2d7a)}h1{font-size:72px;margin:0 0 24px}' +
      '.card{display:inline-block;border:1px solid #7c5cff;border-radius:12px;padding:16px 24px;font-size:28px}</style>' +
      '<div class="slide"><h1>Release 1.3</h1><div class="card">Files of the agent and their preview</div></div>' +
      // an outside picture, a relative one (it would go to the site) and a refresh: the preview loads none of them
      '<img src="https://tracker.invalid/pixel.png" alt=""><img src="leak.png" alt="">' +
      '<meta http-equiv="refresh" content="0;url=https://tracker.invalid/">' +
      '<script>document.body.innerHTML = "the script ran"</script>'], { type: "text/html" });
  }
  if (a.id === "logo") {
    return new Blob(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#7c5cff"/><circle cx="32" cy="32" r="14" fill="#fff"/></svg>'], { type: "image/svg+xml" });
  }
  if (a.id === "notes") return new Blob(["# Release 1.3\n\n- a wave instead of the microphone\n- **preview** of files\n"], { type: "text/markdown" });
  const c = document.createElement("canvas");
  c.width = 320;
  c.height = 200;
  const g = c.getContext("2d");
  if (g) {
    g.fillStyle = "#f6f5fa";
    g.fillRect(0, 0, 320, 200);
    [60, 110, 80, 150, 130].forEach((h, i) => {
      g.fillStyle = "#7c5cff";
      g.fillRect(30 + i * 56, 180 - h, 36, h);
    });
  }
  return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("canvas"))), "image/png"));
}

/** A turn with subagents: a finished call with a task out of time and a call that runs (FTR.NAB.CMN-0009 design §3). */
const subagentHistory: ChatMessage[] = [
  { id: "r1", role: "user", text: "/code-review main", createdAt: "2026-10-27T15:00:00", status: "done" },
  { id: "r2", role: "assistant", text: "## Standards\n\nTwo findings.\n\n## Spec\n\nThe requirement R3 is not met.", createdAt: "2026-10-27T15:00:05", status: "done",
    steps: [{ id: "s1", text: "subagent", status: "done", subagents: [
      { task: 1, description: "Review by the standards", state: "done", tools: 7, result: "Two findings: the name `x` and a duplication in `api.go`." },
      { task: 2, description: "Review by the specification", state: "timeout", tools: 12, result: "The requirement R3 is not met…" },
    ] }] },
  { id: "r3", role: "user", text: "Check the branch again", createdAt: "2026-10-27T15:05:00", status: "done" },
  { id: "r4", role: "assistant", text: "", createdAt: "2026-10-27T15:05:02", status: "streaming",
    steps: [{ id: "s2", text: "subagent", status: "running", subagents: [
      { task: 1, description: "Review by the standards", state: "running", tools: 3 },
      { task: 2, description: "Review by the specification", state: "done", tools: 5, result: "No findings." },
    ] }] },
];

const queueHistory: ChatMessage[] = [
  { id: "s1", role: "user", text: "Retell CMN-0005 in full", createdAt: "2026-10-27T13:50:00", status: "done" },
  { id: "s2", role: "assistant", text: "CMN-0005 describes the UI Kit: its parts, tokens, components…", createdAt: "2026-10-27T13:50:10", status: "stopped", retryQueued: true },
  { id: "w1", role: "user", text: "Compare the design of the chat in CHAT-0001 and CHAT-0004", createdAt: "2026-10-27T14:00:00", status: "done" },
  { id: "w2", role: "assistant", text: "CHAT-0004 adds a queue to the input:", createdAt: "2026-10-27T14:00:05", status: "streaming",
    steps: [{ id: "s", text: "Specifications: reading FTR.NAB.CHAT-0004", status: "running" }] },
  { id: "q1", role: "user", text: "And add a table of the differences", createdAt: "2026-10-27T14:01:00", status: "done", queued: true },
  { id: "q2", role: "user", text: "Then check the mockups", createdAt: "2026-10-27T14:01:20", status: "done", queued: true },
];

/** Notices of a product in a topic (FTR.NAB.CHAT-0002 design §3.1): a short one and one folded past twelve lines. */
const noticeHistory: ChatMessage[] = [
  { id: "nu", role: "user", text: "The metric should count orders", createdAt: "2026-10-21T14:01:00", status: "done" },
  { id: "na", role: "assistant", text: "I passed it to the researcher and will post the result here.", createdAt: "2026-10-21T14:02:00", status: "done" },
  { id: "nn", role: "assistant", variant: "notice", mark: { icon: "plug", text: "Hammurapi" }, createdAt: "2026-10-21T14:19:00", status: "done",
    text: "**Analysis updated · revision 4**\n\n- The metric counts rental orders\n- The evaluation window moved to January 12" },
  { id: "nl", role: "assistant", variant: "notice", mark: { icon: "plug", text: "Hammurapi" }, createdAt: "2026-10-21T14:40:00", status: "done",
    text: ["**Analysis updated · revision 5**", "", ...Array.from({ length: 14 }, (_, i) => `- Change ${i + 1}`)].join("\n") },
];
