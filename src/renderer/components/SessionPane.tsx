import {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import type {
  AppId,
  AttachmentInfo,
  LimitNotice,
  Run,
  SessionView,
} from '../../shared/protocol.ts';
import {supervisorQuestions} from '../agents.ts';
import {baseName, duration} from '../format.ts';
import {
  BranchIcon,
  CheckIcon,
  Chevron,
  CloseIcon,
  CopyIcon,
  ExternalIcon,
  FileIcon,
  ImageIcon,
  PanelRightIcon,
  PaperclipIcon,
  PenIcon,
  ServerIcon,
} from '../icons.tsx';
import {
  attempt,
  closePane,
  editMessage,
  focusPane,
  followDocument,
  forkFrom,
  openPreview,
  openSubagent,
  refreshGit,
  setState,
  showPanelView,
  trivium,
  useStore,
} from '../store.ts';
import {PreviewOpener, PreviewSession} from '../preview.ts';
import {getLocale, t} from '../../shared/i18n.ts';
import {writingMs} from '../../shared/usage.ts';
import {AskCard} from './AskCard.tsx';
import {AttachmentChips, MentionChips, useAttachments} from './Attachments.tsx';
import {useMentionTarget} from './SelectionMention.tsx';
import {splitMentions, withMentions} from '../select-area.ts';
import {panelKind, panelOpen, workingDocument} from '../panels.ts';
import {Composer} from './Composer.tsx';
import {serviceCount, useServices, useSessionInfra} from './ServicesPanel.tsx';
import {LaunchButton} from './Launch.tsx';
import {ImageTile} from './ImageTile.tsx';
import {Markdown} from './Markdown.tsx';
import {Steps} from './Steps.tsx';
import {
  type SubagentOpener,
  SubagentNoticeLine,
  SubagentOpenerContext,
} from './Subagents.tsx';
import {SubagentDrawer} from './SubagentSession.tsx';
import {backgroundSubagents, SubagentsMenu} from './SubagentsMenu.tsx';
import {SummaryButton} from './SummaryCards.tsx';
import {AgentSession} from '../agent-context.ts';

/** "PDF", "TS file" or "Image": the extension says more than the word "file". */
function fileKind(name: string, kind: 'image' | 'file'): string {
  if (kind === 'image') {
    return t('Image');
  }
  const extension = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1];
  return extension
    ? t('{ext} file', {ext: extension.toUpperCase()})
    : t('File');
}

/** A usage limit or empty balance, said plainly, with the provider's own message a click away. */
function LimitCard({limit}: {limit: LimitNotice}) {
  return (
    <div className="run-error limit">
      <p>{limit.message}</p>
      <div className="limit-foot">
        {limit.link && (
          <a href={limit.link.url} target="_blank" rel="noreferrer">
            {limit.link.label}
            <ExternalIcon size={12} />
          </a>
        )}
        <details>
          <summary>{t("Provider's message")}</summary>
          <div className="limit-detail">{limit.detail}</div>
        </details>
      </div>
    </div>
  );
}

/**
 * Edits a sent message in place, its text and the files and images it carried, which can be taken out or added
 * to as in the message box. Nothing changes until it is sent: then the conversation starts over from this
 * message, with the files and images the edit has.
 */
function MessageEditor({
  path,
  run,
  initial,
  onCancel,
  onSend,
}: {
  path: string;
  run: number;
  initial: string;
  onCancel: () => void;
  onSend: (text: string, attachments: AttachmentInfo[]) => Promise<boolean>;
}) {
  // The lines the message mentioned show as chips again, as they did in the message box.
  const [split] = useState(() => splitMentions(initial));
  const [text, setText] = useState(split.message);
  const [mentions, setMentions] = useState(split.mentions);
  useMentionTarget(path, setMentions);
  const [sending, setSending] = useState(false);
  // Until the message's own attachments are stored again, the edit can't go: it would leave them out.
  const [loaded, setLoaded] = useState(false);
  const files = useAttachments();
  const {restore} = files;
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    let live = true;
    void attempt(() => trivium.messageAttachments(path, run)).then(list => {
      if (!live) {
        if (list?.length) {
          void trivium.dropAttachments(list.map(item => item.id));
        }
        return;
      }
      restore(list ?? []);
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [path, run, restore]);
  useLayoutEffect(() => {
    const area = ref.current;
    if (!area) {
      return;
    }
    area.style.height = 'auto';
    area.style.height = `${Math.min(area.scrollHeight, 320)}px`;
  }, [text]);
  useEffect(() => {
    const area = ref.current;
    area?.focus();
    area?.setSelectionRange(area.value.length, area.value.length);
  }, []);
  // The same text can go again: a retry, say after picking another model.
  const ready =
    !sending &&
    loaded &&
    !files.pending &&
    (text.trim().length > 0 || files.items.length > 0 || mentions.length > 0);
  const send = async () => {
    if (!ready) {
      return;
    }
    setSending(true);
    if (!(await onSend(withMentions(text.trim(), mentions), files.items))) {
      setSending(false);
    }
  };
  return (
    <div className="bubble-edit">
      <MentionChips
        items={mentions}
        onRemove={id => {
          setMentions(list => list.filter(each => each.id !== id));
          ref.current?.focus();
        }}
      />
      <AttachmentChips
        items={files.items}
        pending={files.pending}
        onRemove={files.remove}
      />
      <textarea
        ref={ref}
        rows={1}
        value={text}
        aria-label={t('Edit message')}
        onChange={event => setText(event.target.value)}
        onDragOver={event => {
          if (event.dataTransfer.types.includes('Files')) {
            event.preventDefault();
          }
        }}
        onDrop={event => {
          if (!event.dataTransfer.types.includes('Files')) {
            return;
          }
          event.preventDefault();
          files.addFiles([...event.dataTransfer.files]);
        }}
        onPaste={event => {
          const pasted = [...event.clipboardData.files];
          if (pasted.length) {
            event.preventDefault();
            files.addFiles(pasted);
          }
        }}
        onKeyDown={event => {
          if (
            event.key === 'Enter' &&
            !event.shiftKey &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            void send();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            onCancel();
          } else if (
            event.key === 'Backspace' &&
            mentions.length &&
            event.currentTarget.selectionStart === 0 &&
            event.currentTarget.selectionEnd === 0
          ) {
            // As in the message box, Backspace at the start takes out the last mention, whole.
            event.preventDefault();
            setMentions(mentions.slice(0, -1));
          }
        }}
      />
      <div className="bubble-edit-foot">
        <button
          type="button"
          className="icon-btn attach-btn"
          aria-label={t('Attach files')}
          title={t('Attach files or images')}
          onClick={files.pick}
        >
          <PaperclipIcon />
        </button>
        <span className="bubble-edit-hint">
          {t('Sending starts over from here. Files stay as they are.')}
        </span>
        <button type="button" className="btn ghost" onClick={onCancel}>
          {t('Cancel')}
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={!ready}
          onClick={() => void send()}
        >
          {t('Send')}
        </button>
      </div>
    </div>
  );
}

/** Copies the text, and shows a tick for a moment once it is on the clipboard. */
function CopyButton({text, label}: {text: string; label: string}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      className="prompt-action"
      aria-label={copied ? t('Copied') : label}
      title={t(copied ? 'Copied' : 'Copy')}
      onClick={() =>
        void attempt(() => trivium.copyText(text).then(() => true)).then(
          ok => ok && setCopied(true),
        )
      }
    >
      {copied ? (
        <CheckIcon size={14} width={1.75} />
      ) : (
        <CopyIcon size={14} width={1.75} />
      )}
    </button>
  );
}

function MessageActions({
  run,
  view,
  index,
  onEdit,
}: {
  run: Run;
  view: SessionView;
  index: number;
  onEdit: () => void;
}) {
  const text = run.prompt.trim();
  return (
    <div className="prompt-actions">
      {text && <CopyButton text={text} label={t('Copy message')} />}
      <button
        type="button"
        className="prompt-action"
        aria-label={t('Edit message')}
        title={t(
          view.running ? 'Stop the run to edit an earlier message' : 'Edit',
        )}
        disabled={view.running}
        onClick={onEdit}
      >
        <PenIcon size={14} width={1.75} />
      </button>
      <button
        type="button"
        className="prompt-action"
        aria-label={t('Fork from here')}
        title={t('Fork into a new session from here')}
        onClick={() => void forkFrom(view.path, index)}
      >
        <BranchIcon size={14} width={1.75} />
      </button>
    </div>
  );
}

function UserMessage({
  run,
  view,
  index,
}: {
  run: Run;
  view: SessionView;
  index: number;
}) {
  const [editing, setEditing] = useState(false);
  const text = run.prompt.trim();
  return (
    <div className={`prompt${editing ? ' editing' : ''}`}>
      {/* While editing, the editor shows the attachments to change. */}
      {run.attachments?.length && !editing ? (
        <div className="bubble-files">
          {run.attachments.map((file, i) =>
            file.id ? (
              <ImageTile
                key={i}
                image={{
                  id: file.id,
                  name: file.name,
                  mimeType: file.mimeType ?? 'image/png',
                  thumb: file.thumb,
                }}
              />
            ) : (
              <span key={i} className="bubble-file" title={file.name}>
                <span className="bubble-file-icon">
                  {file.kind === 'image' ? (
                    <ImageIcon size={15} />
                  ) : (
                    <FileIcon size={15} />
                  )}
                </span>
                <span className="bubble-file-text">
                  <span className="ellipsis">{file.name}</span>
                  <span className="bubble-file-kind">
                    {fileKind(file.name, file.kind)}
                  </span>
                </span>
              </span>
            ),
          )}
        </div>
      ) : null}
      {editing ? (
        <MessageEditor
          path={view.path}
          run={index}
          initial={text}
          onCancel={() => setEditing(false)}
          onSend={async (next, attachments) => {
            const sent = await editMessage(view.path, index, next, attachments);
            if (sent) {
              setEditing(false);
            }
            return sent;
          }}
        />
      ) : (
        <>
          {text && <div className="bubble">{text}</div>}
          <MessageActions
            run={run}
            view={view}
            index={index}
            onEdit={() => setEditing(true)}
          />
        </>
      )}
    </div>
  );
}

/** When the answer came, how long the run took, and how fast the answering reply was written. */
function ReplyStats({run}: {run: Run}) {
  const reply = run.reply;
  if (!reply) {
    return null;
  }
  const end =
    reply.durationMs === undefined ? run.endedAt : reply.at + reply.durationMs;
  const took =
    end !== undefined && run.startedAt !== undefined
      ? Math.max(end - run.startedAt, reply.durationMs ?? 0)
      : reply.durationMs;
  const writing = writingMs(reply.durationMs, reply.firstTokenMs);
  const speed =
    reply.output && writing !== undefined
      ? (reply.output * 1000) / writing
      : undefined;
  const when = new Date(end ?? reply.at);
  const today = when.toDateString() === new Date().toDateString();
  const clock = when.toLocaleTimeString(getLocale(), {
    hour: 'numeric',
    minute: '2-digit',
  });
  const parts = [
    today
      ? clock
      : `${when.toLocaleDateString(getLocale(), {month: 'short', day: 'numeric'})}, ${clock}`,
    took !== undefined && `${duration(took)}`,
    reply.firstTokenMs !== undefined &&
      t('first token {time}', {time: duration(reply.firstTokenMs)}),
    speed !== undefined &&
      `${speed < 10 ? speed.toFixed(1) : Math.round(speed)} tk/s`,
  ].filter(Boolean);
  return (
    <span
      className="reply-stats"
      title={
        took !== undefined
          ? t('Answered {when}, {time} after it was asked', {
              when: when.toLocaleString(getLocale()),
              time: duration(took),
            })
          : t('Answered {when}', {when: when.toLocaleString(getLocale())})
      }
    >
      {parts.join(' · ')}
    </span>
  );
}

/** A message in a session that can't be edited here, such as the task a subagent was given. */
function QuotedMessage({run, from}: {run: Run; from?: string}) {
  const text = run.prompt.trim();
  return (
    <div className="prompt quoted">
      {from && <span className="prompt-from">{from}</span>}
      {text && <div className="bubble">{text}</div>}
      {text && (
        <div className="prompt-actions">
          <CopyButton text={text} label={t('Copy message')} />
        </div>
      )}
    </div>
  );
}

/**
 * One run of a thread. Without a view it is read-only, as in a subagent's session: its message can't be
 * edited or forked from, and `from` says who sent it.
 */
export function RunBlock({
  run,
  live,
  view,
  index,
  from,
}: {
  run: Run;
  live: boolean;
  view?: SessionView;
  index: number;
  from?: string;
}) {
  // A subagent's own session (no view) counts its steps by tool, as its window and drawer do.
  return (
    <div className="run">
      {Boolean(run.prompt.trim() || run.attachments?.length) &&
        (view ? (
          <UserMessage run={run} view={view} index={index} />
        ) : (
          <QuotedMessage run={run} from={from} />
        ))}
      <div className="agent">
        {run.notice && (
          <SubagentNoticeLine
            notice={run.notice}
            question={
              run.notice.request &&
              supervisorQuestions(view?.runs ?? [run]).get(
                run.notice.request.id,
              )
            }
          />
        )}
        <Steps run={run} live={live} tally={!view} />
        {run.answer && (
          <div className="reply">
            <div className="answer">
              <Markdown text={run.answer} diagrams />
            </div>
            {/* Copied as the markdown it was written in; offered once the reply is finished. */}
            {!live && (
              <div className="reply-actions">
                <CopyButton
                  text={run.answer.trim()}
                  label={t('Copy response')}
                />
                <ReplyStats run={run} />
              </div>
            )}
          </div>
        )}
        {run.error &&
          run.status !== 'aborted' &&
          (run.limit ? (
            <LimitCard limit={run.limit} />
          ) : (
            <div className="run-error">{run.error}</div>
          ))}
      </div>
      {run.compacted && (
        <div
          className="compacted"
          role="separator"
          title={t(
            'The agent sees a summary of the conversation above from here on.',
          )}
        >
          <span>{t('Conversation compacted above')}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Keeps the thread pinned to the bottom while new output arrives, unless the user scrolled up. Opening
 * another session pins it again.
 */
export function useStickToBottom(path: string, dep: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const [away, setAway] = useState(false);
  useLayoutEffect(() => {
    pinned.current = true;
    setAway(false);
  }, [path]);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element && pinned.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [path, dep]);
  const onScroll = () => {
    const element = ref.current;
    if (!element) {
      return;
    }
    pinned.current =
      element.scrollHeight - element.scrollTop - element.clientHeight < 80;
    setAway(!pinned.current);
  };
  const toBottom = () => {
    const element = ref.current;
    if (!element) {
      return;
    }
    pinned.current = true;
    setAway(false);
    element.scrollTo({
      top: element.scrollHeight,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    });
  };
  return {ref, onScroll, away, toBottom};
}

/**
 * Keeps a Code session's git status current: read when the session shows and when the window regains focus,
 * after files may have changed outside Trivium. The main process sends it again after the agent's tool calls.
 */
function useGitStatus(view: SessionView, app: AppId) {
  const enabled = app === 'code' && !view.chat;
  useEffect(() => {
    if (!enabled) {
      return;
    }
    void refreshGit(view.path);
    const onFocus = () => void refreshGit(view.path);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [view.path, enabled]);
}

/** Keeps a Write session's panel on the document it is working on, from the moment it reads or writes one. */
function useWorkingDocument(view: SessionView, app: AppId): void {
  const noneOpen = useStore(s => !s.previews[view.path]?.files.length);
  const working =
    app === 'write' ? workingDocument(view.runs, noneOpen) : undefined;
  useEffect(() => {
    if (working) {
      followDocument(view.path, working);
    }
  }, [view.path, working]);
}

/**
 * Says the session has services running, and opens the panel on them. Not while the Launch button shows a launched
 * app running: it counts the rest itself.
 */
function ServicesButton({view, launch}: {view: SessionView; launch: boolean}) {
  const services = useServices(view.path);
  const infra = useSessionInfra(view.path);
  const showing = useStore(
    s => !s.changesHidden[view.path] && s.panelTab[view.path] === 'services',
  );
  const count = services.length + infra.length;
  if (!count || (launch && services.some(service => service.launch))) {
    return null;
  }
  const ports = services.flatMap(service =>
    service.ports.map(port => `:${port}`),
  );
  return (
    <button
      type="button"
      className="changes-toggle services-toggle"
      aria-pressed={showing}
      title={t(
        ports.length
          ? '{services} running on {ports}. Show them in the panel.'
          : '{services} running. Show them in the panel.',
        {
          services: serviceCount(count),
          ports: ports.join(', '),
        },
      )}
      onClick={() => showPanelView(view.path, 'services')}
    >
      <span className="service-dot" aria-hidden="true" />
      <ServerIcon size={14} />
      <span>{serviceCount(count)}</span>
    </button>
  );
}

/** Where a pane sits in a split view. */
export interface PaneSplit {
  /** The pane the keyboard, the sidebar and the side panel act on. */
  focused: boolean;
  /** Too narrow for both halves: the two sessions, left first, as tabs in this pane's header. */
  tabs?: readonly [SessionView, SessionView];
}

/** Switches between the halves of a split when only one fits. */
function SplitTabs({
  tabs,
  current,
}: {
  tabs: readonly [SessionView, SessionView];
  current: string;
}) {
  return (
    <div
      className="split-tabs"
      role="tablist"
      aria-label={t('Sessions in split view')}
    >
      {tabs.map(tab => (
        <button
          key={tab.path}
          type="button"
          role="tab"
          aria-selected={tab.path === current}
          title={tab.title}
          onClick={() => focusPane(tab.path)}
        >
          <span className="ellipsis">{tab.title}</span>
        </button>
      ))}
    </div>
  );
}

export function SessionPane({
  view,
  split,
}: {
  view: SessionView;
  split?: PaneSplit;
}) {
  const allDialogs = useStore(s => s.dialogs);
  const app = useStore(s => s.app);
  const open = useStore(s =>
    panelOpen(s.app, view, s.changesHidden[view.path]),
  );
  useGitStatus(view, app);
  useWorkingDocument(view, app);
  const dialogs = allDialogs.filter(d => d.sessionPath === view.path);
  const lastRun = view.runs.at(-1);
  // Research's panel has no Preview view.
  const preview = useMemo(
    () =>
      app !== 'research'
        ? (file: string) => void openPreview(view.path, file)
        : undefined,
    [app, view.path],
  );
  const scroll = useStickToBottom(
    view.path,
    `${view.runs.length}:${lastRun?.answer.length}:${lastRun?.steps.length}:${lastRun?.compacted}:${dialogs.length}`,
  );
  const subagent = useStore(s => s.subagentShown[view.path]);
  // Worktrees and the project folder are Code's, in a session with a project.
  const agents = view.app === 'code' && !view.chat;
  const background = useMemo(
    () => backgroundSubagents(view.runs, view.running),
    [view.runs, view.running],
  );
  const opener = useMemo<SubagentOpener>(
    () => ({
      current: subagent?.file,
      background,
      open: (target, newWindow) => openSubagent(view.path, target, newWindow),
    }),
    [view.path, subagent?.file, background],
  );
  return (
    <SubagentOpenerContext.Provider value={opener}>
      <main
        className={`pane${subagent ? ' has-subagent' : ''}`}
        data-session-path={view.path}
        aria-label={split ? view.title : undefined}
      >
        <header className="pane-head drag">
          {split?.tabs ? (
            <SplitTabs tabs={split.tabs} current={view.path} />
          ) : (
            <div className="crumb">
              <span className="project-name" title={view.cwd}>
                {view.chat ? t('Chats') : baseName(view.cwd)}
              </span>
              <span className="project-name">/</span>
              <h1 className="ellipsis">{view.title}</h1>
            </div>
          )}
          <SubagentsMenu runs={view.runs} running={view.running} />
          <ServicesButton view={view} launch={agents} />
          {agents && <LaunchButton view={view} />}
          {/* In Code the summary cards say what changed and open it in the panel; the other apps toggle theirs. */}
          {app === 'code' ? (
            <SummaryButton view={view} />
          ) : (
            <button
              type="button"
              className="changes-toggle"
              aria-pressed={open}
              title={t(open ? 'Hide panel' : 'Show panel')}
              onClick={() =>
                setState(s => ({
                  changesHidden: {...s.changesHidden, [view.path]: open},
                }))
              }
            >
              <PanelRightIcon size={15} />
              <span>
                {t(
                  {changes: 'Changes', note: 'Note', document: 'Document'}[
                    panelKind(app)
                  ],
                )}
              </span>
            </button>
          )}
          {split && (
            <button
              type="button"
              className="icon-btn pane-close"
              aria-label={t(
                split.tabs ? 'Close split view' : 'Close this pane',
              )}
              title={t(split.tabs ? 'Close split view' : 'Close this pane')}
              // With tabs, closing keeps the session showing.
              onClick={() =>
                closePane(
                  split.tabs?.find(tab => tab.path !== view.path)?.path ??
                    view.path,
                )
              }
            >
              <CloseIcon size={14} />
            </button>
          )}
        </header>
        <div className="thread-frame">
          <div className="scroller" ref={scroll.ref} onScroll={scroll.onScroll}>
            <div className="scroll-row">
              <div className="thread" data-select-area>
                <AgentSession.Provider value={agents ? view.path : undefined}>
                  <PreviewOpener.Provider value={preview}>
                    <PreviewSession.Provider value={preview && view.path}>
                      {view.runs.map((run, index) => (
                        <RunBlock
                          key={run.id}
                          run={run}
                          view={view}
                          index={index}
                          live={view.running && index === view.runs.length - 1}
                        />
                      ))}
                    </PreviewSession.Provider>
                  </PreviewOpener.Provider>
                </AgentSession.Provider>
                {dialogs.map(request => (
                  <AskCard key={request.id} request={request} />
                ))}
              </div>
            </div>
          </div>
          {scroll.away && (
            <button
              type="button"
              className="to-latest"
              onClick={scroll.toBottom}
              aria-label={t('Scroll to latest')}
              title={t('Scroll to latest')}
            >
              {/* While the agent works, the dots say there is more coming below. */}
              {view.running ? (
                <span className="to-latest-dots">
                  <span />
                  <span />
                  <span />
                </span>
              ) : (
                <Chevron open={false} down size={12} />
              )}
            </button>
          )}
        </div>
        <Composer key={view.path} view={view} focus={!split || split.focused} />
        {subagent && (
          <SubagentDrawer parent={view.path} target={subagent} app={app} />
        )}
      </main>
    </SubagentOpenerContext.Provider>
  );
}
