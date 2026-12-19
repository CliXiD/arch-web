import { type KeyboardEvent, useEffect, useRef } from "react";

export type ContextMenuItem = {
  label: string;
  /** The item's accessible name when it differs from label. */
  accessibleName?: string;
  onSelect: () => void;
  disabled?: boolean;
};

/**
 * A menu at a viewport position, e.g. the pointer of a right-click. Focus starts on the first item;
 * ArrowDown/ArrowUp move it (wrapping), Enter or a click chooses an enabled item, which closes the
 * menu and then runs the item. Escape and a pointerdown outside close it.
 */
export function ContextMenu({
  items,
  position,
  onClose,
}: {
  items: ContextMenuItem[];
  position: { x: number; y: number };
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLUListElement>(null);
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    itemRefs.current[0]?.focus();
  }, []);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [onClose]);

  const choose = (item: ContextMenuItem) => {
    if (item.disabled) return;
    onClose();
    item.onSelect();
  };

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    const move = (step: number) => itemRefs.current[(index + step + items.length) % items.length]?.focus();
    if (e.key === "ArrowDown") move(1);
    else if (e.key === "ArrowUp") move(-1);
    else if (e.key === "Enter") choose(items[index]!);
    else if (e.key === "Escape") onClose();
    else return;
    e.preventDefault();
  };

  return (
    <ul
      ref={menuRef}
      role="menu"
      className="fixed z-50 min-w-40 rounded-md border border-slate-200 bg-white py-1 text-sm text-slate-900 shadow-lg"
      style={{ left: position.x, top: position.y }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item, i) => (
        <li
          key={item.label}
          ref={(el) => {
            itemRefs.current[i] = el;
          }}
          role="menuitem"
          tabIndex={-1}
          aria-label={item.accessibleName}
          aria-disabled={item.disabled ? true : undefined}
          onClick={() => choose(item)}
          onKeyDown={(e) => onKeyDown(e, i)}
          className={`px-3 py-1.5 focus:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-slate-900 ${item.disabled ? "cursor-not-allowed text-slate-400" : "cursor-pointer hover:bg-slate-100"}`}
        >
          {item.label}
        </li>
      ))}
    </ul>
  );
}
