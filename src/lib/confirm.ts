export interface ConfirmOptions {
  title: string
  text?: string
  confirmLabel?: string // default «Так»
  cancelLabel?: string // default «Скасувати»
  danger?: boolean // red button for deleting / turning off
}

export type ConfirmRequest = ConfirmOptions & { resolve: (ok: boolean) => void }

let show: ((r: ConfirmRequest) => void) | null = null

/** Called by <ConfirmHost />; returns the cleanup that unregisters it. */
export function setConfirmHandler(handler: (r: ConfirmRequest) => void): () => void {
  show = handler
  return () => { if (show === handler) show = null }
}

/**
 * In-app replacement for window.confirm: resolves true when the person confirms.
 * Needs <ConfirmHost /> mounted; without it falls back to the browser dialog.
 */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  const handler = show
  if (!handler) return Promise.resolve(window.confirm([options.title, options.text].filter(Boolean).join('\n\n')))
  return new Promise((resolve) => handler({ ...options, resolve }))
}
