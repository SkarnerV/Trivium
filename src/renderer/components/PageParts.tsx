import type {ReactNode} from 'react';
import type {AgentInfo} from '../../shared/acp-agents.ts';
import {logoUrl, providerLogo} from '../provider-logos.ts';
import {useStore} from '../store.ts';

/** The name of a Settings or Memory page, what it is for, and what can be done with all of it. */
export function PageHeader({
  mark,
  title,
  subtitle,
  actions,
}: {
  /** A picture of what the page is about, where it has one of its own. */
  mark?: ReactNode;
  title: string;
  subtitle: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start gap-4">
      {mark}
      <div className="flex min-w-64 flex-1 flex-col gap-1">
        <h2 className="m-0 text-xl font-semibold tracking-tight">{title}</h2>
        <p className="m-0 text-pretty wrap-anywhere text-ink-3">{subtitle}</p>
      </div>
      {actions && <div className="flex items-center gap-1.5">{actions}</div>}
    </header>
  );
}

/** A page in the list beside it, with a word or a number on the right when there is something to know about it. */
export function NavItem({
  icon,
  label,
  current,
  meta,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  current: boolean;
  meta?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`flex min-h-8.5 flex-none items-center gap-2.5 rounded-lg border-0 px-2.5 text-left ${
        current
          ? 'bg-surface font-medium text-ink'
          : 'bg-transparent text-secondary hover:bg-tab'
      }`}
      aria-current={current ? 'page' : undefined}
      onClick={onClick}
    >
      <span
        className={`grid flex-none place-items-center ${current ? 'text-accent-text' : 'text-muted'}`}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {meta}
    </button>
  );
}

const DOTS = {warn: 'bg-warn', error: 'bg-del'};

/** What a NavItem says on its right: a count or a word, with a dot when it needs attention. */
export function NavMeta({
  tone,
  title,
  children,
}: {
  tone?: keyof typeof DOTS;
  title?: string;
  children: ReactNode;
}) {
  return (
    <span
      className="flex items-center gap-1.5 text-sm font-normal text-muted"
      title={title}
    >
      {tone && (
        <span
          className={`size-1.5 rounded-full ${DOTS[tone]}`}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}

/** The provider's logo, or its initial when Trivium has no logo for it. */
export function ProviderTile({
  id,
  name,
  small,
}: {
  id: string;
  name: string;
  small?: boolean;
}) {
  const ink = useStore(s => s.palette.global.ink);
  const logo = providerLogo(id, name, ink);
  const size = small ? 'size-4' : 'size-5';
  return logo ? (
    <img className={`${size} flex-none`} src={logo} alt="" draggable={false} />
  ) : (
    <span
      className={`${size} flex-none text-center leading-none font-semibold text-ink-3`}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** An agent's logo, or its initial when it has none. */
export function AgentTile({
  agent: {logo, name},
  className,
}: {
  agent: Pick<AgentInfo, 'logo' | 'name'>;
  /** Its size. */
  className: string;
}) {
  const ink = useStore(s => s.palette.global.ink);
  return logo ? (
    <img
      className={`${className} flex-none`}
      src={logoUrl(logo, ink)}
      alt=""
      draggable={false}
    />
  ) : (
    <span
      className={`${className} grid flex-none place-items-center rounded-md bg-tab text-xs/none font-semibold text-ink-2`}
      aria-hidden="true"
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
