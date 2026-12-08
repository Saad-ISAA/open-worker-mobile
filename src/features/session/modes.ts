import type { SelectableMode } from '@openworker-mobile/protocol';

/**
 * The permission modes the desktop composer offers, with its wording. Plan and Custom are
 * hidden there too; a session already in one keeps working and shows its name.
 */
export interface ModeOption {
  value: SelectableMode;
  label: string;
  description: string;
  /** Runs edits and commands without asking: confirm before switching. */
  caution?: boolean;
  /** Offered only when the server's auto_approve setting is on. */
  gated?: boolean;
}

export const MODE_OPTIONS: ModeOption[] = [
  { value: 'discuss', label: 'Discuss', description: 'Chat and explore — no edits or commands' },
  {
    value: 'interactive',
    label: 'Ask for approval',
    description: 'Ask before edits and commands',
  },
  {
    value: 'auto-approve',
    label: 'Auto-approve',
    description:
      "Let your session model classify actions and handle approvals, prompting you for anything it's unsure about",
    gated: true,
  },
  {
    value: 'bypass-approvals',
    label: 'Bypass approvals',
    description: 'No reviewer, fewer prompts, basic safety checks kept',
    caution: true,
  },
];

/** The server's name for a mode: "auto" is the legacy spelling of bypass-approvals. */
export function canonicalMode(mode: string | undefined): string | undefined {
  return mode === 'auto' ? 'bypass-approvals' : mode;
}

export function modeLabel(mode: string | undefined): string {
  const m = canonicalMode(mode);
  if (m === 'plan') return 'Plan';
  if (m === 'custom') return 'Custom';
  return MODE_OPTIONS.find((o) => o.value === m)?.label ?? m ?? '';
}

/** The options to show, given whether the server has auto-approve switched on. */
export function modeOptions(autoApprove: boolean): ModeOption[] {
  return MODE_OPTIONS.filter((o) => !o.gated || autoApprove);
}
