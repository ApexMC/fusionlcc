"use client";
import { useSelectedLayoutSegment } from "next/navigation";

// Left off account pages: they are short enough that the map loads even when
// nobody scrolls to it, and it was over a third of what the dashboard downloads.
// The address beside it still links to directions.
export default function FooterMap() {
  // The first part of the route, because the footer sits in the root layout.
  const section = useSelectedLayoutSegment();

  if (section === "account") return null;

  return (
    <iframe
      src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3146.707103994628!2d-86.75748580987452!3d37.937242089047814!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x886efdb65aa1b891%3A0x511c8f60edb5e7c9!2sFusion!5e0!3m2!1sen!2sus!4v1779291902757!5m2!1sen!2sus"
      width="200"
      height="200"
      style={{ border: 2, borderColor: "#545454", borderRadius: 12, borderStyle: "solid" }}
      allowFullScreen={false}
      loading="lazy"
      title="Map to Limitless Cheer & Gymnastics in Tell City, Indiana"
      referrerPolicy="no-referrer-when-downgrade"
    />
  );
}
