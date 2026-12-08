/**
 * Tool calls as plain-English one-liners, like the desktop's transcript ("Ran date",
 * "Read report.md"). The stream carries only name, args and result, so the sentence is
 * built here from per-tool templates. `run_shell` prefers the model's own `description`.
 * Ported from the desktop's humanize.ts so both apps word a step the same way.
 */

/**
 * Shows control characters, bidi overrides and invisible format characters as \uXXXX, so
 * text from the model or a tool cannot read differently on screen from what it is. Unicode
 * tag characters and supplementary variation selectors are included because they can carry
 * hidden text. The ordinary emoji variation selectors (U+FE00\u2013FE0F) are left alone.
 */
export function visibleText(s: string): string {
  return s.replace(
    /[\u0000-\u0008\u000b-\u001f\u007f\u00ad\u061c\u115f\u1160\u180e\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\u2066-\u2069\u3164\ufeff\ufff9-\ufffb\u{e0000}-\u{e007f}\u{e0100}-\u{e01ef}]/gu,
    (c) => {
      const cp = c.codePointAt(0) ?? 0;
      return cp > 0xffff ? `\\u{${cp.toString(16)}}` : `\\u${cp.toString(16).padStart(4, '0')}`;
    },
  );
}

/** A sentence in three parts, so the object can stand out: "Read " + report.md + "". */
export interface HumanLine {
  pre: string;
  obj?: string;
  post?: string;
}

const trunc = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const baseName = (p: string) => p.replace(/\/+$/, '').split('/').pop() || p;
const quoted = (s: string, n: number) => `“${trunc(s, n)}”`;

/** `key=value` pairs on one line, for tools with no template. */
export function shortArgs(args: unknown): string {
  if (!args || typeof args !== 'object') return '';
  return Object.entries(args as Record<string, unknown>)
    .map(([k, v]) => {
      let s = typeof v === 'string' ? v : JSON.stringify(v);
      if (s.length > 96) s = `${s.slice(0, 95)}...`;
      return `${k}=${s.replace(/\n/g, ' ')}`;
    })
    .join('  ');
}

function messageTarget(target: string): { platform: string; tail: string } {
  const [platform, ...rest] = target.split(':');
  const chat = rest[0] || '';
  const tail = chat.includes('/') ? chat.split('/').pop() || chat : chat;
  const names: Record<string, string> = { slack: 'Slack', telegram: 'Telegram' };
  return { platform: names[platform] || platform, tail };
}

export function humanizeTool(name: string, args: unknown): HumanLine {
  const a = (args && typeof args === 'object' ? args : {}) as Record<string, unknown>;
  const str = (k: string, fallback = '') => (a[k] == null ? fallback : String(a[k]));
  switch (name) {
    case 'run_shell': {
      const desc = typeof a.description === 'string' ? a.description.trim() : '';
      return {
        pre: a.run_in_background ? 'Started in the background: ' : 'Ran ',
        obj: trunc(str('command'), 60),
        ...(desc ? { post: ` — ${desc.charAt(0).toLowerCase()}${desc.slice(1)}` } : {}),
      };
    }
    case 'shell_task_output':
      return { pre: 'Checked on a background command' };
    case 'shell_task_kill':
      return { pre: 'Stopped a background command' };
    case 'read_file':
      return { pre: 'Read ', obj: baseName(str('path', 'a file')) };
    case 'write_file':
      return { pre: 'Wrote ', obj: baseName(str('path', 'a file')) };
    case 'replace_in_file':
    case 'apply_patch':
    case 'apply_unified_diff':
      return { pre: 'Edited ', obj: a.path ? baseName(str('path')) : 'files' };
    case 'grep':
      return { pre: 'Searched the code for ', obj: quoted(str('pattern'), 40) };
    case 'git_log':
      return { pre: 'Looked through recent git history' };
    case 'todo_write': {
      const items = Array.isArray(a.todos) ? a.todos : Array.isArray(a.items) ? a.items : [];
      if (items.length === 1) {
        const it = (items[0] || {}) as Record<string, unknown>;
        const status = String(it.status || '').replace(/_/g, ' ');
        return {
          pre: 'Updated the plan — ',
          obj: quoted(String(it.content ?? ''), 70),
          ...(status ? { post: ` → ${status}` } : {}),
        };
      }
      return { pre: `Updated the plan — ${items.length} items` };
    }
    case 'send_message': {
      const { platform, tail } = messageTarget(str('target'));
      if (!tail) return { pre: 'Sent a message' };
      return { pre: `Sent a ${platform} message to `, obj: tail };
    }
    case 'web_search':
      return { pre: 'Searched the web — ', obj: quoted(str('query'), 60) };
    case 'web_fetch': {
      let host = str('url');
      try {
        host = new URL(host).host || host;
      } catch {
        // keep the raw text
      }
      return { pre: 'Read a web page — ', obj: trunc(host, 50) };
    }
    case 'explore':
      return {
        pre: 'Sent a sub-agent to explore — ',
        obj: quoted(str('task') || str('prompt'), 60),
      };
    case 'load_skill':
      return { pre: 'Used skill: ', obj: str('name') };
    case 'ask_user':
      return { pre: 'Asked you a question' };
    case 'propose_plan':
      return { pre: 'Proposed a plan' };
    case 'request_directory':
      return { pre: 'Asked for folder access — ', obj: str('path') };
    default: {
      const rest = trunc(shortArgs(a), 80);
      return { pre: `Used ${name}`, ...(rest ? { post: ` — ${rest}` } : {}) };
    }
  }
}

/** A refused skill load must not read as a success. */
export function humanizeStep(name: string, args: unknown, preview?: string): HumanLine {
  if (name === 'load_skill' && preview?.includes('"error"')) {
    const a = (args && typeof args === 'object' ? args : {}) as Record<string, unknown>;
    return { pre: 'Tried skill: ', obj: String(a.name ?? ''), post: ' — not available' };
  }
  return humanizeTool(name, args);
}

export const lineText = (l: HumanLine) => `${l.pre}${l.obj ?? ''}${l.post ?? ''}`;

/** An approval with no call that ran (usually declined), phrased as intent. */
export function humanizeAsk(name: string, args: unknown): HumanLine {
  const a = (args && typeof args === 'object' ? args : {}) as Record<string, unknown>;
  switch (name) {
    case 'run_shell':
      return { pre: 'Wanted to run ', obj: trunc(String(a.command ?? ''), 60) };
    case 'write_file':
      return { pre: 'Wanted to write ', obj: baseName(String(a.path ?? 'a file')) };
    case 'replace_in_file':
    case 'apply_patch':
    case 'apply_unified_diff':
      return { pre: 'Wanted to edit ', obj: a.path ? baseName(String(a.path)) : 'files' };
    case 'send_message': {
      const { platform, tail } = messageTarget(String(a.target ?? ''));
      if (!tail) return { pre: 'Wanted to send a message' };
      return { pre: 'Wanted to message ', obj: tail, post: ` on ${platform}` };
    }
    default:
      return { pre: `Wanted to use ${name}` };
  }
}
