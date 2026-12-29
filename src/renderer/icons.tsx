import type {ReactNode} from 'react';
import {appIconFilename} from '../shared/branding.ts';

function Svg({
  size = 16,
  width = 2,
  children,
}: {
  size?: number;
  width?: number;
  children: ReactNode;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

type IconProps = {size?: number; width?: number};

export const OrchestrateIcon = (props: IconProps) => (
  <Svg {...props}>
    <circle cx="12" cy="4" r="2" />
    <path d="M12 6v5M4 16v-5h16v5M12 11v5" />
    <circle cx="4" cy="19" r="2" />
    <circle cx="12" cy="19" r="2" />
    <circle cx="20" cy="19" r="2" />
  </Svg>
);

export const TriviumIcon = ({size = 28}: {size?: number}) => (
  <img
    src={appIconFilename()}
    width={size}
    height={size}
    alt=""
    draggable={false}
  />
);

export const CodeIcon = (p: IconProps) => (
  <Svg width={2.4} {...p}>
    <path d="m8 7-5 5 5 5" />
    <path d="m16 7 5 5-5 5" />
  </Svg>
);
export const PaletteIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2 0-1.5 1-2 2-2h2a3 3 0 0 0 3-3c0-6-4-11-9-11z" />
    <path d="M7.5 12h.01M10 7.5h.01M15 7.5h.01" />
  </Svg>
);
export const SearchIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </Svg>
);
export const PenIcon = (p: IconProps) => (
  <Svg width={2.4} {...p}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
  </Svg>
);
export const ComposeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z" />
  </Svg>
);
export const BranchIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 3v12.5" />
    <circle cx="18" cy="6" r="2.5" />
    <circle cx="6" cy="18" r="2.5" />
    <path d="M18 8.5a9.5 9.5 0 0 1-9.5 9.5" />
  </Svg>
);
export const HistoryIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
    <path d="M12 7v5l3 2" />
  </Svg>
);
export const ChatIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12z" />
  </Svg>
);
export const PlusIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </Svg>
);
export const PanelIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <path d="M9 4v16" />
  </Svg>
);
export const SplitIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <path d="M12 4v16" />
  </Svg>
);
export const PanelRightIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <path d="M15 4v16" />
  </Svg>
);
export const PlugIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 22v-5" />
    <path d="M9 8V2" />
    <path d="M15 8V2" />
    <path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z" />
  </Svg>
);
export const GearIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </Svg>
);
export const CloseIcon = (p: IconProps) => (
  <Svg width={2.4} {...p}>
    <path d="M6 6l12 12" />
    <path d="M18 6 6 18" />
  </Svg>
);
export const MinusIcon = (p: IconProps) => (
  <Svg size={13} {...p}>
    <path d="M5 12h14" />
  </Svg>
);
export const MaximizeIcon = (p: IconProps) => (
  <Svg size={12} {...p}>
    <rect x="5" y="5" width="14" height="14" rx="1.5" />
  </Svg>
);
export const ArchiveIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2" y="3" width="20" height="5" rx="1" />
    <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" />
    <path d="M10 12h4" />
  </Svg>
);
export const RestoreIcon = (p: IconProps) => (
  <Svg size={12} {...p}>
    <rect x="4.5" y="8" width="11.5" height="11.5" rx="1.5" />
    <path d="M8 4.5h9.5A2 2 0 0 1 19.5 6.5V16" />
  </Svg>
);
export const Chevron = ({
  open,
  size = 12,
  down = false,
}: {
  open: boolean;
  size?: number;
  down?: boolean;
}) => (
  <Svg size={size} width={2.4}>
    <path
      d={
        open
          ? down
            ? 'm6 15 6-6 6 6'
            : 'm6 9 6 6 6-6'
          : down
            ? 'm6 9 6 6 6-6'
            : 'm9 6 6 6-6 6'
      }
    />
  </Svg>
);
export const TrashIcon = (p: IconProps) => (
  <Svg size={13} {...p}>
    <path d="M4 7h16" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
    <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
    <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
  </Svg>
);
export const SlidersIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <path d="M4 6h10" />
    <path d="M18 6h2" />
    <circle cx="16" cy="6" r="2" />
    <path d="M4 12h3" />
    <path d="M11 12h9" />
    <circle cx="9" cy="12" r="2" />
    <path d="M4 18h10" />
    <path d="M18 18h2" />
    <circle cx="16" cy="18" r="2" />
  </Svg>
);
export const KeyIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <circle cx="8" cy="15" r="4" />
    <path d="m10.8 12.2 8.2-8.2" />
    <path d="m16 7 3 3" />
    <path d="m14 9 2 2" />
  </Svg>
);
export const KeyboardIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
    <path d="M6.5 10h.01" />
    <path d="M10.5 10h.01" />
    <path d="M14.5 10h.01" />
    <path d="M18 10h.01" />
    <path d="M8 14h8" />
  </Svg>
);
export const InfoIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5" />
    <path d="M12 8h.01" />
  </Svg>
);
export const ChartIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <path d="M4 20h16" />
    <path d="M7 16v-5" />
    <path d="M12 16V6" />
    <path d="M17 16v-8" />
  </Svg>
);
export const GaugeIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <path d="M3.34 19a10 10 0 1 1 17.32 0" />
    <path d="m12 14 4-4" />
  </Svg>
);
export const AlertIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v5" />
    <path d="M12 16h.01" />
  </Svg>
);
export const CheckIcon = (p: IconProps) => (
  <Svg width={2.4} size={12} {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Svg>
);
export const DownloadIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <path d="M12 4v11" />
    <path d="m7 10 5 5 5-5" />
    <path d="M5 20h14" />
  </Svg>
);
export const UploadIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <path d="M12 15V4" />
    <path d="m7 9 5-5 5 5" />
    <path d="M5 20h14" />
  </Svg>
);
export const CopyIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V6a2 2 0 0 1 2-2h9" />
  </Svg>
);
export const ExpandIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <path d="M15 4h5v5" />
    <path d="M9 20H4v-5" />
    <path d="M20 4l-6 6" />
    <path d="M4 20l6-6" />
  </Svg>
);
/** Four corners: fit the picture to its frame. */
export const FitIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <path d="M4 9V5a1 1 0 0 1 1-1h4" />
    <path d="M15 4h4a1 1 0 0 1 1 1v4" />
    <path d="M20 15v4a1 1 0 0 1-1 1h-4" />
    <path d="M9 20H5a1 1 0 0 1-1-1v-4" />
  </Svg>
);
export const PaperclipIcon = (p: IconProps) => (
  <Svg size={16} {...p}>
    <path d="m21 11.5-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9" />
  </Svg>
);
export const ImageIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <circle cx="9" cy="10" r="1.6" />
    <path d="m21 16-5-5-9 9" />
  </Svg>
);
export const FileIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5" />
  </Svg>
);
export const EyeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </Svg>
);
export const EyeOffIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 3l18 18" />
    <path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
  </Svg>
);
export const LockIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </Svg>
);
export const MoreIcon = (p: IconProps) => (
  <Svg width={2.6} {...p}>
    <path d="M5 12h.01M12 12h.01M19 12h.01" />
  </Svg>
);
/** The panel's views: two rows, each a dot and a line. */
export const ViewsIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="5.5" cy="7" r="2" />
    <circle cx="5.5" cy="17" r="2" />
    <path d="M11 7h9M11 17h9" />
  </Svg>
);
const CLOUD =
  'M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10.5a3.5 3.5 0 0 1-.5 7.5';
export const CloudUpIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d={CLOUD} />
    <path d="M12 21v-8m-3 3 3-3 3 3" />
  </Svg>
);
export const CloudDownIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d={CLOUD} />
    <path d="M12 13v8m-3-3 3 3 3-3" />
  </Svg>
);
export const CloudOffIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d={CLOUD} />
    <path d="m3 3 18 18" />
  </Svg>
);
export const BookIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3z" />
    <path d="M21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z" />
  </Svg>
);
export const BotIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="4" y="8" width="16" height="12" rx="3" />
    <path d="M12 4v4M9 13.5h.01M15 13.5h.01" />
  </Svg>
);
/** Back up to the session a subagent works for. */
export const ParentIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M18 18 6 6" />
    <path d="M6 15V6h9" />
  </Svg>
);
export const BackIcon = (p: IconProps) => (
  <Svg size={14} width={2.2} {...p}>
    <path d="m15 18-6-6 6-6" />
  </Svg>
);
export const ForwardIcon = (p: IconProps) => (
  <Svg size={14} width={2.2} {...p}>
    <path d="m9 18 6-6-6-6" />
  </Svg>
);
export const BrowserIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M3 9h18" />
    <path d="M7 6.5h.01" />
    <path d="M10 6.5h.01" />
  </Svg>
);
export const ReturnIcon = (p: IconProps) => (
  <Svg width={2} size={14} {...p}>
    <path d="m9 14-4-4 4-4" />
    <path d="M5 10h11a4 4 0 1 1 0 8h-1" />
  </Svg>
);
export const SteerIcon = (p: IconProps) => (
  <Svg width={2.2} size={13} {...p}>
    <path d="M4 6h10a5 5 0 0 1 0 10H8" />
    <path d="m11 19-3-3 3-3" />
  </Svg>
);
export const QueueIcon = (p: IconProps) => (
  <Svg width={2.2} size={13} {...p}>
    <path d="M4 7h16" />
    <path d="M4 12h16" />
    <path d="M4 17h10" />
  </Svg>
);
export const FolderIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </Svg>
);
export const FolderOpenIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 18V6a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v2" />
    <path d="M3 18l2.4-6.6A2 2 0 0 1 7.3 10H21a1 1 0 0 1 .95 1.3l-2 6.3A2 2 0 0 1 18 19H4a1 1 0 0 1-1-1z" />
  </Svg>
);
export const PinIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 17v5" />
    <path d="M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V17h14v-1.8a2 2 0 0 0-1.1-1.8l-1.8-.9a2 2 0 0 1-1.1-1.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
  </Svg>
);
export const PinOffIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 17v5" />
    <path d="M15 9.3V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H7.9" />
    <path d="M2 2l20 20" />
    <path d="M9 9v1.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V17h12" />
  </Svg>
);
export const WarnIcon = (p: IconProps) => (
  <Svg width={2.4} size={12} {...p}>
    <path d="M12 3 2 21h20z" />
    <path d="M12 10v5" />
    <path d="M12 18h.01" />
  </Svg>
);
export const ExternalIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <path d="M14 4h6v6" />
    <path d="M20 4 10 14" />
    <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </Svg>
);
export const ServerIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="4" width="18" height="7" rx="2" />
    <rect x="3" y="13" width="18" height="7" rx="2" />
    <path d="M7 7.5h.01" />
    <path d="M7 16.5h.01" />
  </Svg>
);
export const TerminalIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="m7 9 3 3-3 3" />
    <path d="M13 15h4" />
  </Svg>
);
export const PlayIcon = ({size = 12}: {size?: number}) => (
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
    <path
      d="M4.5 3.3v9.4c0 .7.8 1.1 1.3.7l7.2-4.7c.5-.3.5-1.1 0-1.4L5.8 2.6c-.5-.4-1.3 0-1.3.7z"
      fill="currentColor"
    />
  </svg>
);
export const SwapIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 20V4" />
    <path d="m4 8 4-4 4 4" />
    <path d="M16 4v16" />
    <path d="m12 16 4 4 4-4" />
  </Svg>
);
export const ReloadIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 12a8 8 0 1 1-2.34-5.66" />
    <path d="M20 4v4h-4" />
  </Svg>
);
export const DatabaseIcon = (p: IconProps) => (
  <Svg {...p}>
    <ellipse cx="12" cy="5" rx="8" ry="3" />
    <path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" />
    <path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
  </Svg>
);
export const SendIcon = () => (
  <Svg size={14} width={2.6}>
    <path d="M12 19V5" />
    <path d="m5 12 7-7 7 7" />
  </Svg>
);
export const StopIcon = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
    <rect width="10" height="10" rx="2" fill="currentColor" />
  </svg>
);

export const MemoryIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z" />
    <path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z" />
    <path d="M12 5v13" />
  </Svg>
);
export const GlobeIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18" />
    <path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18" />
  </Svg>
);
export const CalendarIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="4" y="5" width="16" height="16" rx="2" />
    <path d="M16 3v4M8 3v4M4 11h16" />
  </Svg>
);
export const UndoIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <path d="M4 8v5h5" />
    <path d="M20 17a8 8 0 0 0-14-5.3L4 13" />
  </Svg>
);
export const SparkleIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
    <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
  </Svg>
);
export const TargetIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
    <circle cx="12" cy="12" r="1" />
  </Svg>
);
export const ShieldIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <path d="M12 21s7-3.5 7-9V6l-7-3-7 3v6c0 5.5 7 9 7 9z" />
  </Svg>
);
export const ToTopIcon = (p: IconProps) => (
  <Svg size={14} {...p}>
    <path d="M5 4h14" />
    <path d="M12 20V9" />
    <path d="m7 13 5-5 5 5" />
  </Svg>
);
