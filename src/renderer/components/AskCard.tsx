import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import type {DialogAnswer, DialogRequest} from '../../shared/protocol.ts';
import {WarnIcon} from '../icons.tsx';
import {commandKey} from '../platform.ts';
import {attempt, openPreview, trivium, setState} from '../store.ts';
import {t} from '../i18n.tsx';

export function answer(id: string, value: DialogAnswer): void {
  setState(s => ({dialogs: s.dialogs.filter(d => d.id !== id)}));
  void attempt(() => trivium.answerDialog(id, value));
}

function Waiting() {
  return (
    <div className="ask-head">
      <strong className="shimmer">{t('Waiting for your answer')}</strong>
    </div>
  );
}

/** A question with answers to choose from: by number, with the arrows and Enter, or by clicking. */
function Choices({
  title,
  options,
  onPick,
  onCancel,
}: {
  title: string;
  options: string[];
  onPick: (index: number) => void;
  onCancel: () => void;
}) {
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div
      ref={ref}
      className="flex flex-col gap-3.5 outline-none"
      tabIndex={-1}
      onKeyDown={event => {
        const digit = Number(event.key);
        if (digit >= 1 && digit <= Math.min(9, options.length)) {
          onPick(digit - 1);
        } else if (event.key === 'ArrowDown') {
          setActive((active + 1) % options.length);
        } else if (event.key === 'ArrowUp') {
          setActive((active - 1 + options.length) % options.length);
        } else if (event.key === 'Enter') {
          onPick(active);
        } else if (event.key === 'Escape') {
          onCancel();
        } else {
          return;
        }
        event.preventDefault();
      }}
    >
      <Waiting />
      <p className="ask-q">{title}</p>
      <div className="options">
        {options.map((option, index) => (
          <button
            key={option}
            type="button"
            className={`option${index === active ? ' active' : ''}`}
            onMouseEnter={() => setActive(index)}
            onClick={() => onPick(index)}
          >
            <span
              className={index === active ? 'num text-(--on-accent)' : 'num'}
            >
              {index < 9 ? index + 1 : '·'}
            </span>
            <span className="option-label">{option}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function SelectCard({
  request,
}: {
  request: Extract<DialogRequest, {kind: 'select'}>;
}) {
  return (
    <div className="ask">
      <Choices
        title={request.title}
        options={request.options}
        onPick={index => answer(request.id, {value: request.options[index]})}
        onCancel={() => answer(request.id, {cancelled: true})}
      />
    </div>
  );
}

/**
 * Which of the boards on a canvas to build. The boards are in Preview, each with a button that answers this too; here
 * they can also be told by name, changed first, or left to the agent.
 */
function DesignCard({
  request,
}: {
  request: Extract<DialogRequest, {kind: 'design'}>;
}) {
  const [change, setChange] = useState('');
  const {boards} = request;
  const cancel = () => answer(request.id, {cancelled: true});
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (change.trim()) {
      answer(request.id, {change: change.trim()});
    }
  };
  return (
    <div className="ask">
      <Choices
        title={request.title}
        // With a single board there is nothing to leave to the agent.
        options={[
          ...boards.map(board => board.title),
          ...(boards.length > 1 ? [t('You pick')] : []),
        ]}
        onPick={index =>
          answer(
            request.id,
            index < boards.length
              ? {board: boards[index].file}
              : {youPick: true},
          )
        }
        onCancel={cancel}
      />
      <form className="ask-field" onSubmit={send}>
        <input
          type="text"
          value={change}
          aria-label={t('Ask for a change')}
          placeholder={t('Ask for a change')}
          onChange={event => setChange(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              cancel();
            }
          }}
        />
        <button type="submit" className="btn" disabled={!change.trim()}>
          {t('Send')}
        </button>
      </form>
      <button
        type="button"
        className="cursor-pointer self-start border-0 bg-transparent p-0 text-sm text-ink-3 hover:text-ink"
        onClick={() => void openPreview(request.sessionPath, request.canvas)}
      >
        {t('Show the canvas')}
      </button>
    </div>
  );
}

function ConfirmCard({
  request,
}: {
  request: Extract<DialogRequest, {kind: 'confirm'}>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div
      ref={ref}
      className="ask"
      tabIndex={-1}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          answer(request.id, {confirmed: false});
        } else if (event.key === 'Enter' && commandKey(event)) {
          answer(request.id, {confirmed: true});
        } else {
          return;
        }
        event.preventDefault();
      }}
    >
      <div className="ask-head">
        <span
          style={{
            width: 22,
            height: 22,
            display: 'grid',
            placeItems: 'center',
            borderRadius: 7,
            background: 'var(--warn-bg)',
            color: 'var(--warn)',
          }}
        >
          <WarnIcon />
        </span>
        <strong>{request.title}</strong>
      </div>
      {request.message && <p className="ask-msg">{request.message}</p>}
      <div className="btn-row">
        <button
          type="button"
          className="btn"
          onClick={() => answer(request.id, {confirmed: false})}
        >
          {t('Decline')}
        </button>
        <button
          type="button"
          className="btn primary text-(--on-accent)"
          onClick={() => answer(request.id, {confirmed: true})}
        >
          {t('Allow')}
        </button>
      </div>
    </div>
  );
}

function TextCard({
  request,
}: {
  request: Extract<DialogRequest, {kind: 'input' | 'editor'}>;
}) {
  const [value, setValue] = useState(
    request.kind === 'editor' ? (request.prefill ?? '') : '',
  );
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const submit = () => answer(request.id, {value});
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      answer(request.id, {cancelled: true});
    } else if (
      event.key === 'Enter' &&
      (commandKey(event) || request.kind === 'input')
    ) {
      submit();
    } else {
      return;
    }
    event.preventDefault();
  };
  return (
    <div className="ask">
      <Waiting />
      <label style={{display: 'flex', flexDirection: 'column', gap: 10}}>
        <span className="ask-q">{request.title}</span>
        <span className="ask-field">
          {request.kind === 'editor' ? (
            <textarea
              ref={ref}
              rows={8}
              value={value}
              onChange={e => setValue(e.target.value)}
              onKeyDown={onKeyDown}
            />
          ) : (
            <input
              ref={ref}
              type="text"
              value={value}
              placeholder={request.placeholder ?? t('Your answer')}
              onChange={e => setValue(e.target.value)}
              onKeyDown={onKeyDown}
            />
          )}
          <button
            type="button"
            className="btn primary text-(--on-accent)"
            style={{minHeight: 30}}
            onClick={submit}
          >
            {t('Answer')}
          </button>
        </span>
      </label>
    </div>
  );
}

export function AskCard({request}: {request: DialogRequest}) {
  if (request.kind === 'select') {
    return <SelectCard request={request} />;
  }
  if (request.kind === 'design') {
    return <DesignCard request={request} />;
  }
  if (request.kind === 'confirm') {
    return <ConfirmCard request={request} />;
  }
  return <TextCard request={request} />;
}
