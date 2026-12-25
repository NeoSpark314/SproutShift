/**
 * Cohesive hand-crafted SVG icons for the tactile game HUD and Cut-the-Rope menu.
 * Replaces raw Unicode characters so icons render identically across iOS, Android, and desktop.
 */
export const ICONS = {
  menu: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true">
    <path d="M4.5 7h15M4.5 12h15M4.5 17h15"/>
  </svg>`,

  undo: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9 7L4 12l5 5"/>
    <path d="M4.5 12H14a5.5 5.5 0 0 1 0 11h-2.5"/>
  </svg>`,

  reset: `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 12a8 8 0 1 0 2.3-5.6L4 8.7"/>
    <path d="M4 4.2v4.5h4.5"/>
  </svg>`,

  soundOn: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 9.5h4l5-4.2v13.4l-5-4.2H4z" fill="currentColor" fill-opacity="0.22"/>
    <path d="M16.5 9a4.2 4.2 0 0 1 0 6"/>
    <path d="M19.2 6.5a7.5 7.5 0 0 1 0 11"/>
  </svg>`,

  soundOff: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 9.5h4l5-4.2v13.4l-5-4.2H4z" fill="currentColor" fill-opacity="0.18"/>
    <path d="M16.5 9.5l5 5M21.5 9.5l-5 5"/>
  </svg>`,

  editor: `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M15.8 4.2l4 4L9.2 18.8l-4.8.8.8-4.8z" fill="currentColor" fill-opacity="0.2"/>
    <path d="M13.5 6.5l4 4"/>
  </svg>`,

  grid: `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
    <rect x="4" y="4" width="6.5" height="6.5" rx="2"/>
    <rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/>
    <rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/>
    <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/>
  </svg>`,

  close: `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18"/>
  </svg>`,

  chevronLeft: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M15 5l-7 7 7 7"/>
  </svg>`,

  chevronRight: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9 5l7 7-7 7"/>
  </svg>`,

  play: `<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">
    <path d="M7.5 4.8c0-1.1 1.2-1.8 2.2-1.2l10.2 6.2c.9.5.9 1.9 0 2.4L9.7 18.4c-1 .6-2.2-.1-2.2-1.2z"/>
  </svg>`,
} as const;

/**
 * Tactile sculpted golden / outline star SVG for 1-3 star ratings.
 */
export function starSvg(filled: boolean, size = 16): string {
  if (filled) {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="star-icon star-filled" aria-hidden="true">
      <path d="M12 2.4l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.2l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z" fill="#ffd24d" stroke="#b06d14" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M12 4.3l1.9 4 4.3.6-2.1 2c-2.6-1.2-4.8-1.4-7.4-.5l1.4-2.1z" fill="#fff3b0" opacity="0.65"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="star-icon star-empty" aria-hidden="true">
    <path d="M12 2.4l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.2l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z" fill="rgba(22, 16, 12, 0.42)" stroke="rgba(255, 238, 200, 0.24)" stroke-width="1.6" stroke-linejoin="round"/>
  </svg>`;
}

export function starRowHtml(earned: number, size = 16): string {
  return `<span class="star-row" aria-label="${earned} of 3 stars">${starSvg(earned >= 1, size)}${starSvg(earned >= 2, size)}${starSvg(earned >= 3, size)}</span>`;
}
