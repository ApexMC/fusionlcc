import Link from "next/link";

import { footerNavigationItems } from "@/components/navigation/links";
import { BUSINESS_EMAIL, BUSINESS_MAP_URL, BUSINESS_PHONE } from "@/lib/site";

const Footer = () => {
  return (
    <footer className="border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-black">
      <div className="mx-auto px-6 sm:px-24 py-8 grid gap-12 md:gap-20 md:grid-cols-2">
        
        {/* Brand */}
        <div className="flex flex-col md:flex-row items-center justify-center gap-8">
          <iframe 
            src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3146.707103994628!2d-86.75748580987452!3d37.937242089047814!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x886efdb65aa1b891%3A0x511c8f60edb5e7c9!2sFusion!5e0!3m2!1sen!2sus!4v1779291902757!5m2!1sen!2sus"
            width="200" 
            height="200" 
            style={{ border: 2, borderColor: '#545454', borderRadius: 12, borderStyle: 'solid' }} 
            allowFullScreen={false} 
            loading="lazy"
            title="Map to Limitless Cheer & Gymnastics in Tell City, Indiana"
            referrerPolicy="no-referrer-when-downgrade">
          </iframe>

          <div className="flex flex-col items-center justify-center">
            <h3 className="text-2xl font-semibold text-center tracking-tight text-zinc-900 dark:text-zinc-50">
              Fusion - Limitless Cheer Co.
            </h3>
            <a href="/contact" className="mt-4 inline-flex min-h-11 items-center px-4 py-2 font-bold bg-linear-to-r from-purple-700 to-purple-500 text-white rounded hover:from-purple-500 hover:to-purple-700 transition hover:border hover:border-purple-600">
              Contact Us
            </a>
            <address className="text-center not-italic text-zinc-700 dark:text-zinc-200 mt-4">
              <a
                href={BUSINESS_MAP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center hover:text-purple-600 transition"
              >
                218 US Highway 66, Tell City, IN 47586
              </a>
              {BUSINESS_PHONE ? (
                <a
                  href={`tel:${BUSINESS_PHONE.replace(/[^0-9+]/g, "")}`}
                  className="flex min-h-11 items-center justify-center hover:text-purple-600 transition"
                >
                  {BUSINESS_PHONE}
                </a>
              ) : null}
              {BUSINESS_EMAIL ? (
                <a
                  href={`mailto:${BUSINESS_EMAIL}`}
                  className="flex min-h-11 items-center justify-center hover:text-purple-600 transition"
                >
                  {BUSINESS_EMAIL}
                </a>
              ) : null}
            </address>
          </div>
        </div>

        {/* Navigation */}
        <div className="flex flex-col items-center justify-center">
          <h4 className="text-sm font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-200">
            Explore
          </h4>
          <ul className="mt-4 text-sm text-zinc-700 dark:text-zinc-200 text-center md:text-start">
            {footerNavigationItems.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="inline-flex min-h-11 items-center hover:text-purple-600 transition md:min-h-8"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-zinc-200 dark:border-zinc-800 py-6 text-center text-sm text-zinc-700 dark:text-zinc-200">
        © {new Date().getFullYear()} Limitless Cheer Co. All rights reserved.
      </div>
    </footer>
  );
};

export default Footer;
