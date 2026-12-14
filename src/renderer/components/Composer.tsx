import {
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  isPermissionMode,
  PERMISSION_MODES,
  type PermissionModeId,
} from '../../shared/permissions.ts';
import {isWorkMode, WORK_MODES} from '../../shared/work-modes.ts';
import {OrchestrateIcon} from '../icons.tsx';
import type {
  ContextInfo,
  LineMention,
  PermissionSettings,
  SessionView,
} from '../../shared/protocol.ts';
import {tokens} from '../format.ts';
import {
  PaperclipIcon,
  PenIcon,
  QueueIcon,
  SendIcon,
  ShieldIcon,
  SteerIcon,
  StopIcon,
  TrashIcon,
} from '../icons.tsx';
import {
  attempt,
  deleteQueued,
  holdQueue,
  joinText,
  keepUnsent,
  placeDraft,
  type QueuedMessage,
  queueMessage,
  sendMessage,
  sendQueuedNow,
  setState,
  showPermissionMode,
  trivium,
  unqueueMessage,
  useStore,
} from '../store.ts';
import {AttachmentChips, MentionChips, useAttachments} from './Attachments.tsx';
import {withMentions} from '../select-area.ts';
import {CommandMenu, useCommandMenu} from './CommandMenu.tsx';
import {Dropdown, type DropdownOption} from './Dropdown.tsx';
import {ModelMenu} from './ModelSelect.tsx';
import {keyCombo, keyName} from '../platform.ts';
import {t} from '../i18n.tsx';

function ContextRing({context}: {context?: ContextInfo}) {
  const [open, setOpen] = useState(false);
  if (!context) return <div className="ctx" />;
  const used = context.tokens ?? context.systemTokens;
  const percent = Math.min(100, (used / context.window) * 100);
  const circumference = 2 * Math.PI * 15;
  const system = Math.min(context.systemTokens, used);
  const conversation = Math.max(0, used - system);
  const share = (value: number) => `${(value / context.window) * 100}%`;
  const label = t('Context used: {used} of {total} tokens', {
    used: tokens(used),
    total: tokens(context.window),
  });
  return (
    <div className="ctx">
      <button
        type="button"
        aria-label={label}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        <svg width="15" height="15" viewBox="0 0 36 36" aria-hidden="true">
          <circle
            cx="18"
            cy="18"
            r="15"
            fill="none"
            stroke="var(--ring-track)"
            strokeWidth="5"
          />
          <circle
            cx="18"
            cy="18"
            r="15"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="5"
            strokeDasharray={`${Math.max(1, (percent / 100) * circumference)} ${circumference}`}
            transform="rotate(-90 18 18)"
            strokeLinecap="round"
          />
        </svg>
      </button>
      {open && (
        <div className="ctx-card" role="tooltip">
          <span className="ctx-title">{t('Context')}</span>
          <div className="ctx-head">
            <span className="ctx-percent">{Math.round(percent)}%</span>
            <span className="ctx-total">
              {t('{used} of {total} tokens', {
                used: tokens(used),
                total: tokens(context.window),
              })}
            </span>
          </div>
          <div className="ctx-bar">
            <div className="ctx-fill">
              <span
                style={{width: share(system), background: 'var(--ctx-system)'}}
              />
              <span
                style={{
                  width: share(conversation),
                  background: 'var(--ctx-conversation)',
                }}
              />
            </div>
            {context.compactAt !== null && (
              <i
                className="ctx-limit"
                style={{left: `${context.compactAt}%`}}
              />
            )}
          </div>
          <div className="ctx-legend">
            <span
              className="swatch"
              style={{background: 'var(--ctx-system)'}}
            />
            <span>{t('System prompt and tools')}</span>
            <span className="num">~{tokens(system)}</span>
            <span
              className="swatch"
              style={{background: 'var(--ctx-conversation)'}}
            />
            <span>{t('Conversation')}</span>
            <span className="num">
              {context.tokens === null ? '?' : tokens(conversation)}
            </span>
          </div>
          <span className="ctx-note">
            {context.tokens === null
              ? t('Exact count arrives with the next response')
              : context.compactAt === null
                ? t('Automatic compaction is off')
                : t('Compacts automatically near {percent}%', {
                    percent: context.compactAt,
                  })}
          </span>
        </div>
      )}
    </div>
  );
}

function ModelPicker({view}: {view: SessionView}) {
  const change = async (key: string, level: string) => {
    const ok = await attempt(() =>
      trivium.setModel(view.path, key, level).then(() => true),
    );
    if (!ok) return;
    setState(s => {
      const current = s.views[view.path];
      return current
        ? {
            views: {
              ...s.views,
              [view.path]: {...current, model: key, thinkingLevel: level},
            },
          }
        : {};
    });
  };
  return (
    <ModelMenu
      value={view.model}
      level={view.thinkingLevel}
      onChange={(k, l) => void change(k, l)}
    />
  );
}

/** Code's permission mode. Every Code session shares it, running ones included, from their next tool call. */
function PermissionPicker({permissions}: {permissions: PermissionSettings}) {
  const options: DropdownOption[] = PERMISSION_MODES.map(entry => ({
    value: entry.id,
    label: t(entry.label),
  }));
  const change = async (level: PermissionModeId) => {
    if (await attempt(() => trivium.setSessionPermissions(level)))
      showPermissionMode(level);
  };
  return (
    <Dropdown
      label={t('Permission mode')}
      value={permissions.level}
      options={options}
      variant="ghost"
      icon={<ShieldIcon size={13} />}
      onChange={value => isPermissionMode(value) && void change(value)}
    />
  );
}

function WorkModePicker({view}: {view: SessionView}) {
  const defaultMode = useStore(
    s => s.settings?.apps.code.workMode ?? 'default',
  );
  const mode = t(
    WORK_MODES.find(entry => entry.id === defaultMode)?.label ?? 'Default',
  );
  return (
    <Dropdown
      label={t('Work mode')}
      value={view.workMode ?? 'default'}
      variant="ghost"
      icon={<OrchestrateIcon size={13} />}
      accent={view.workMode === 'orchestrator'}
      options={WORK_MODES.map(entry => ({
        value: entry.id,
        label: t(entry.label),
        description: t(entry.hint),
        group: t('Work mode'),
      }))}
      footnote={
        view.running
          ? t(
              'Applies from your next message. For this session. New sessions start in {mode}. Change that in Settings → Code.',
              {mode},
            )
          : t(
              'For this session. New sessions start in {mode}. Change that in Settings → Code.',
              {mode},
            )
      }
      onChange={value =>
        isWorkMode(value) &&
        void attempt(() => trivium.setWorkMode(view.path, value))
      }
    />
  );
}

function QueuedRow({
  view,
  message,
  held,
  onEdit,
}: {
  view: SessionView;
  message: QueuedMessage;
  held: boolean;
  onEdit: () => void;
}) {
  const files = message.attachments.map(item => item.name).join(', ');
  const {path, running} = view;
  const waits = held && !message.sending;
  return (
    <div className="tray-row">
      <QueueIcon />
      <span
        className={`kind ${waits ? 'held' : ''}`}
        title={
          waits
            ? t('Goes out after you send or queue another message')
            : undefined
        }
      >
        {t(message.sending ? 'Sending' : held ? 'Held' : 'Queued')}
      </span>
      <span
        className="text ellipsis"
        title={[message.text, files].filter(Boolean).join('\n')}
      >
        {message.text || files}
      </span>
      {message.text && message.attachments.length > 0 && (
        <span className="when" title={files}>
          <PaperclipIcon size={12} /> {message.attachments.length}
        </span>
      )}
      {!message.sending && (
        <>
          <button
            type="button"
            className="tray-btn"
            title={t(
              running
                ? 'Send into the running turn now'
                : view.compacting
                  ? 'Send first, once compacting is done'
                  : 'Send now',
            )}
            onClick={() => void sendQueuedNow(path, message.id)}
          >
            <SteerIcon />
            {t(running ? 'Steer' : view.compacting ? 'Send first' : 'Send')}
          </button>
          <button
            type="button"
            className="mini-btn"
            aria-label={t('Edit')}
            title={t('Edit')}
            onClick={onEdit}
          >
            <PenIcon size={13} />
          </button>
          <button
            type="button"
            className="mini-btn"
            aria-label={t('Delete queued message')}
            title={t('Delete')}
            onClick={() => deleteQueued(path, message.id)}
          >
            <TrashIcon size={13} />
          </button>
        </>
      )}
    </div>
  );
}

function Tray({
  view,
  onEdit,
}: {
  view: SessionView;
  onEdit: (message: QueuedMessage) => void;
}) {
  const queued = useStore(s => s.queued[view.path]) ?? [];
  const held = useStore(s => s.held[view.path]) ?? false;
  // What pi holds itself: steers waiting for the current tool to finish, and follow-ups an extension queued. Ones a
  // stopped run left over go into the next.
  const {steering, followUp} = view.queue;
  if (
    !view.compacting &&
    !steering.length &&
    !followUp.length &&
    !queued.length
  )
    return null;
  const row = (kind: 'steer' | 'queue', text: string, index: number) => (
    <div key={`${kind}-${index}`} className="tray-row">
      {kind === 'steer' ? <SteerIcon /> : <QueueIcon />}
      <span className={`kind ${kind === 'steer' ? 'steer' : ''}`}>
        {t(kind === 'steer' ? 'Steering' : 'Queued')}
      </span>
      <span className="text ellipsis" title={text}>
        {text}
      </span>
      <span className="when">
        {t(
          !view.running
            ? 'with your next message'
            : kind === 'steer'
              ? 'after this tool'
              : 'after this run',
        )}
      </span>
    </div>
  );
  return (
    <div className="tray" role="region" aria-label={t('Pending work')}>
      {view.compacting && (
        <div className="tray-row" role="status">
          <span className="text shimmer">
            {t('Compacting the conversation…')}
          </span>
        </div>
      )}
      {steering.map((text, index) => row('steer', text, index))}
      {followUp.map((text, index) => row('queue', text, index))}
      {queued.map(message => (
        <QueuedRow
          key={message.id}
          view={view}
          message={message}
          held={held}
          onEdit={() => onEdit(message)}
        />
      ))}
    </div>
  );
}

/** `focus`: the box takes the keyboard when it shows; in a split, only the focused pane's does. */
export function Composer({
  view,
  focus = true,
}: {
  view: SessionView;
  focus?: boolean;
}) {
  // Takes a draft left for this session, such as from "Open in Write" or an earlier message taken back to edit.
  const draft = useStore(s => s.drafts[view.path]);
  const [text, setText] = useState(() =>
    draft && !draft.place ? draft.text : '',
  );
  const [mentions, setMentions] = useState<LineMention[]>(() =>
    draft && !draft.place ? (draft.mentions ?? []) : [],
  );
  const ref = useRef<HTMLTextAreaElement>(null);
  const running = view.running;
  // Stopping a run also stops a compaction, including one started by /compact while nothing ran.
  const stoppable = running || view.compacting;
  const menu = useCommandMenu(view.path, text, setText);
  const unsent = useRef(text);
  unsent.current = text;
  const unsentMentions = useRef(mentions);
  useEffect(() => {
    unsentMentions.current = mentions;
  }, [mentions]);
  // Keeps an unsent message for when the user comes back to this session.
  const files = useAttachments(attachments => {
    const kept = unsentMentions.current;
    if (!unsent.current.trim() && !attachments.length && !kept.length) {
      return;
    }
    keepUnsent(view.path, {
      text: unsent.current,
      attachments,
      ...(kept.length ? {mentions: kept} : {}),
    });
  });
  useEffect(() => {
    if (!draft) return;
    if (draft.place) {
      // A draft offered from elsewhere, or a message that did not go out, must not cost the user what they have typed.
      setText(
        current => placeDraft({text: current, attachments: []}, draft).text,
      );
      files.restore(
        items => placeDraft({text: '', attachments: items}, draft).attachments,
      );
      setMentions(
        current =>
          placeDraft({text: '', attachments: [], mentions: current}, draft)
            .mentions ?? [],
      );
    } else {
      setText(draft.text);
      files.replace(draft.attachments);
      setMentions(draft.mentions ?? []);
    }
    // One that came back on its own leaves the keyboard where the user has it.
    if (draft.place !== 'before') ref.current?.focus();
    setState(s => {
      const {[view.path]: _, ...rest} = s.drafts;
      return {drafts: rest};
    });
  }, [draft]);
  const [dragging, setDragging] = useState(false);
  const models = useStore(s => s.models);
  const model = models.find(m => m.key === view.model);
  const imageWarning =
    model && !model.images && files.items.some(item => item.kind === 'image')
      ? t("{model} can't read images. Pick another model to send them.", {
          model: model.name,
        })
      : undefined;

  useLayoutEffect(() => {
    const area = ref.current;
    if (!area) return;
    area.style.height = 'auto';
    area.style.height = `${Math.min(area.scrollHeight, 240)}px`;
  }, [text]);

  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [view.path]);

  const send = async (mode: 'prompt' | 'steer') => {
    const message = withMentions(text.trim(), mentions);
    const attached = files.items;
    if (!message && !attached.length) return;
    setText('');
    setMentions([]);
    files.take();
    // A message written while the session is busy waits above the box for the run to end.
    if (mode === 'prompt' && stoppable) {
      queueMessage(view.path, {text: message, attachments: attached});
      return;
    }
    await sendMessage(view.path, message, mode, attached);
  };

  const stop = () => {
    // What the user queued so far waits for them instead of going out once the run stops.
    holdQueue(view.path);
    void attempt(() => trivium.abort(view.path));
  };

  /** Puts a queued message back in the box, in front of whatever is being written there. */
  const edit = (message: QueuedMessage) => {
    if (!unqueueMessage(view.path, message.id)) return;
    setText(current => joinText(message.text, current, '\n\n'));
    files.restore(items => [...message.attachments, ...items]);
    ref.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (menu.onKeyDown(event)) return;
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void send(running && event.altKey ? 'steer' : 'prompt');
    } else if (event.key === 'Escape' && stoppable) {
      event.preventDefault();
      stop();
    } else if (
      event.key === 'Backspace' &&
      mentions.length &&
      event.currentTarget.selectionStart === 0 &&
      event.currentTarget.selectionEnd === 0
    ) {
      // Backspace at the start of the box takes out the last mention, whole, as it would a character.
      event.preventDefault();
      setMentions(mentions.slice(0, -1));
    }
  };

  return (
    <div className="dock">
      <div className="dock-inner">
        <Tray view={view} onEdit={edit} />
        {menu.open && (
          <CommandMenu
            items={menu.items}
            active={menu.active}
            argsMode={menu.argsMode}
            onHover={menu.setActive}
            onChoose={item => {
              menu.choose(item);
              ref.current?.focus();
            }}
          />
        )}
        <div
          className={`composer${dragging ? ' dropping' : ''}`}
          onDragOver={event => {
            if (!event.dataTransfer.types.includes('Files')) return;
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={event => {
            if (!event.currentTarget.contains(event.relatedTarget as Node))
              setDragging(false);
          }}
          onDrop={event => {
            // A session dragged from the sidebar goes on to the split view.
            if (!event.dataTransfer.types.includes('Files')) return;
            event.preventDefault();
            setDragging(false);
            files.addFiles([...event.dataTransfer.files]);
          }}
        >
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
            warning={imageWarning}
            onRemove={files.remove}
          />
          <label style={{display: 'block'}}>
            <span className="sr-only">{t('Message')}</span>
            <textarea
              ref={ref}
              rows={1}
              value={text}
              placeholder={
                running
                  ? t(
                      'Queue a message for after this run, or {keys} to steer it',
                      {keys: keyCombo(['⌥', '↵'])},
                    )
                  : view.workMode === 'orchestrator'
                    ? t(
                        "Describe the task. The agent splits it if it's large, or type / for commands",
                      )
                    : t('Ask for the next change, or type / for commands')
              }
              onChange={event => setText(event.target.value)}
              onPaste={event => {
                const pasted = [...event.clipboardData.files];
                if (!pasted.length) return;
                event.preventDefault();
                files.addFiles(pasted);
              }}
              onKeyDown={onKeyDown}
            />
          </label>
          <div className="composer-bar">
            <button
              type="button"
              className="icon-btn attach-btn"
              aria-label={t('Attach files')}
              title={t('Attach files or images')}
              onClick={files.pick}
            >
              <PaperclipIcon />
            </button>
            {view.app === 'code' && !view.chat && (
              <WorkModePicker view={view} />
            )}
            {view.permissions && (
              <PermissionPicker permissions={view.permissions} />
            )}
            <ContextRing context={view.context} />
            <ModelPicker view={view} />
            {stoppable ? (
              <button
                type="button"
                className="round-btn"
                aria-label={t('Stop')}
                title={t('Stop ({key})', {key: keyName('esc')})}
                onClick={stop}
              >
                <StopIcon />
              </button>
            ) : (
              <button
                type="button"
                className="round-btn"
                aria-label={t('Send')}
                disabled={
                  !text.trim() && !files.items.length && !mentions.length
                }
                onClick={() => void send('prompt')}
              >
                <SendIcon />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
