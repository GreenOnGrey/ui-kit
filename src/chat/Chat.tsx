import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { Icon } from "../components/Icon";
import { useToast } from "../components/ui";
import { useKitT } from "../i18n";
import { CommandPalette, matchCommands } from "./CommandPalette";
import { ContextMeter } from "./ContextMeter";
import { MessageView } from "./MessageView";
import { AttachmentPreview, type LoadAttachment, type LoadOfficePreview } from "./Attachments";
import { transcribe, withDictation } from "./transcription";
import type { ChatAttachment, ChatCommand, ChatProps, ChatUpload } from "./types";
import { clock, useRecorder } from "./useRecorder";

/** The conversation: the messages and the composer (FTR.NAB.CMN-0005 R11–R13,
 * design §6; FTR.NAB.CHAT-0001 design §3.1). The behaviour is the one of the
 * chat of Nabu. A control exists only when the product gave its handler: no
 * `onCancel` — no cancel button, no `commands` — no palette. */
export function Chat(props: ChatProps) {
  const t = useKitT();
  const toast = useToast();
  // FTR.NAB.CMN-0005 tech §3.4: a draft of the product is in the field from the mount
  const [text, setText] = useState(() => props.draft?.text ?? "");
  const [pending, setPending] = useState<ChatUpload[]>([]);
  // FTR.NAB.CMN-0005 design §6.5: a chosen file stands in the composer at once, before the product has its id
  const [uploads, setUploads] = useState<Uploading[]>([]);
  const uploadSeq = useRef(0);
  const [over, setOver] = useState(false);
  const [skill, setSkill] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [paletteClosed, setPaletteClosed] = useState(false);
  const [unknown, setUnknown] = useState<string | null>(null);
  const [recognizing, setRecognizing] = useState(false);
  // FTR.NAB.CHAT-0004 R8: the answer the user asked to stop; the button waits for its end
  const [stopping, setStopping] = useState<string | null>(null);
  // FTR.NAB.CHAT-0001 R34: the file open in the preview. The product's loader may be a new function on
  // every render; the chat gives the thumbnails one stable function while the product has a loader
  const [viewing, setViewing] = useState<ChatAttachment | null>(null);
  const loadFile: LoadAttachment | undefined = useStableLoader(props.loadAttachment);
  // FTR.NAB.CHAT-0003: the preview of documents and spreadsheets, stable in the same way
  const loadPreview: LoadOfficePreview | undefined = useStableLoader(props.loadPreview);
  const voice = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const draftSeen = useRef(props.draft?.seq);
  const caretToEnd = useRef(props.draft !== undefined);
  const maxSeconds = props.voiceMaxSeconds ?? 300;
  // FTR.NAB.CHAT-0007 R1: with `onVoiceFrame` the microphone gives PCM while the user speaks, and the
  // product shows the text as it comes; without it the recording is a file, as before
  const live = Boolean(props.onVoiceFrame);
  const recorder = useRecorder(maxSeconds, () => void stopAndTranscribe("limit"), props.onVoiceFrame, props.onVoiceStart);
  const { messages, busy = false } = props;
  // FTR.NAB.CHAT-0001 R1, R2: the context is reset or compacted between turns, not during one
  const answer = messages.findLast((m) => m.role === "assistant" && (m.status === "pending" || m.status === "streaming"));
  // FTR.NAB.CHAT-0004 R1: the queued messages are numbered in the order of the conversation
  const queue = messages.filter((m) => m.role === "user" && m.queued).map((m) => m.id);
  const turnRunning = busy || !!answer || queue.length > 0;
  const onPendingChange = props.onPendingChange;
  useEffect(() => onPendingChange?.(pending), [pending, onPendingChange]);

  const first = messages[0]?.id;
  const tail = messages[messages.length - 1];
  const last = tail?.id;
  const tailText = tail?.text.length;
  const tailSteps = tail?.steps?.length;
  // The ends and the height of the list at the last layout: earlier messages
  // loaded above it keep the place of the list.
  const lastLayout = useRef<{ first?: string; last?: string; height: number }>({ height: 0 });
  // Whether the reader is at the end of the list: a list at its end stays there when
  // styles, fonts or a growing field change its size; a list scrolled up stays put.
  const pinned = useRef(true);
  // The list follows new messages and the growth of the last one: the dependencies are the trigger.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const was = lastLayout.current;
    // history is prepended when the start of the list changed and its end did not;
    // another conversation changes both
    const prepended = was.first !== undefined && first !== was.first && last === was.last;
    el.scrollTop = prepended ? el.scrollTop + (el.scrollHeight - was.height) : el.scrollHeight;
    lastLayout.current = { first, last, height: el.scrollHeight };
    pinned.current = atEnd(el);
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- the length and the growth of the tail only trigger
  }, [messages.length, first, last, tailText, tailSteps]);

  // FTR.NAB.CMN-0005 tech §3.4: a layout that arrives after the first paint (styles, fonts, a
  // wrapped line, a growing field) changes the size of the list and its children without
  // changing the messages; a list pinned to its end follows them, a list scrolled up stays put.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const pin = () => {
      if (!el.isConnected) return;
      if (pinned.current) el.scrollTop = el.scrollHeight;
      lastLayout.current = { ...lastLayout.current, height: el.scrollHeight };
    };
    const onScroll = () => { pinned.current = atEnd(el); };
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(pin) : null;
    const observeChildren = () => {
      if (!ro) return;
      ro.disconnect();
      ro.observe(el);
      for (const child of Array.from(el.children)) ro.observe(child);
    };
    observeChildren();
    const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(() => { observeChildren(); pin(); }) : null;
    mo?.observe(el, { childList: true });
    window.addEventListener("load", pin);
    void document.fonts?.ready.then(pin);
    return () => {
      ro?.disconnect();
      mo?.disconnect();
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("load", pin);
    };
  }, [messages.length]);

  // R4: "/" at the start of the field without a space opens the palette
  const query = props.commands && !skill && text.startsWith("/") && !/\s/.test(text) ? text.slice(1) : null;
  const items = query !== null ? matchCommands(props.commands ?? [], query) : [];
  const paletteOpen = query !== null && !paletteClosed;

  const clear = () => {
    setText("");
    setPending([]);
    setSkill(null);
    setUnknown(null);
    voice.current = false;
  };

  const runCommand = async (name: string, rest: string) => {
    if (!props.onCommand) return;
    try {
      await props.onCommand(name, rest);
      clear();
    } catch {
      // the product has told the user; the text stays
    }
  };

  const send = async (body: string, asText = false) => {
    const msg = body.trim();
    if (!msg && pending.length === 0 && !skill) return;
    // FTR.NAB.CHAT-0004 R1: without allowQueue a message waits for the answer, as before. A file still on its way
    // holds the message back: it would go without the attachment (design §6.5)
    if (cannotSend || props.readOnly) return;
    // R4: a command typed in full runs; an unknown one waits for «Send as text»
    if (!asText && !skill && props.commands && msg.startsWith("/")) {
      const [word, ...rest] = msg.slice(1).split(/\s+/);
      const cmd = props.commands.find((c) => c.kind === "command" && c.name === word);
      if (cmd) return runCommand(cmd.name, rest.join(" "));
      if (word && !msg.includes("\n")) {
        setUnknown("/" + word);
        return;
      }
    }
    try {
      await props.onSend(msg, pending.map((f) => f.id), voice.current, skill ?? undefined);
      clear();
    } catch {
      // the product has told the user; the text stays in the composer
    }
  };

  const pick = (c: ChatCommand) => {
    setActive(0);
    if (c.kind === "skill") {
      setSkill(c.name);
      setText("");
    } else if (c.takesText) {
      setText("/" + c.name + " ");
    } else {
      void runCommand(c.name, "");
    }
    fieldRef.current?.focus();
  };

  const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (paletteOpen && items.length > 0) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const d = e.key === "ArrowDown" ? 1 : -1;
        setActive((a) => (a + d + items.length) % items.length);
        return;
      }
      if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
        e.preventDefault();
        pick(items[Math.min(active, items.length - 1)]);
        return;
      }
    }
    if (paletteOpen && e.key === "Escape") {
      e.preventDefault();
      setPaletteClosed(true);
      return;
    }
    if (e.key === "Backspace" && skill && text === "") {
      setSkill(null); // design §3.1: Backspace in the empty field takes the skill off
      return;
    }
    // FTR.NAB.CHAT-0001 design §3.1: on a touch screen Enter is a new line, the message goes by its button
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !touchKeyboard()) {
      e.preventDefault();
      void send(text);
    }
  };

  // design §3.1: the field grows with its lines up to three, then scrolls (its max-height in CSS); a change of
  // its width (a turned phone, a resized panel) wraps the lines anew
  useLayoutEffect(() => {
    keepListEnd(listRef.current, () => fitField(fieldRef.current));
    const el = fieldRef.current;
    if (caretToEnd.current && el) {
      caretToEnd.current = false;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, [text]);

  // FTR.NAB.CMN-0005 tech §3.4: the product puts a text into the field («Ask the agent» on another screen); the user
  // finishes it and sends it. A new `seq` is a new draft; the draft of the mount is in the field already
  const onDraftTaken = props.onDraftTaken;
  const draftSeq = props.draft?.seq;
  const draftText = props.draft?.text;
  const draftTaken = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (draftSeq === undefined || draftText === undefined || draftSeq === draftTaken.current) return;
    draftTaken.current = draftSeq;
    if (draftSeq !== draftSeen.current) {
      draftSeen.current = draftSeq;
      caretToEnd.current = true;
      setText((x) => withDraft(x, draftText)); // oxlint-disable-line react/set-state-in-effect
    }
    onDraftTaken?.();
  }, [draftSeq, draftText, onDraftTaken]);
  useEffect(() => {
    const el = fieldRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth !== width) {
        width = el.clientWidth;
        keepListEnd(listRef.current, () => fitField(el));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [recorder.recording]);

  const attach = async (files: FileList | File[] | null) => {
    const onUpload = props.onUpload;
    if (!files?.length || !onUpload) return;
    const chosen = Array.from(files).filter((f) => {
      if (!props.upload || f.size <= props.upload.maxBytes) return true;
      toast({ kind: "error", title: t("chat.tooLarge"), text: f.name });
      return false;
    });
    // design §6.5: every chosen file stands at once, with the share of its own upload; the end of an upload puts the
    // id of the file in its place. The files of one choice go side by side, so the chips of the second do not wait
    await Promise.all(chosen.map(async (f) => {
      const key = ++uploadSeq.current;
      setUploads((x) => [...x, { key, fileName: f.name, progress: null }]);
      const report = (share: number) => setUploads((x) => x.map((u) => (u.key === key ? { ...u, progress: Math.min(1, Math.max(0, share)) } : u)));
      const a = await onUpload(f, report).catch(() => null);
      setUploads((x) => x.filter((u) => u.key !== key));
      if (a) setPending((x) => [...x, a]);
    }));
    if (fileRef.current) fileRef.current.value = "";
  };

  // design §6.5: files dropped on the chat are attached as the picker attaches them. The counter of dragenter and
  // dragleave keeps the hint from blinking as the pointer crosses the children of the chat.
  const canDrop = !!props.onUpload && !props.readOnly;
  const drags = useRef(0);
  const dragEnter = (e: DragEvent<HTMLElement>) => {
    if (!canDrop || !filesDragged(e)) return;
    e.preventDefault();
    drags.current += 1;
    setOver(true);
  };
  const dragOver = (e: DragEvent<HTMLElement>) => {
    if (!filesDragged(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = canDrop ? "copy" : "none";
  };
  const dragLeave = () => {
    if (!canDrop) return;
    drags.current = Math.max(0, drags.current - 1);
    if (drags.current === 0) setOver(false);
  };
  const drop = (e: DragEvent<HTMLElement>) => {
    if (!filesDragged(e)) return;
    // a file dropped on the chat never opens in the browser, even where the chat takes none
    e.preventDefault();
    drags.current = 0;
    setOver(false);
    if (canDrop) void attach(droppedFiles(e.dataTransfer));
  };

  // R20: the recognized text goes into the field; the user checks and sends it
  async function stopAndTranscribe(why: "stop" | "limit" = "stop") {
    if (live && recorder.mode === "pcm") {
      // FTR.NAB.CHAT-0007 R1, R2: the frames have gone; the product has the final text of the dictation
      await recorder.stop();
      const final = await props.onVoiceEnd?.(why).catch(() => null) ?? null;
      if (final) {
        voice.current = true;
        setText((x) => withDictation(x, final));
        fieldRef.current?.focus();
      }
      return;
    }
    const blob = await recorder.stop();
    // the browser gave no PCM: the product closes its stream, the recording goes the old way (R4)
    if (live) void props.onVoiceEnd?.("cancel").catch(() => undefined);
    if (!blob || !props.onTranscribe) return;
    await transcribe(blob, props.onTranscribe, {
      busy: setRecognizing,
      empty: () => toast({ kind: "error", title: t("chat.voice.notRecognized") }),
      // design §3.1: the recording stays until the toast is closed
      failed: (reason, retry) => toast({ kind: "error", title: reason ?? t("chat.voice.failed"), actions: [{ label: t("chat.voice.retry"), primary: true, onClick: retry }] }),
      text: (r) => {
        voice.current = true;
        setText((x) => withDictation(x, r));
        fieldRef.current?.focus();
      },
    });
  }

  // FTR.NAB.CHAT-0007 R2: «Cancel» and Escape drop the dictation and leave the draft as it was
  const cancelVoice = () => {
    if (live) void props.onVoiceEnd?.("cancel").catch(() => undefined);
    recorder.cancel();
  };
  const voiceKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && recorder.recording) {
      e.preventDefault();
      cancelVoice();
    }
  };

  const placeholder = skill ? t("chat.skillPlaceholder")
    : props.allowQueue && answer ? t("chat.queuePlaceholder")
      : (props.placeholder ?? t("chat.placeholder", { name: props.agentName }));
  // FTR.NAB.CHAT-0004 design §3 p. 1, 7: «Stop» while an answer is written and the field is empty; a text, a file or a
  // skill in the field turn it back into «Send»
  const showStop = props.onStop && answer && !text.trim() && pending.length === 0 && !skill;
  const stop = (id: string) => {
    setStopping(id);
    props.onStop?.(id).catch(() => setStopping(null));
  };
  const left = maxSeconds - recorder.seconds;
  // design §6.5: the field with nothing to send, a turn or a recording in the way, or a file still on its way
  const cannotSend = (!text.trim() && pending.length === 0 && !skill) || busy || (!!answer && !props.allowQueue) || recognizing || uploads.length > 0;
  return (
    <section className="nb-chat" aria-label={t("chat.title")}
      onDragEnter={dragEnter} onDragOver={dragOver} onDragLeave={dragLeave} onDrop={drop}>
      {props.header}
      <div className="msgs" ref={listRef} aria-live="polite">
        {props.hasOlder && props.onLoadOlder && (
          <button className="btn ghost sm" style={{ alignSelf: "center" }} disabled={props.loadingOlder} onClick={props.onLoadOlder}>
            {t("chat.loadOlder")}
          </button>
        )}
        {props.historyError && <div className="err-text">{props.historyError}</div>}
        {messages.length === 0 && !props.loading && !props.historyError && (props.empty ??
          <div className="empty"><div className="ic"><Icon name="spark" /></div><b>{t("chat.emptyTitle", { name: props.agentName })}</b>{props.emptyHint}</div>
        )}
        {messages.map((m) => <MessageView key={m.id} m={m} busy={busy} onRetry={props.onRetry && (() => props.onRetry?.(m.id))}
          loadAttachment={loadFile} loadPreview={loadPreview} onOpenAttachment={setViewing}
          queuePosition={m.queued ? queue.indexOf(m.id) + 1 : undefined}
          onCancelQueued={props.onCancelQueued && (() => void props.onCancelQueued?.(m.id).catch(() => {}))}
          stopping={stopping === m.id} />)}
        {props.onConfirm && (props.confirmations ?? []).map((c) => (
          <div className="confirm" key={c.id} role="group" aria-label={t("chat.confirm.title")}>
            <div className="h"><Icon name="alert" size={16} />{t("chat.confirm.title")}</div>
            <div>{t("chat.confirm.text", { action: c.summary })}</div>
            {c.preview !== undefined && <pre>{c.preview}</pre>}
            <div className="acts">
              {/* never tied to `busy`: the agent asks in the middle of its turn */}
              <button className="btn sm primary" onClick={() => props.onConfirm?.(c.id, true)}>{t("chat.confirm.approve")}</button>
              <button className="btn sm" onClick={() => props.onConfirm?.(c.id, false)}>{t("chat.confirm.reject")}</button>
            </div>
          </div>
        ))}
      </div>

      {props.readOnly ? (
        <div className="composer" style={{ justifyContent: "space-between", alignItems: "center" }}>{props.readOnly}</div>
      ) : (
        <div className="composer-wrap">
          {paletteOpen && <CommandPalette items={items} active={Math.min(active, Math.max(items.length - 1, 0))} onPick={pick} onHover={setActive} />}
          {props.aboveComposer}
          {pending.length + uploads.length > 0 && (
            <div className="pending-files">
              {pending.map((f) => (
                <span key={f.id} className="chip">
                  <Icon name="clip" size={12} />{f.fileName}
                  <button className="iconbtn" style={{ width: 18, height: 18 }} aria-label={t("remove")}
                    onClick={() => setPending((x) => x.filter((y) => y.id !== f.id))}><Icon name="x" size={12} /></button>
                </span>
              ))}
              {uploads.map((u) => <UploadChip key={u.key} fileName={u.fileName} progress={u.progress} />)}
            </div>
          )}
          {unknown && (
            <div className="cmd-unknown" role="status">
              {t("chat.unknownCommand", { name: unknown })}
              <button type="button" className="textbtn" onClick={() => void send(text, true)}>{t("chat.sendAsText")}</button>
            </div>
          )}
          <div className="composer">
            {props.onUpload && !recorder.recording && (
              <>
                <button className="iconbtn" aria-label={t("chat.attach")} disabled={uploads.length > 0} onClick={() => fileRef.current?.click()}><Icon name="clip" /></button>
                <input ref={fileRef} type="file" multiple hidden accept={props.upload?.accept} onChange={(e) => attach(e.target.files)} />
              </>
            )}
            {recorder.recording && live && recorder.mode === "pcm" ? (
              // FTR.NAB.CHAT-0007 design §3.2: the dictation shows the text of the utterance so far above
              // the bar of the recording; the field itself waits for the stop
              <div className="rec-live">
                <div className="dictation" aria-live="polite" aria-label={t("chat.voice.live")}>
                  {props.voiceText ? props.voiceText : <span className="ph">{t("chat.voice.listening")}</span>}
                </div>
                <div className={`recbar${left <= 15 ? " ending" : ""}`} role="status" aria-label={t("chat.voice.recordingNow")}>
                  <span className="dot live" aria-hidden="true" />
                  <span className="tm">{clock(recorder.seconds)} / {clock(maxSeconds)}</span>
                  <span className="lvl" aria-hidden="true"><i style={{ transform: `scaleX(${Math.max(0.04, recorder.level)})` }} /></span>
                  <button type="button" className="btn ghost sm" onClick={cancelVoice}>{t("cancel")}</button>
                  <button type="button" className="btn primary sm" onKeyDown={voiceKey} onClick={() => void stopAndTranscribe("stop")}>{t("chat.voice.done")}</button>
                </div>
              </div>
            ) : recorder.recording ? (
              <div className={`recbar${left <= 15 ? " ending" : ""}`} role="status" aria-label={t("chat.voice.recordingNow")}>
                <span className="dot" aria-hidden="true" />
                <span className="tm">{clock(recorder.seconds)} / {clock(maxSeconds)}</span>
                <span className="lvl" aria-hidden="true"><i style={{ transform: `scaleX(${Math.max(0.04, recorder.level)})` }} /></span>
                <button type="button" className="btn ghost sm" onClick={cancelVoice}>{t("cancel")}</button>
                <button type="button" className="btn primary sm" onKeyDown={voiceKey} onClick={() => void stopAndTranscribe("stop")}>{t("chat.voice.done")}</button>
              </div>
            ) : (
              <div className={`field${skill ? " with-skill" : ""}${recognizing ? " recognizing" : ""}`} aria-busy={recognizing || undefined}>
                {skill && (
                  <span className="chip skill-chip">
                    <Icon name="spark" size={12} />{skill}
                    <button className="iconbtn" style={{ width: 18, height: 18 }} aria-label={t("remove")} onClick={() => setSkill(null)}><Icon name="x" size={12} /></button>
                  </span>
                )}
                <textarea ref={fieldRef} rows={1} value={text} placeholder={recognizing ? t("chat.voice.recognizing") : placeholder} aria-label={placeholder}
                  disabled={recognizing} aria-expanded={paletteOpen} aria-autocomplete={props.commands ? "list" : undefined}
                  onChange={(e) => { setText(e.target.value); setPaletteClosed(false); setActive(0); setUnknown(null); }}
                  onKeyDown={keys} />
              </div>
            )}
            {props.context && !recorder.recording && <ContextMeter context={props.context} onCompact={props.onCompact} onReset={props.onReset} busy={turnRunning} queued={queue.length > 0} />}
            {props.onTranscribe && !recorder.recording && (
              <VoiceButton supported={recorder.supported} recognizing={recognizing} onStart={() => void recorder.start()} />
            )}
            {!recorder.recording && (showStop ? (
              <button className="iconbtn stopbtn" aria-label={t("chat.stopAnswer")} title={t("chat.stopAnswer")}
                disabled={stopping === answer.id} onClick={() => stop(answer.id)}><Icon name="stop" /></button>
            ) : props.onCancel && busy ? (
              <button className="iconbtn fill" aria-label={t("chat.stop")} onClick={props.onCancel}><Icon name="stop" /></button>
            ) : (
              <button className="iconbtn fill" aria-label={t("chat.send")} disabled={cannotSend} onClick={() => send(text)}>
                <Icon name="send" />
              </button>
            ))}
          </div>
          {recorder.error && <div className="err-text" style={{ padding: "0 12px 8px" }}>{t("chat.voice.micDenied")}</div>}
        </div>
      )}
      {/* design §6.5: the same action without the picker; a pointer-only hint — the attach button is its accessible path */}
      {over && (
        <div className="dropzone" aria-hidden="true">
          <div><Icon name="clip" size={22} /><span>{t("chat.dropFiles")}</span></div>
        </div>
      )}
      {viewing && loadFile && <AttachmentPreview a={viewing} load={loadFile} loadPreview={loadPreview} onClose={() => setViewing(null)} />}
    </section>
  );
}

/** A file in flight: the chip of the composer before the product has an id for the file
 *  (FTR.NAB.CMN-0005 design §6.5). `progress` is the share the product has reported, or null before the first. */
interface Uploading { key: number; fileName: string; progress: number | null }

/** The chip of a file that is still on its way: the name at once, the share the product has reported, or a wave
 *  until it reports the first one. */
export function UploadChip({ fileName, progress }: { fileName: string; progress: number | null }) {
  const t = useKitT();
  const pct = progress === null ? null : Math.min(100, Math.max(0, Math.round(progress * 100)));
  return (
    <span className={`chip uploading${pct === null ? " waiting" : ""}`}>
      <Icon name="clip" size={12} />{fileName}
      <span className="upbar" role="progressbar" aria-label={t("chat.uploading", { name: fileName })}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined}>
        <i style={pct === null ? undefined : { width: `${pct}%` }} />
      </span>
      {pct !== null && <span className="uppc">{pct}%</span>}
    </span>
  );
}

// design §3.1: while the server recognizes a recording the microphone gives way
// to a wave, so the user sees the voice is being processed
export function VoiceButton({ supported, recognizing, onStart }: { supported: boolean; recognizing: boolean; onStart: () => void }) {
  const t = useKitT();
  if (recognizing) {
    return (
      <span className="voicewait" role="status" aria-label={t("chat.voice.recognizing")} title={t("chat.voice.recognizing")}>
        <i /><i /><i /><i /><i />
      </span>
    );
  }
  return (
    <button className="iconbtn" disabled={!supported}
      aria-label={t("chat.voice.start")} title={supported ? t("chat.voice.start") : t("chat.voice.unsupported")}
      onClick={onStart}>
      <Icon name="mic" />
    </button>
  );
}

/** The files of a drop without the folders: a browser hands a dropped folder as a file named after it (design §6.5). */
function droppedFiles(dt: DataTransfer): File[] {
  const entries = Array.from(dt.items ?? [], (i) => i.webkitGetAsEntry?.() ?? null);
  return Array.from(dt.files).filter((_, i) => !entries[i]?.isDirectory);
}

/** The drag carries files (not a text, not a link of the page): only such a drag is a drop of attachments. */
function filesDragged(e: DragEvent<HTMLElement>) {
  return Array.from(e.dataTransfer?.types ?? []).includes("Files");
}

/** A touch screen without a mouse: its on-screen keyboard has no Shift+Enter, so Enter breaks the line. */
function touchKeyboard(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(hover: none) and (pointer: coarse)").matches;
}

/** A list scrolled to its end (within the rounding of a pixel). */
const atEnd = (list: HTMLElement) => list.scrollHeight - list.scrollTop - list.clientHeight < 2;

/** FTR.NAB.CHAT-0001 design §3.1: the list of messages gets lower as the field grows; a list read to its end stays at
 * its end, so the last message is not hidden under the field, and a list scrolled up stays where it is. */
function keepListEnd(list: HTMLElement | null, change: () => void) {
  const pinned = !!list && atEnd(list);
  change();
  if (list && pinned) list.scrollTop = list.scrollHeight;
}

/** FTR.NAB.CHAT-0001 design §3.1: sets the height of the field to its lines; the CSS bounds it to three. */
function fitField(el: HTMLTextAreaElement | null) {
  if (!el) return;
  // measured without a scrollbar: a scrollbar that takes room (Windows) would add to the height it is measured by
  el.style.overflowY = "hidden";
  el.style.height = "auto";
  const full = el.scrollHeight + el.offsetHeight - el.clientHeight;
  el.style.height = `${full}px`;
  // the bar appears only past three lines, where the CSS stops the field
  el.style.overflowY = el.offsetHeight < full ? "auto" : "hidden";
}

/** One function for as long as the product has a loader, whatever function it passes on each render:
 * thumbnails and the preview do not load again when the product renders. */
function useStableLoader<A, R>(load: ((a: A) => Promise<R>) | undefined): ((a: A) => Promise<R>) | undefined {
  const latest = useRef(load);
  useEffect(() => {
    latest.current = load;
  });
  const has = !!load;
  return useMemo(() => has
    ? (a: A) => latest.current ? latest.current(a) : Promise.reject(new Error("no loader"))
    : undefined, [has]);
}

/** The field with a draft of the product: the draft goes before what the user has written, once. */
export function withDraft(field: string, draft: string): string {
  if (!field.trim()) return draft;
  if (field.startsWith(draft)) return field;
  return draft + field.trimStart();
}
