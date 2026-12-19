import React from 'react';
import type { ConnectionStatus } from '../multiplayer/client';

interface ServerStatusDotProps {
  status: ConnectionStatus;
  compact?: boolean;
  onClick?: () => void;
}

export const ServerStatusDot: React.FC<ServerStatusDotProps> = ({
  status,
  compact = false,
  onClick,
}) => {
  const isReady = status === 'connected';
  const label = isReady
    ? 'Online Ready'
    : status === 'connecting' || status === 'reconnecting'
      ? 'Connecting...'
      : 'Offline';

  return (
    <button
      type="button"
      onClick={onClick}
      tabIndex={-1}
      data-testid="server-status-dot"
      data-status={isReady ? 'connected' : 'disconnected'}
      aria-label={`Multiplayer server status: ${label}`}
      title={`Multiplayer Server: ${label}`}
      className={`pointer-events-auto inline-flex items-center gap-2 rounded-full border bg-[#0A1019]/88 px-2.5 py-1 text-[11px] font-semibold tracking-wide transition cursor-pointer ${
        isReady
          ? 'border-emerald-500/50 text-emerald-200 hover:bg-[#11221B]'
          : 'border-rose-500/55 text-rose-200 hover:bg-[#231116]'
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-2.5 w-2.5 rounded-full shrink-0 ${
          isReady
            ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
            : 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.9)]'
        }`}
      />
      {!compact && <span>{label}</span>}
    </button>
  );
};
