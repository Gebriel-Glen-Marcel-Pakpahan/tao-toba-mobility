"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TopNavAuth } from "./TopNavAuth";

export function SiteHeader() {
  const pathname = usePathname();
  const [isStaff, setIsStaff] = useState(false);

  useEffect(() => {
    const sync = () => {
      setIsStaff(Boolean(localStorage.getItem("ttm_staff_token")));
    };
    sync();
    window.addEventListener("ttm-auth-change", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("ttm-auth-change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const isAdminWorkspace = isStaff && pathname.startsWith("/admin");

  return (
    <div className="top-nav-wrap">
      <header className={`top-nav ${isAdminWorkspace ? "top-nav-admin" : ""}`}>
        <div className="top-nav-inner">
          <Link href={isAdminWorkspace ? "/admin" : "/kendaraan"} className="brand-link">
            <img
              src="/images/logo.jpeg"
              alt="Logo Tao Toba Mobility"
              className="brand-logo"
              width={40}
              height={40}
            />
            <div>
              <div className="brand-title">Tao Toba Mobility</div>
              <div className="brand-sub">
                {isAdminWorkspace ? "Panel Sistem Admin" : "Horas! Jelajah Toba Lebih Mudah"}
              </div>
            </div>
          </Link>

          {!isAdminWorkspace && (
            <nav className="nav-links" aria-label="Navigasi utama">
              <Link
                href="/kendaraan"
                className={`nav-pill ${pathname === "/" || pathname.startsWith("/kendaraan") ? "nav-pill-active" : ""}`}
              >
                Katalog
              </Link>
              <Link
                href="/jadwal"
                className={`nav-pill ${pathname.startsWith("/jadwal") ? "nav-pill-active" : ""}`}
              >
                Jadwal
              </Link>
              {isStaff ? (
                <Link href="/admin" className="nav-pill nav-pill-primary">
                  Panel Admin
                </Link>
              ) : (
                <Link
                  href="/pesanan"
                  className={`nav-pill ${pathname.startsWith("/pesanan") ? "nav-pill-active" : ""}`}
                >
                  Pesanan Saya
                </Link>
              )}
              <Link
                href="/panduan-rute"
                className={`nav-pill ${pathname.startsWith("/panduan-rute") ? "nav-pill-active" : ""}`}
              >
                Panduan Rute
              </Link>
              <Link
                href="/syarat-kebijakan"
                className={`nav-pill ${pathname.startsWith("/syarat-kebijakan") ? "nav-pill-active" : ""}`}
              >
                Syarat Sewa
              </Link>
            </nav>
          )}

          <div className="nav-auth-slot">
            <TopNavAuth />
          </div>
        </div>
      </header>
    </div>
  );
}
