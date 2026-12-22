"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Navbar from "./navbar";

const Navigation = () => {
  const [isOpen, setIsOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setIsOpen(false), []);

  useEffect(() => {
    if (!isOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      close();
      // The focused link is about to be hidden, so hand focus back.
      menuButtonRef.current?.focus();
    };
    // The menu only exists on small screens, so don't leave it open (and the
    // page unable to scroll) after rotating or widening the window.
    const wideScreen = window.matchMedia("(min-width: 64rem)");
    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", closeOnEscape);
    wideScreen.addEventListener("change", close);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
      wideScreen.removeEventListener("change", close);
    };
  }, [isOpen, close]);

  return (
    <Navbar
      isMenuOpen={isOpen}
      menuButtonRef={menuButtonRef}
      onMenuToggle={() => setIsOpen((current) => !current)}
      onMenuClose={close}
    />
  );
};

export default Navigation;
