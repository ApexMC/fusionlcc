import type { RefObject } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";

import Logo from "./Logo";
import { ModeToggle } from "./theme_selector";
import AuthButton from "./AuthButton";
import SocialLinks from "./social_links";
import { navigationItems } from "../links";
import Sidebar from "../sidebar";

const menuId = "mobile-menu";

const Navbar = ({
  isMenuOpen,
  menuButtonRef,
  onMenuToggle,
  onMenuClose,
}: {
  isMenuOpen: boolean;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  onMenuToggle: () => void;
  onMenuClose: () => void;
}) => {
  const MenuIcon = isMenuOpen ? X : Menu;
  // Account pages have buttons that would show through, but not be tappable.
  const isSolid = usePathname().startsWith("/account") || isMenuOpen;

  return (
    // Above the sticky account menus (z-40), but below open dialogs (z-50).
    <div
      className={`w-full h-20 sticky top-0 z-45 ${
        isSolid
          ? "bg-zinc-100 dark:bg-zinc-900"
          : "bg-linear-to-b from-zinc-100 dark:from-zinc-900 to-transparent"
      }`}
    >
      <div className="container mx-auto px-4 h-full">
        <div className="flex justify-between items-center gap-4 h-full">
          <Logo />
          <ul className="hidden lg:flex lg:items-center text-center gap-x-6 xl:gap-x-12">
            {navigationItems.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="inline-flex min-h-11 items-center font-bold text-zinc-800 dark:text-zinc-200"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex justify-center items-center gap-2 sm:gap-4 h-full">
            {/* On phones these are in the menu, to leave room for larger buttons. */}
            <div className="hidden sm:block">
              <SocialLinks />
            </div>
            <ModeToggle />
            <AuthButton />
            <button
              ref={menuButtonRef}
              type="button"
              aria-label={isMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={isMenuOpen}
              aria-controls={menuId}
              onClick={onMenuToggle}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-zinc-800 outline-none focus-visible:ring-2 focus-visible:ring-purple-500 lg:hidden dark:text-zinc-200"
            >
              <MenuIcon className="size-8" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
      <Sidebar id={menuId} isOpen={isMenuOpen} onNavigate={onMenuClose} />
    </div>
  );
};

export default Navbar;
