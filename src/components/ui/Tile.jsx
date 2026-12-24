import { Link } from 'react-router-dom';
import { Leaf } from 'lucide-react';
import { cx } from './cx';

export function TileGrid({ label, className, children }) {
  return (
    <ul className={cx('am-tile-grid', className)} aria-label={label}>
      {children}
    </ul>
  );
}

export default function Tile({
  image,
  icon: Icon = Leaf,
  label,
  onClick,
  to,
  state,
  className,
  cutout = false,
  loopCopy = false,
}) {
  const tileClass = cx('am-tile', cutout && 'am-tile--cutout', className);
  const inner = (
    <>
      <span className="am-tile__img" aria-hidden>
        {image ? <img src={image} alt="" loading="lazy" decoding="async" /> : <Icon size={26} />}
      </span>
      <span className="am-tile__label">{label}</span>
    </>
  );

  return (
    // Loop copies stay hoverable/clickable (no `inert`) but are hidden from
    // assistive tech and skipped by keyboard focus.
    <li aria-hidden={loopCopy || undefined}>
      {to ? (
        <Link
          to={to}
          state={state}
          className={tileClass}
          onClick={onClick}
          tabIndex={loopCopy ? -1 : undefined}
        >
          {inner}
        </Link>
      ) : (
        <button
          type="button"
          className={tileClass}
          onClick={onClick}
          tabIndex={loopCopy ? -1 : undefined}
        >
          {inner}
        </button>
      )}
    </li>
  );
}
