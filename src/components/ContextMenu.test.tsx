import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ContextMenu } from "./ContextMenu";

function renderMenu() {
  const calls: string[] = [];
  const onOpen = vi.fn(() => calls.push("open"));
  const onRename = vi.fn(() => calls.push("rename"));
  const onClose = vi.fn(() => calls.push("close"));
  render(
    <>
      <button type="button">Outside</button>
      <ContextMenu
        position={{ x: 40, y: 60 }}
        onClose={onClose}
        items={[
          { label: "Open", accessibleName: "Open Orders DB", onSelect: onOpen },
          { label: "Rename", onSelect: onRename, disabled: true },
        ]}
      />
    </>,
  );
  return { calls, onOpen, onRename, onClose };
}

describe("context menu", () => {
  it("shows a menu with one menuitem per item, by accessible name, at the position", () => {
    renderMenu();
    const menu = screen.getByRole("menu");
    expect(menu).toHaveClass("fixed");
    expect(menu).toHaveStyle({ left: "40px", top: "60px" });
    const items = screen.getAllByRole("menuitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveAccessibleName("Open Orders DB");
    expect(items[0]).toHaveTextContent("Open");
    expect(items[0]).not.toHaveAttribute("aria-disabled");
    expect(items[1]).toHaveAccessibleName("Rename");
    expect(items[1]).toHaveAttribute("aria-disabled", "true");
  });

  it("focuses the first item on open, and ArrowDown and ArrowUp move focus with wrapping", async () => {
    renderMenu();
    const open = screen.getByRole("menuitem", { name: "Open Orders DB" });
    const rename = screen.getByRole("menuitem", { name: "Rename" });
    expect(open).toHaveFocus();

    await userEvent.keyboard("{ArrowDown}");
    expect(rename).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(open).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    expect(rename).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    expect(open).toHaveFocus();
  });

  it("calls onClose and then onSelect on Enter", async () => {
    const { calls, onRename } = renderMenu();
    await userEvent.keyboard("{Enter}");
    expect(calls).toEqual(["close", "open"]);
    expect(onRename).not.toHaveBeenCalled();
  });

  it("calls onClose and then onSelect on a click", async () => {
    const { calls } = renderMenu();
    await userEvent.click(screen.getByRole("menuitem", { name: "Open Orders DB" }));
    expect(calls).toEqual(["close", "open"]);
  });

  it("does nothing when a disabled item is chosen", async () => {
    const { onRename, onClose } = renderMenu();
    const rename = screen.getByRole("menuitem", { name: "Rename" });
    await userEvent.click(rename);
    expect(rename).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(onRename).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("calls onClose on Escape", async () => {
    const { onClose, onOpen } = renderMenu();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("calls onClose on a pointerdown outside, not inside", () => {
    const { onClose } = renderMenu();
    fireEvent.pointerDown(screen.getByRole("menuitem", { name: "Rename" }));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("prevents the browser's menu on a right-click inside", () => {
    renderMenu();
    const allowed = fireEvent.contextMenu(screen.getByRole("menuitem", { name: "Open Orders DB" }));
    expect(allowed).toBe(false);
  });
});
