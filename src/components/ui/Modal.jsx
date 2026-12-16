import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import IconButton from './IconButton';
import { useBackToClose } from '../../hooks/useBackToClose';
import { useTabVisible } from '../../context/TabVisibleContext';

/**
 * befui Dialog / Modal component conforming to https://befui.vercel.app/
 * On a phone it opens as a sheet from the bottom (like Android), with full-width buttons; the phone's Back button closes it.
 */
export function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  badge,
  size = 'md',
  children,
  footer,
  className = '',
  bodyClassName = '',
}) {
  // in a background tab of the tabbed layout the pop-up waits, open, until its tab is shown again
  const visible = useTabVisible();
  const shown = isOpen && visible;
  useBackToClose(shown, onClose);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!e.defaultPrevented && e.key === 'Escape' && shown) {
        onClose();
      }
    };

    if (shown) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [shown, onClose]);

  if (!shown) return null;

  const sizeClasses = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? 'modal-title' : undefined}
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Dialog Content */}
      <div
        className={`relative w-full ${sizeClasses[size] || sizeClasses.md} max-h-[92dvh] sm:max-h-[calc(100dvh-3.5rem)] flex flex-col bg-card text-card-foreground border border-border rounded-t-3xl sm:rounded-xl shadow-2xl overflow-hidden z-10 animate-in fade-in slide-in-from-bottom-8 sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-200 sm:my-auto ${className}`}
      >
        {/* grab handle: tells a phone user this is a sheet they can close */}
        <span className="sm:hidden mx-auto mt-2.5 mb-0.5 h-1.5 w-10 shrink-0 rounded-full bg-border" aria-hidden="true" />
        {/* Header */}
        {(title || subtitle || badge) && (
          <div className="flex items-start justify-between px-5 py-3.5 sm:py-4 border-b border-border/80 bg-muted/20 shrink-0">
            <div>
              {badge && <div className="mb-1.5">{badge}</div>}
              {title && (
                <h2 id="modal-title" className="text-lg sm:text-base font-semibold tracking-tight text-foreground">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="text-sm sm:text-xs text-muted-foreground mt-0.5">{subtitle}</p>
              )}
            </div>
            <IconButton
              icon="close"
              ariaLabel="Close modal"
              size="sm"
              onClick={onClose}
              data-no-tooltip
              className="sm:-mr-1 sm:-mt-1 text-muted-foreground hover:text-foreground"
            />
          </div>
        )}

        {/* Body */}
        <div className={`p-5 flex-1 min-h-0 overflow-y-auto ${bodyClassName}`}>{children}</div>

        {/* Footer */}
        {footer && (
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-border/80 bg-muted/20 shrink-0 [&>*]:w-full sm:[&>*]:w-auto [&>*]:min-h-12 sm:[&>*]:min-h-0">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

export default Modal;
