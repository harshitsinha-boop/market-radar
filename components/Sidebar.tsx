"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/", label: "Radar" },
  { href: "/funding", label: "Funding" },
  { href: "/jobs", label: "Jobs" },
  { href: "/stories", label: "Stories" },
  { href: "/brief", label: "Weekly brief" },
  { href: "/admin", label: "Admin", private: true },
];

export default function Sidebar({ demo }: { demo: boolean }) {
  const path = usePathname();
  return (
    <aside
      className="sidebar sidebar-dark sidebar-fixed border-end d-none d-lg-flex"
      style={{ width: 256, flexDirection: "column" }}
    >
      <div className="sidebar-header border-bottom px-3 py-3">
        <span className="fw-bold fs-5">📡 Market Radar</span>
      </div>
      <ul className="sidebar-nav list-unstyled mt-2">
        {NAV.filter((n) => !(demo && n.private)).map((n) => {
          const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
          return (
            <li className="nav-item" key={n.href}>
              <Link className={`nav-link${active ? " active" : ""}`} href={n.href}>
                {n.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
