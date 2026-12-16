import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import IconButton from './IconButton';
import { useTabVisible } from '../../context/TabVisibleContext';
import { useBackToClose } from '../../hooks/useBackToClose';

/**
 * Slide-over drawer for contextual details and mobile menus.
 * `size="half"` is the detail panel: about half of the page on desktop, the full width on a phone.
 * It takes the same `badge`, `className` and `bodyClassName` props as Modal, so a detail pop-up can swap to it.
 *
 * @param {Object} props
 * @param {boolean} props.isOpen
 * @param {function(): void} props.onClose
 * @param {string} [props.title]
 * @param {string} [props.subtitle]
 * @param {React.ReactNode} [props.badge]
 * @param {'right'|'left'} [props.placement='right']
 * @param {'sm'|'md'|'lg'|'half'|'wide'} [props.size='md']
 * @param {React.ReactNode} props.children
 * @param {React.ReactNode} [props.footer]
 */
export function Drawer({
  isOpen,
  onClose,
  title,
  subtitle,
  badge,
  placement = 'right',
  size = 'md',
  children,
  footer,
  className = '',
  bodyClassName = '',
}) {
  // in a background tab of the tabbed layout the drawer waits, open, until its tab is shown again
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
    sm: 'max-w-xs',
    md: 'max-w-md',
    lg: 'max-w-xl',
    half: 'sm:w-[50vw] sm:min-w-[28rem] sm:max-w-[44rem]',
    wide: 'sm:w-[64vw] sm:min-w-[34rem] sm:max-w-[60rem]',
  };

  const isRight = placement === 'right';

  // drawn on the page itself, so a parent with a transform or overflow cannot shrink or shift it
  return createPortal(
    <div
      className="fixed inset-0 z-50 overflow-hidden"
      role="dialog"
      aria-modal="true"
    >
      {/* Overlay */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-xs drawer-backdrop"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className={`fixed inset-y-0 ${
          isRight ? 'right-0' : 'left-0'
        } flex max-w-full`}
      >
        <div
          className={`w-screen ${sizeClasses[size] || sizeClasses.md} bg-card border-border shadow-2xl flex flex-col ${
            isRight ? 'border-l drawer-panel-right' : 'border-r drawer-panel-left'
          } ${className}`}
        >
          {/* Header */}
          <div className="flex shrink-0 items-start justify-between px-5 py-4 border-b border-border bg-card">
            <div className="min-w-0">
              {badge && <div className="mb-1.5">{badge}</div>}
              {title && (
                <h3 className="text-base font-semibold tracking-tight text-foreground">{title}</h3>
              )}
              {subtitle && (
                <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
              )}
            </div>
            <IconButton
              icon="close"
              ariaLabel="Close drawer"
              size="sm"
              onClick={onClose}
              data-no-tooltip
              className="-mr-1 -mt-1 text-muted-foreground hover:text-foreground"
            />
          </div>

          {/* Content */}
          <div className={`flex-1 min-h-0 p-5 overflow-y-auto ${bodyClassName}`}>{children}</div>

          {/* Footer */}
          {footer && (
            <div className="flex shrink-0 flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-border bg-muted/40 [&>*]:w-full sm:[&>*]:w-auto [&>*]:min-h-12 sm:[&>*]:min-h-0">
              {footer}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

export default Drawer;
