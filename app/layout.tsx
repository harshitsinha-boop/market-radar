import type { Metadata } from "next";
import "@coreui/coreui/dist/css/coreui.min.css";
import "./globals.css";
import Sidebar from "@/components/Sidebar";
import { config } from "@/lib/config";

export const metadata: Metadata = {
  title: "Market & Hiring Radar",
  description: "Weekly GTM-intelligence radar: which companies to target, why now, what to send.",
};

export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-coreui-theme="light">
      <body>
        <Sidebar demo={config.demoMode} />
        <div className="wrapper d-flex flex-column min-vh-100">
          <header className="header header-sticky p-0 mb-4">
            <div className="container-fluid border-bottom px-4 py-2 d-flex align-items-center justify-content-between">
              <strong>Market &amp; Hiring Radar</strong>
              {config.demoMode ? (
                <span className="badge text-bg-warning">Demo snapshot · sanitized</span>
              ) : (
                <span className="badge text-bg-secondary">Private</span>
              )}
            </div>
          </header>
          <div className="body flex-grow-1">
            <main className="container-lg px-4 pb-5">{children}</main>
          </div>
          <footer className="footer px-4 small text-body-secondary">
            UI by <a href="https://coreui.io">CoreUI</a> (MIT) · public business info only
          </footer>
        </div>
      </body>
    </html>
  );
}
