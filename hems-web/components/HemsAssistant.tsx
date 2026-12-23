"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { Bot, Check, ChevronRight, Loader2, MessageCircle, Send, Trash2, X } from "lucide-react";
import { createClient, readBrowserSession } from "@/lib/supabase/client";
import { useInventoryBranch } from "@/lib/inventoryBranch";
import { CALENDAR_EVENTS_EVENT } from "@/lib/calendarEvents";
import { ACTIVE_EQUIPMENT_LIST_EVENT, ACTIVE_EQUIPMENT_LIST_KEY, EQUIPMENT_LISTS_EVENT, EQUIPMENT_LIST_ITEMS_EVENT } from "@/lib/equipmentLists";
import type { AssistantMessage, AssistantProposal, AssistantReply, AssistantStock } from "@/lib/assistantTypes";
import styles from "./HemsAssistant.module.css";

type Saved = { kind: "event" | "draft"; id: string; title: string; href: string; message: string };
type ChatMessage = AssistantMessage & { id: string; proposals?: AssistantProposal[]; stock?: AssistantStock[] };
type ChatViewport = { height: number; width: number; bottom: number; right: number; keyboard: boolean };
export default function HemsAssistant() {
  const pathname = usePathname(), router = useRouter(), branch = useInventoryBranch();
  const [owner, setOwner] = useState(""), [open, setOpen] = useState(false), [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [enabled, setEnabled] = useState<boolean | null>(null), [online, setOnline] = useState(true);
  const [saved, setSaved] = useState<Record<string, Saved>>({}), [viewport, setViewport] = useState<ChatViewport | null>(null);
  const controller = useRef<AbortController | null>(null), identity = useRef(""), running = useRef(false);
  const authenticatedOwner = useRef("");
  const inputRef = useRef<HTMLTextAreaElement | null>(null), scrollRef = useRef<HTMLDivElement | null>(null), launcher = useRef<HTMLButtonElement | null>(null);
  const context = owner + ":" + branch;
  // An old account or branch response can never populate the next workspace.
  identity.current = context;
  useEffect(() => {
    let active = true, revision = 0;
    const client = createClient();
    const applyOwner = (next: string) => {
      if (!active || authenticatedOwner.current === next) return;
      authenticatedOwner.current = next;identity.current = "";controller.current?.abort();setOwner(next);
    };
    void readBrowserSession().then(({ data }) => { if (revision === 0) applyOwner(data.session?.user.id || ""); }).catch(() => {});
    const { data: { subscription } } = client.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => { revision++;applyOwner(session?.user.id || ""); });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    controller.current?.abort();controller.current = null;running.current = false;
    setMessages([]);setInput("");setOpen(false);setError("");setSaved({});setEnabled(null);setBusy(false);
    return () => controller.current?.abort();
  }, [context]);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();window.addEventListener("online", sync);window.addEventListener("offline", sync);
    return () => { window.removeEventListener("online", sync);window.removeEventListener("offline", sync); };
  }, []);
  useEffect(() => {
    if (!open || !owner || !branch) return;
    let active = true;const abort = new AbortController(), scope = context;
    void fetch("/api/assistant", { credentials: "same-origin", cache: "no-store", signal: abort.signal })
      .then(async response => { const value = await response.json();if (!response.ok) throw new Error(value.error || "Assistant unavailable.");return value; })
      .then(value => { if (active && identity.current === scope) {
        if (value.branch !== branch) { setEnabled(false);setError("The branch changed. Reload HEMS.");return; }
        setEnabled(value.enabled === true);setError("");
      } })
      .catch(reason => { if (active && !abort.signal.aborted) setError(reason.message || "Assistant unavailable."); });
    return () => { active = false;abort.abort(); };
  }, [open, owner, branch, context]);
  useEffect(() => {
    // Touch users open the keyboard explicitly; opening the chat stays compact.
    if (open && enabled && window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) inputRef.current?.focus({ preventScroll: true });
  }, [open, enabled]);
  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: viewport?.keyboard ? "auto" : "smooth" }); }, [messages, busy, saved, error, viewport?.height, viewport?.keyboard]);
  useEffect(() => {
    if (!open) return;
    const visual = window.visualViewport;
    let fullHeight = window.innerHeight, lastWidth = window.innerWidth;
    const sync = () => {
      if (window.innerWidth !== lastWidth) { fullHeight = window.innerHeight;lastWidth = window.innerWidth; }
      else fullHeight = Math.max(fullHeight, window.innerHeight);
      const height = visual?.height || window.innerHeight, width = visual?.width || window.innerWidth;
      const bottom = Math.max(0, window.innerHeight - height - (visual?.offsetTop || 0));
      const right = Math.max(0, window.innerWidth - width - (visual?.offsetLeft || 0));
      const touch = window.matchMedia?.("(pointer: coarse)").matches;
      const keyboard = (visual?.scale || 1) < 1.2 && (bottom > 120 || Boolean(touch && height < fullHeight - 120));
      const next = { height, width, bottom, right, keyboard };
      setViewport(current => current && Object.keys(next).every(key => current[key as keyof ChatViewport] === next[key as keyof ChatViewport]) ? current : next);
    };
    sync();visual?.addEventListener("resize", sync);visual?.addEventListener("scroll", sync);window.addEventListener("resize", sync);
    return () => { visual?.removeEventListener("resize", sync);visual?.removeEventListener("scroll", sync);window.removeEventListener("resize", sync);setViewport(null); };
  }, [open]);
  function close() { inputRef.current?.blur();setOpen(false);launcher.current?.focus({ preventScroll: true }); }
  async function post(body: Record<string, unknown>) {
    const abort = new AbortController();controller.current = abort;
    const response = await fetch("/api/assistant", { method: "POST", credentials: "same-origin", cache: "no-store",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, branch }), signal: abort.signal });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "The assistant could not respond.");
    return result;
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (running.current || !input.trim() || !online || enabled !== true) return;
    const text = input.trim(), scope = context;
    const next: ChatMessage[] = [...messages, { id: crypto.randomUUID(), role: "user", content: text }];
    setMessages(next);setInput("");setError("");setBusy(true);running.current = true;
    try {
      const result: AssistantReply = await post({ action: "chat", messages: next.slice(-12).map(({ role, content }) => ({ role, content })) });
      if (identity.current !== scope) return;
      setMessages(current => [...current, { id: crypto.randomUUID(), role: "assistant", content: result.text, proposals: result.proposals, stock: result.stock }]);
    } catch (reason) {
      if (identity.current === scope && !controller.current?.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not send. Retry online.");
    } finally { if (identity.current === scope) { running.current = false;setBusy(false); } }
  }
  async function confirm(proposal: AssistantProposal) {
    if (running.current || saved[proposal.token] || !online) return;
    const scope = context;setBusy(true);setError("");running.current = true;
    try {
      const result = await post({ action: "confirm", token: proposal.token });
      if (identity.current !== scope) return;
      const item = result.saved as Saved;setSaved(current => ({ ...current, [proposal.token]: item }));
      if (item.kind === "event") window.dispatchEvent(new Event(CALENDAR_EVENTS_EVENT));
      else {
        window.dispatchEvent(new CustomEvent(EQUIPMENT_LISTS_EVENT, { detail: { listId: item.id, status: "draft" } }));
        window.dispatchEvent(new CustomEvent(EQUIPMENT_LIST_ITEMS_EVENT, { detail: { listId: item.id } }));
      }
    } catch (reason) {
      if (identity.current === scope && !controller.current?.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not confirm. Retry this same preview.");
    } finally { if (identity.current === scope) { running.current = false;setBusy(false); } }
  }
  function openSaved(item: Saved) {
    if (item.kind === "draft") {
      try { localStorage.setItem(ACTIVE_EQUIPMENT_LIST_KEY, item.id); } catch {}
      window.dispatchEvent(new CustomEvent(ACTIVE_EQUIPMENT_LIST_EVENT, { detail: { listId: item.id } }));
    }
    close();router.push(item.href);router.refresh();
  }
  if (!owner || !branch || pathname === "/login") return null;
  const label = branch === "ksa" ? "KSA" : "UAE";
  return <div className={styles.assistant} data-assistant-open={open ? "true" : undefined} data-assistant-keyboard={viewport?.keyboard ? "true" : undefined}
    style={viewport ? { "--assistant-viewport-height": viewport.height + "px", "--assistant-viewport-width": viewport.width + "px",
      "--assistant-viewport-bottom": viewport.bottom + "px", "--assistant-viewport-right": viewport.right + "px" } as CSSProperties : undefined}>
    {open ? <section id="hems-assistant" className={styles.panel} role="dialog" aria-label={"EMS Assistant · " + label}
      onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation();close(); } }}>
      <header className={styles.heading}><Bot size={20}/><div><strong>EMS Assistant</strong><small>{branch === "ksa" ? "🇸🇦 KSA" : "🇦🇪 UAE"}</small></div>
        <button type="button" aria-label="New chat" title="New chat" disabled={busy} onClick={() => { setMessages([]);setSaved({});setError(""); }}><Trash2 size={16}/></button>
        <button type="button" aria-label="Close assistant" onClick={close}><X size={19}/></button>
      </header>
      <div className={styles.messages} ref={scrollRef} aria-live="polite" aria-relevant="additions">
        {!messages.length ? <div className={styles.welcome}><Bot size={28}/><strong>How can I help?</strong></div> : null}
        {enabled === false ? <p className={styles.notice} role="status">The assistant is not enabled yet. Your Admin can complete its setup.</p> : null}
        {messages.map(message => <div key={message.id} className={message.role === "user" ? styles.userMessage : styles.botMessage}>
          <p dir="auto">{message.content}</p>
          {message.proposals?.map(proposal => <div key={proposal.token} className={styles.preview}>
            <strong>{proposal.title}</strong><small>{label} · Preview</small>
            {proposal.details.map((detail, index) => <p key={index} dir="auto">{detail}</p>)}
            {proposal.lines.length ? <ul>{proposal.lines.map((line, index) => <li key={index}><span>{line.name}</span><b>{line.previousQuantity != null ? `${line.previousQuantity} → ` : ""}{line.quantity} {line.unit}</b></li>)}</ul> : null}
            {saved[proposal.token] ? <div className={styles.saved}><span><Check size={14}/>{saved[proposal.token].message}</span>
              <button type="button" onClick={() => openSaved(saved[proposal.token])}>Open {proposal.kind === "draft" ? saved[proposal.token].title : "calendar"}<ChevronRight size={14}/></button></div>
              : <button type="button" className={styles.create} disabled={busy || !online} onClick={() => void confirm(proposal)}>{proposal.operation === "update" ? "Save Draft changes" : `Create ${proposal.kind === "draft" ? "Draft" : "Event"}`}</button>}
          </div>)}
        </div>)}
        {busy ? <div className={styles.thinking} role="status"><Loader2 size={14} className="animate-spin"/>Working…</div> : null}
        {error ? <p className={styles.error} role="alert" dir="auto">{error}</p> : null}
        {!online ? <p className={styles.notice} role="status">Connect online to use the assistant.</p> : null}
      </div>
      <form className={styles.composer} onSubmit={event => void send(event)}>
        <textarea ref={inputRef} aria-label="Message EMS Assistant" placeholder="Ask about stock, events or drafts…" dir="auto" rows={1} maxLength={4000}
          value={input} disabled={!online || enabled !== true} onChange={event => setInput(event.target.value)}
          onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault();event.currentTarget.form?.requestSubmit(); } }}/>
        <button type="submit" aria-label="Send message" disabled={busy || !input.trim() || !online || enabled !== true}><Send size={18}/></button>
      </form>
    </section> : null}
    <button ref={launcher} type="button" className={styles.launcher} aria-label={open ? "Close EMS Assistant" : "Open EMS Assistant"}
      aria-expanded={open} aria-controls={open ? "hems-assistant" : undefined} onClick={() => open ? close() : setOpen(true)}>
      {open ? <X size={21}/> : <MessageCircle size={23}/>}
    </button>
  </div>;
}
