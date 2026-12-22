import Link from "next/link";

import { navigationItems } from "../links";
import SocialLinks from "../navbar/social_links";

const Sidebar = ({
  id,
  isOpen,
  onNavigate,
}: {
  id: string;
  isOpen: boolean;
  onNavigate: () => void;
}) => {
  return (
    // Hangs from the bottom of the navbar, so nothing at the top of the page
    // can cover its first link. Hidden links must not take keyboard focus.
    <nav
      id={id}
      aria-label="Main menu"
      inert={!isOpen}
      className={`absolute top-full left-0 h-[calc(100dvh-5rem)] w-full overflow-y-auto bg-zinc-100 px-4 pb-12 transition-[opacity,visibility] duration-150 lg:hidden dark:bg-zinc-900 ${
        isOpen ? "visible opacity-100" : "invisible opacity-0"
      }`}
    >
      <ul className="flex flex-col items-center gap-1 pt-4 text-center text-2xl">
        {navigationItems.map((item) => (
          <li key={item.href} className="w-full">
            <Link
              className="flex min-h-14 items-center justify-center rounded-lg font-bold text-zinc-800 outline-none focus-visible:ring-2 focus-visible:ring-purple-500 dark:text-zinc-200"
              href={item.href}
              onClick={onNavigate}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex justify-center">
        <SocialLinks />
      </div>
    </nav>
  );
};

export default Sidebar;
