type NavigationItem = {
  href: string
  label: string
  showInFooter: boolean
}

export const navigationItems = [
  { href: "/", label: "Home", showInFooter: false },
  { href: "/classes", label: "Classes", showInFooter: true },
  { href: "/staff", label: "Staff", showInFooter: true },
  { href: "/faq", label: "FAQ", showInFooter: true },
  {
    href: "/competitive-cheer",
    label: "Competitive Cheer",
    showInFooter: true,
  },
  // The footer already has its own Contact Us button.
  { href: "/contact", label: "Contact", showInFooter: false },
] satisfies NavigationItem[]

export const footerNavigationItems = [
  ...navigationItems.filter((item) => item.showInFooter),
  { href: "/privacy-policy", label: "Privacy Policy", showInFooter: true },
] satisfies NavigationItem[]
