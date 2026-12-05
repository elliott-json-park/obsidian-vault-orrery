/* ============================================================================
   start-error.ts — what the view shows when the engine cannot start

   Until 2.9.2 the view said only "could not start, see the developer console",
   and the reason went to console.error. A Reddit report (2.9.1) showed the
   problem: the reader could not find the console, so neither of us learned
   why. Now the reason is on the page, with the likely fix when it is the
   usual one — no WebGL context, which three.js reports as "Error creating
   WebGL context." when hardware acceleration is off or the GPU is blocked.

   describeStartError is kept free of Obsidian and the DOM so that
   scripts/check-start-error.mjs can test it in Node.
   ========================================================================= */

export interface StartErrorInfo {
  /** One line, as the error put it. */
  reason: string;
  /** True when the 3D context itself could not be made. */
  webgl: boolean;
}

export function describeStartError(e: unknown): StartErrorInfo {
  let reason = '';
  if (e instanceof Error) reason = e.message || e.name;
  else if (typeof e === 'string') reason = e;
  else if (e != null) {
    try { reason = String(e); } catch { reason = ''; }
  }
  reason = reason.replace(/\s+/g, ' ').trim();
  if (reason.length > 300) reason = reason.slice(0, 297) + '...';
  if (!reason) reason = 'Unknown error';
  const webgl = /webgl|gl context|getcontext|graphics context/i.test(reason);
  return { reason, webgl };
}

export function showStartError(host: HTMLElement, e: unknown): void {
  const info = describeStartError(e);
  host.empty();
  const box = host.createDiv({ cls: 'vo-start-error' });
  box.createEl('p', { cls: 'vo-start-error-title', text: 'Vault Orrery could not start.' });
  box.createEl('p', { cls: 'vo-start-error-reason', text: 'Reason: ' + info.reason });
  if (info.webgl) {
    box.createEl('p', {
      text: 'Your computer could not open a 3D (WebGL) view for Obsidian. Turn on Settings → Appearance → Advanced → Hardware acceleration, restart Obsidian, and try again. Updating your graphics driver can also help.',
    });
  }
  box.createEl('p', {
    text: 'If you report this, please include the reason above, your operating system and your Obsidian version.',
  });
}
