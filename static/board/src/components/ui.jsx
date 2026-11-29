// Small building blocks drawn the way Jira draws them: lozenges, avatars, issue-type icons and glyph icons.
// They use Atlassian design tokens (see styles.css), so they follow Jira's light and dark themes.

import { useState } from 'react';

const PATHS = {
  clock: 'M8 1.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13Zm0 1.5a5 5 0 1 0 0 10A5 5 0 0 0 8 3Zm.75 2v2.69l1.78 1.78a.75.75 0 1 1-1.06 1.06l-2-2A.75.75 0 0 1 7.25 8V5a.75.75 0 0 1 1.5 0Z',
  maximize: 'M2.75 2h3.5a.75.75 0 0 1 0 1.5H4.56l2.72 2.72a.75.75 0 0 1-1.06 1.06L3.5 4.56v1.69a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 2.75 2Zm6.25.75A.75.75 0 0 1 9.75 2h3.5a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0V4.56L9.78 7.28a.75.75 0 0 1-1.06-1.06L11.44 3.5H9.75A.75.75 0 0 1 9 2.75ZM2.75 9a.75.75 0 0 1 .75.75v1.69l2.72-2.72a.75.75 0 0 1 1.06 1.06L4.56 12.5h1.69a.75.75 0 0 1 0 1.5h-3.5a.75.75 0 0 1-.75-.75v-3.5A.75.75 0 0 1 2.75 9Zm10.5 0a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-.75.75h-3.5a.75.75 0 0 1 0-1.5h1.69L8.72 9.78a.75.75 0 0 1 1.06-1.06l2.72 2.72V9.75a.75.75 0 0 1 .75-.75Z',
  minimize: 'M6.25 2a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-.75.75h-3.5a.75.75 0 0 1 0-1.5h1.69L1.72 2.78a.75.75 0 0 1 1.06-1.06L5.5 4.44V2.75A.75.75 0 0 1 6.25 2Zm3.5 0a.75.75 0 0 1 .75.75v1.69l2.72-2.72a.75.75 0 1 1 1.06 1.06L11.56 5.5h1.69a.75.75 0 0 1 0 1.5h-3.5A.75.75 0 0 1 9 6.25v-3.5A.75.75 0 0 1 9.75 2ZM2 9.75A.75.75 0 0 1 2.75 9h3.5a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-1.69l-2.72 2.72a.75.75 0 0 1-1.06-1.06L4.44 10.5H2.75A.75.75 0 0 1 2 9.75Zm7 0A.75.75 0 0 1 9.75 9h3.5a.75.75 0 0 1 0 1.5h-1.69l2.72 2.72a.75.75 0 1 1-1.06 1.06L10.5 11.56v1.69a.75.75 0 0 1-1.5 0v-3.5Z',
  close: 'M5.3 4.2 8 6.9l2.7-2.7a.75.75 0 1 1 1.1 1.1L9.1 8l2.7 2.7a.75.75 0 1 1-1.1 1.1L8 9.1l-2.7 2.7a.75.75 0 1 1-1.1-1.1L6.9 8 4.2 5.3a.75.75 0 0 1 1.1-1.1Z',
  search: 'M7 2.5a4.5 4.5 0 1 0 2.7 8.1l2.8 2.8a.75.75 0 1 0 1.1-1.1l-2.8-2.8A4.5 4.5 0 0 0 7 2.5Zm-3 4.5a3 3 0 1 1 6 0 3 3 0 0 1-6 0Z',
  check: 'M13.3 4.3a.75.75 0 0 1 0 1.1l-6.5 6.5a.75.75 0 0 1-1.1 0L2.7 8.9a.75.75 0 1 1 1.1-1.1l2.5 2.5 5.9-6a.75.75 0 0 1 1.1 0Z',
  cross: 'M4.5 3.5 8 7l3.5-3.5a.7.7 0 0 1 1 1L9 8l3.5 3.5a.7.7 0 0 1-1 1L8 9l-3.5 3.5a.7.7 0 0 1-1-1L7 8 3.5 4.5a.7.7 0 0 1 1-1Z',
  lock: 'M5 6V5a3 3 0 1 1 6 0v1h.5A1.5 1.5 0 0 1 13 7.5v5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 12.5v-5A1.5 1.5 0 0 1 4.5 6H5Zm1.5 0h3V5a1.5 1.5 0 0 0-3 0v1Z',
  play: 'M5 3.4a.75.75 0 0 1 1.1-.6l6.5 4.6a.75.75 0 0 1 0 1.2l-6.5 4.6A.75.75 0 0 1 5 12.6V3.4Z',
  pin: 'M10.7 1.9a.75.75 0 0 1 1.1 0l2.3 2.3a.75.75 0 0 1 0 1.1l-1.6 1.6.3 2.8a.75.75 0 0 1-.2.6l-1.4 1.4a.75.75 0 0 1-1.1 0L7.8 9.4l-3.5 3.5a.75.75 0 1 1-1.1-1.1l3.5-3.5-2.3-2.3a.75.75 0 0 1 0-1.1l1.4-1.4a.75.75 0 0 1 .6-.2l2.8.3 1.5-1.7Z',
  page: 'M4.5 1.5h5L13 5v8a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 13V3a1.5 1.5 0 0 1 1.5-1.5Zm0 1.5v10h7V6H9a.75.75 0 0 1-.75-.75V3H4.5Zm1.5 5.5h4v1.25H6V8.5Zm0 2.25h4V12H6v-1.25Z',
  branch: 'M5 2a2 2 0 0 1 .75 3.86v4.28A2 2 0 1 1 4.25 10.14V5.86A2 2 0 0 1 5 2Zm6 0a2 2 0 0 1 .75 3.86V7.5A2.5 2.5 0 0 1 9.25 10H7.6l1 1a.75.75 0 1 1-1.06 1.06L5.3 9.8a.75.75 0 0 1 0-1.06l2.24-2.25A.75.75 0 0 1 8.6 7.55l-1 .95h1.65a1 1 0 0 0 1-1V5.86A2 2 0 0 1 11 2Z',
  link: 'M7.3 4.7a.75.75 0 0 1 0-1.06l.8-.8a3.25 3.25 0 0 1 4.6 4.6l-.8.8a.75.75 0 1 1-1.06-1.06l.8-.8a1.75 1.75 0 0 0-2.48-2.48l-.8.8a.75.75 0 0 1-1.06 0Zm-2.6 2.6a.75.75 0 0 1 0 1.06l-.8.8a1.75 1.75 0 0 0 2.48 2.48l.8-.8a.75.75 0 1 1 1.06 1.06l-.8.8a3.25 3.25 0 0 1-4.6-4.6l.8-.8a.75.75 0 0 1 1.06 0Zm4.83-.89a.75.75 0 0 1 0 1.06l-2.06 2.06a.75.75 0 1 1-1.06-1.06l2.06-2.06a.75.75 0 0 1 1.06 0Z',
  sparkle: 'M8 1.5c.3 0 .55.2.63.48l.7 2.4a2 2 0 0 0 1.3 1.3l2.39.7a.66.66 0 0 1 0 1.26l-2.4.7a2 2 0 0 0-1.3 1.3l-.7 2.39a.66.66 0 0 1-1.26 0l-.7-2.4a2 2 0 0 0-1.3-1.3l-2.39-.7a.66.66 0 0 1 0-1.26l2.4-.7a2 2 0 0 0 1.3-1.3l.7-2.39A.66.66 0 0 1 8 1.5Z',
  chat: 'M3 3.5A1.5 1.5 0 0 1 4.5 2h7A1.5 1.5 0 0 1 13 3.5v6a1.5 1.5 0 0 1-1.5 1.5H7.3l-2.6 2.3A.75.75 0 0 1 3.5 12.7V11A1.5 1.5 0 0 1 3 9.5v-6Z',
  archive: 'M2 3.5A1.5 1.5 0 0 1 3.5 2h9A1.5 1.5 0 0 1 14 3.5v1A1.5 1.5 0 0 1 13 5.9v6.6A1.5 1.5 0 0 1 11.5 14h-7A1.5 1.5 0 0 1 3 12.5V5.9a1.5 1.5 0 0 1-1-1.4v-1Zm2.5 2.5v6.5h7V6h-7Zm1.75 1.5h3.5V9h-3.5V7.5Z',
  info: 'M8 1.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13Zm0 5.25a.75.75 0 0 0-.75.75v3.5a.75.75 0 0 0 1.5 0V7.5A.75.75 0 0 0 8 6.75Zm0-2.25a.9.9 0 1 0 0 1.8.9.9 0 0 0 0-1.8Z',
  success: 'M8 1.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13Zm3 4.2a.75.75 0 0 0-1.06 0L7.25 8.4 6.06 7.2A.75.75 0 1 0 5 8.27l1.72 1.72a.75.75 0 0 0 1.06 0L11 6.76a.75.75 0 0 0 0-1.06Z',
  warning: 'M7.13 2.5a1 1 0 0 1 1.74 0l5.5 9.75A1 1 0 0 1 13.5 13.75h-11a1 1 0 0 1-.87-1.5l5.5-9.75ZM8 5.75a.75.75 0 0 0-.75.75v2.75a.75.75 0 0 0 1.5 0V6.5A.75.75 0 0 0 8 5.75Zm0 4.75a.85.85 0 1 0 0 1.7.85.85 0 0 0 0-1.7Z',
  refresh: 'M8 2.5a5.5 5.5 0 0 1 4.6 2.5V3.5a.75.75 0 0 1 1.5 0v3.75a.75.75 0 0 1-.75.75H9.6a.75.75 0 0 1 0-1.5h1.95A4 4 0 1 0 12 9.6a.75.75 0 1 1 1.44.42A5.5 5.5 0 1 1 8 2.5Z',
  external: 'M9 2.75A.75.75 0 0 1 9.75 2h3.5a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0V4.56L8.53 8.53a.75.75 0 0 1-1.06-1.06L11.44 3.5H9.75A.75.75 0 0 1 9 2.75ZM3.5 5A1.5 1.5 0 0 1 5 3.5h1.75a.75.75 0 0 1 0 1.5H5v6.5h6.5V9.25a.75.75 0 0 1 1.5 0V11a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 11V5Z',
};

/** A 16px glyph icon in the current text color. */
export function Icon({ name, size = 16, label, className = '' }) {
  return (
    <svg
      className={`icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : 'true'}
      focusable="false"
    >
      <path d={PATHS[name] || PATHS.info} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

const STATUS_APPEARANCE = { new: 'default', indeterminate: 'inprogress', done: 'success' };

/** Jira's status lozenge. `category` is the status category key (new, indeterminate, done). */
export function Lozenge({ children, appearance, category, bold = false, className = '' }) {
  const a = appearance || STATUS_APPEARANCE[category] || 'default';
  return <span className={`lozenge lozenge-${a} ${bold ? 'is-bold' : ''} ${className}`}>{children}</span>;
}

/** Status lozenge for an issue card, or nothing if the status is unknown. */
export function StatusLozenge({ node }) {
  if (!node.status && !node.statusCategory) return null;
  const text = node.status || { new: 'To do', indeterminate: 'In progress', done: 'Done' }[node.statusCategory];
  return <Lozenge category={node.statusCategory}>{text}</Lozenge>;
}

function initials(name) {
  return String(name || '?')
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

const AVATAR_COLORS = ['blue', 'green', 'teal', 'orange', 'lime', 'yellow', 'red'];
export function colorFor(id) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

/** A round avatar: the Jira picture when there is one, else initials on an accent color. */
export function Avatar({ name, src, id, size = 32 }) {
  return (
    <span className={`avatar avatar-${colorFor(id || name)}`} style={{ '--size': `${size}px` }} aria-hidden="true">
      {src ? <img src={src} alt="" /> : initials(name)}
    </span>
  );
}

const TYPE_LOOK = {
  bug: { color: 'red', glyph: 'M8 4.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z' },
  task: { color: 'blue', glyph: 'M11.3 5.3a.75.75 0 0 1 0 1.06l-3.75 3.75a.75.75 0 0 1-1.06 0L4.7 8.33a.75.75 0 1 1 1.06-1.06l1.26 1.25 3.22-3.22a.75.75 0 0 1 1.06 0Z' },
  story: { color: 'green', glyph: 'M5 4h6v8.2L8 10.3 5 12.2V4Z' },
  epic: { color: 'orange', glyph: 'M9 3 5 9h3l-1 4 4-6H8l1-4Z' },
  subtask: { color: 'blue', glyph: 'M5 5h6v6H5z' },
};

/** Jira issue-type icon: the site's own icon when we have its URL, else a look-alike for common types. */
export function IssueTypeIcon({ type, iconUrl, size = 16 }) {
  // Jira's own icon when it loads; some sites serve icons the app frame can't load, so fall back to ours.
  const [broken, setBroken] = useState(false);
  if (iconUrl && !broken)
    return <img className="issue-type" src={iconUrl} width={size} height={size} alt={type || 'Issue'} onError={() => setBroken(true)} />;
  const key = String(type || 'task').toLowerCase().replace(/[^a-z]/g, '');
  const look = TYPE_LOOK[key] || TYPE_LOOK[key.includes('sub') ? 'subtask' : 'task'];
  return (
    <svg className={`issue-type issue-type-${look.color}`} width={size} height={size} viewBox="0 0 16 16" role="img" aria-label={type || 'Issue'}>
      <rect x="1" y="1" width="14" height="14" rx="3" />
      <path d={look.glyph} />
    </svg>
  );
}

/** Atlassian-style spinner. */
export function Spinner({ size = 16, label }) {
  return (
    <span className="spinner" style={{ '--size': `${size}px` }} role={label ? 'status' : undefined} aria-label={label}>
      <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true">
        <circle cx="8" cy="8" r="6.5" fill="none" strokeWidth="1.5" />
      </svg>
    </span>
  );
}
