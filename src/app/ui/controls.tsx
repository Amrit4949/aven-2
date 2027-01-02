/* The small parts every screen is made of. They hold no data and no logic beyond their own. */

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon } from './Icon';
import type { IconName } from './icons';

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');
/** Keys are written the Windows way ("Ctrl+K") and shown as small caps. */
export function Kbd({ keys }: { keys: string }) {
  return <kbd className="kbd">{keys.split('+').join(' ')}</kbd>;
}

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  kind?: 'primary' | 'secondary' | 'quiet' | 'danger';
  icon?: IconName;
  label: string;
  wide?: boolean;
};
export function Button({ kind = 'secondary', icon, label, wide, className, ...rest }: ButtonProps) {
  return (
    <button type="button" className={cx('btn', `btn-${kind}`, wide && 'btn-wide', className)} {...rest}>
      {icon && <Icon name={icon} size={16} />}
      <span>{label}</span>
    </button>
  );
}

type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  icon: IconName;
  label: string;
  keys?: string;
  on?: boolean;
  small?: boolean;
  /** It can do nothing now, and why. It keeps the focus, which a `disabled` one would drop under the finger. */
  off?: string | false;
};
/** An icon always has a name: it is read aloud, and shown with its keys when the pointer rests on it. */
export function IconButton({ icon, label, keys, on, small, off, className, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      className={cx('icon-btn', small && 'icon-btn-small', on && 'is-on', className)}
      aria-label={label}
      aria-pressed={on}
      data-tip={label}
      data-keys={keys}
      {...rest}
      {...(off ? { 'aria-disabled': true, 'data-tip': off, onClick: undefined } : {})}
    >
      <Icon name={icon} size={small ? 16 : 18} />
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  label,
  onPick,
}: {
  value: T;
  options: { id: T; label: string; icon?: IconName }[];
  label: string;
  onPick?: (id: T) => void;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          type="button"
          key={o.id}
          role="radio"
          aria-checked={o.id === value}
          className={cx('segment', o.id === value && 'is-on')}
          onClick={() => onPick?.(o.id)}
        >
          {o.icon && <Icon name={o.icon} size={16} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** `off`: it cannot be switched now, and why. */
export function Switch({
  on,
  label,
  onToggle,
  off,
}: {
  on: boolean;
  label: string;
  onToggle?: (on: boolean) => void;
  off?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      aria-disabled={off ? true : undefined}
      data-tip={off}
      className={cx('switch', on && 'is-on')}
      onClick={() => !off && onToggle?.(!on)}
    >
      <i />
    </button>
  );
}

export function Tick({ done, label, onToggle }: { done: boolean; label: string; onToggle?: (done: boolean) => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={label}
      className={cx('tick', done && 'is-on')}
      onClick={() => onToggle?.(!done)}
    >
      {done && <Icon name="check" size={14} />}
    </button>
  );
}

/** A − 16 + stepper: the way text size is changed everywhere. `can`: whether there is one more step that way. */
export function Stepper({
  value,
  label,
  unit = '',
  show,
  onStep,
  can = () => true,
}: {
  value: number;
  label: string;
  unit?: string;
  /** Words in place of the number. */
  show?: string;
  onStep?: (by: 1 | -1) => void;
  can?: (by: 1 | -1) => boolean;
}) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <IconButton
        icon="minus"
        label={`${label}: smaller`}
        small
        off={!can(-1) && 'This is the smallest'}
        onClick={() => onStep?.(-1)}
      />
      <output className="tnum">
        {show ?? value}
        {unit}
      </output>
      <IconButton
        icon="plus"
        label={`${label}: bigger`}
        small
        off={!can(1) && 'This is the biggest'}
        onClick={() => onStep?.(1)}
      />
    </div>
  );
}

export function Dialog({
  title,
  children,
  footer,
  className,
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <div className="scrim">
      <section role="dialog" aria-modal="true" aria-label={title} className={cx('dialog', className)}>
        <header className="dialog-head">
          <h2>{title}</h2>
          <IconButton icon="close" label="Close" keys="Esc" />
        </header>
        <div className="dialog-body">{children}</div>
        {footer && <footer className="dialog-foot">{footer}</footer>}
      </section>
    </div>
  );
}
