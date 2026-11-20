import { useEffect, useRef, type RefObject } from 'react'
import { focusTrapTargetIndex } from '../utils/focusTrap'

const FOCUSABLE_SELECTOR = 'button:not(:disabled):not([tabindex="-1"]), a[href], input:not(:disabled):not([tabindex="-1"]), select:not(:disabled):not([tabindex="-1"]), textarea:not(:disabled):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])'

function getFocusableElements(dialog: HTMLElement): HTMLElement[] {
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
    .filter((element) => element.getClientRects().length > 0 && !element.closest('[inert], [aria-hidden="true"]'))
}

export function useModalFocus<T extends HTMLElement>({
  open,
  onClose,
  initialFocusRef,
  restoreFocusSelector,
}: {
  open: boolean
  onClose: () => void
  initialFocusRef?: RefObject<HTMLElement | null>
  restoreFocusSelector?: string
}) {
  const dialogRef = useRef<T>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => { onCloseRef.current = onClose }, [onClose])

  useEffect(() => {
    if (!open) return
    const dialog = dialogRef.current
    if (!dialog) return

    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusables = getFocusableElements(dialog)
    const initialFocus = initialFocusRef?.current
    if (initialFocus && focusables.includes(initialFocus)) initialFocus.focus()
    else if (focusables[0]) focusables[0].focus()
    else dialog.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return

      const currentFocusable = getFocusableElements(dialog)
      const activeIndex = currentFocusable.indexOf(document.activeElement as HTMLElement)
      const nextIndex = focusTrapTargetIndex(activeIndex, currentFocusable.length, event.shiftKey)
      if (nextIndex === null) return
      event.preventDefault()
      if (nextIndex === -1) dialog.focus()
      else currentFocusable[nextIndex]?.focus()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      const previousIsAvailable = previousFocus?.isConnected && !previousFocus.closest('[inert], [aria-hidden="true"]')
      const fallback = restoreFocusSelector
        ? document.querySelector<HTMLElement>(restoreFocusSelector)
        : null
      if (previousIsAvailable) previousFocus.focus()
      else if (fallback?.isConnected && !fallback.closest('[inert], [aria-hidden="true"]')) fallback.focus()
    }
  }, [initialFocusRef, open, restoreFocusSelector])

  return dialogRef
}
