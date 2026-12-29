import { createContext, useLayoutEffect, useRef } from 'react';
import { ArrowRight } from 'lucide-react';
import { cx } from './cx';
import '../../design/components/view-all-card.css';

/** Lets a section hand its View all action to the rail inside it. */
export const ViewAllContext = createContext(null);

function Word({ word }) {
  return (
    <span className="am-view-all-end__word">
      {[...word].map((char, index) => (
        <span
          key={`${char}-${index}`}
          className={cx('am-view-all-end__char', /[wm]/i.test(char) && 'am-view-all-end__char--wide')}
        >
          {char}
        </span>
      ))}
    </span>
  );
}

/** Slim View all control that opens the full list of a section. */
export default function ViewAllCard({ onClick, label, text = 'View all', compact = false, className }) {
  if (!onClick) return null;
  const [first, ...rest] = text.split(' ');
  return (
    <button
      type="button"
      className={cx('am-view-all-end', compact && 'am-view-all-end--compact', className)}
      onClick={onClick}
    >
      <span className="am-view-all-end__label am-view-all-end__label--top" aria-hidden>
        <Word word={first} />
      </span>
      <span className="am-view-all-end__icon" aria-hidden>
        <ArrowRight size={15} strokeWidth={2} />
      </span>
      <span className="am-view-all-end__label am-view-all-end__label--bottom" aria-hidden>
        {rest.map((word, index) => (
          <Word key={`${word}-${index}`} word={word} />
        ))}
      </span>
      <span className="am-sr-only">
        {text}
        {label ? ` ${label}` : ''}
      </span>
    </button>
  );
}

/** Keeps a slim View all control pinned to the right end of a row or grid. */
export function ViewAllPin({ onClick, label, text, grid = false, children }) {
  const rowRef = useRef(null);
  const endRef = useRef(null);

  useLayoutEffect(() => {
    const row = rowRef.current;
    const end = endRef.current;
    const track = row?.querySelector(grid ? '.am-view-all-pin__track > *' : 'ul');
    if (!row || !end || !track) return undefined;

    const sync = () => {
      const item = track.firstElementChild;
      if (!item) return;
      const card = item.tagName === 'LI' ? item.firstElementChild || item : item;
      let top = 0;
      let node = card;
      while (node && node !== row) {
        top += node.offsetTop;
        node = node.offsetParent;
      }
      end.style.marginTop = `${top}px`;
      end.style.height = `${card.offsetHeight}px`;
      if (grid) {
        end.style.position = 'sticky';
        end.style.top = '96px';
      }
      const needed = window.innerWidth < 640 ? 155 : 170;
      end.classList.toggle('am-view-all-pin__end--short', card.offsetHeight < needed);
      end.classList.toggle('am-view-all-pin__end--plain', card.offsetHeight < needed + 40);
    };

    sync();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(sync);
    observer.observe(row);
    observer.observe(track);
    const mutations = new MutationObserver(sync);
    mutations.observe(track, { childList: true });
    return () => {
      observer.disconnect();
      mutations.disconnect();
    };
  }, [grid]);

  return (
    <div ref={rowRef} className="am-view-all-pin">
      <div className="am-view-all-pin__track">{children}</div>
      <div ref={endRef} className="am-view-all-pin__end">
        <ViewAllCard onClick={onClick} label={label} text={text} />
      </div>
    </div>
  );
}
