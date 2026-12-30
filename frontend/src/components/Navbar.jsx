import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BrandIcon, MenuIcon } from "./Icons.jsx";

const NAV_ITEMS = [
    { id: "dashboard", label: "Dashboard" },
    { id: "control", label: "Bot Control" },
    { id: "logs", label: "Logs" },
    { id: "github", label: "GitHub" },
    { id: "settings", label: "Settings" },
];

function getConnectionMeta(connection) {
    switch (connection) {
        case "connected":
            return { label: "Connected", tone: "connected" };
        case "connecting":
        case "reconnecting":
        case "pairing":
        case "qr":
            return { label: connection.charAt(0).toUpperCase() + connection.slice(1), tone: "connecting" };
        default:
            return { label: "Disconnected", tone: "disconnected" };
    }
}

export default function Navbar({ activeTab, onChangeTab, status, streamConnected }) {
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);
    const [indicator, setIndicator] = useState({ left: 0, width: 0, ready: false });

    const navRef = useRef(null);
    const tabRefs = useRef({});

    const conn = getConnectionMeta(status?.whatsapp?.connection);

    useEffect(() => {
        const onScroll = () => {
            setScrolled(window.scrollY > 12);
        };
        onScroll();
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => window.removeEventListener("scroll", onScroll);
    }, []);

    useLayoutEffect(() => {
        const updateIndicator = () => {
            const navEl = navRef.current;
            const activeEl = tabRefs.current[activeTab];
            if (!navEl || !activeEl) return;
            setIndicator({
                left: activeEl.offsetLeft,
                width: activeEl.offsetWidth,
                ready: true,
            });
        };

        updateIndicator();
        window.addEventListener("resize", updateIndicator);
        return () => window.removeEventListener("resize", updateIndicator);
    }, [activeTab]);

    const selectTab = (id) => {
        onChangeTab(id);
        setDrawerOpen(false);
    };

    return (
        <>
            <header className={`glass-panel topbar ${scrolled ? "scrolled" : ""}`}>
                <div className="brand">
                    <div className="brand-mark">
                        <BrandIcon />
                    </div>
                    <div className="brand-title">
                        <h1>Rayz Bot</h1>
                        <span className="version-tag">v{status?.version || "0.3.0"}</span>
                    </div>
                </div>

                <nav ref={navRef} className="nav-links" aria-label="Navigasi Utama">
                    <span
                        className={`nav-indicator ${indicator.ready ? "ready" : ""}`}
                        style={{
                            width: `${indicator.width}px`,
                            transform: `translateX(${indicator.left}px)`,
                        }}
                        aria-hidden="true"
                    />
                    {NAV_ITEMS.map((item) => (
                        <button
                            key={item.id}
                            ref={(el) => {
                                tabRefs.current[item.id] = el;
                            }}
                            type="button"
                            className={`nav-tab ${activeTab === item.id ? "active" : ""}`}
                            onClick={() => selectTab(item.id)}
                        >
                            {item.label}
                        </button>
                    ))}
                </nav>

                <div className="topbar-meta">
                    <span className={`status-pill ${conn.tone} desktop-only`}>
                        <span className="dot" />
                        {conn.label}
                    </span>

                    <span className={`stream-badge ${streamConnected ? "connected" : "reconnecting"} desktop-only`}>
                        <span className="dot" />
                        {streamConnected ? "Live" : "Syncing"}
                    </span>

                    <button
                        type="button"
                        className="mobile-menu-btn"
                        onClick={() => setDrawerOpen(true)}
                        aria-label="Buka Menu"
                    >
                        <MenuIcon />
                    </button>
                </div>
            </header>

            {drawerOpen && (
                <div className="mobile-drawer-backdrop" onClick={() => setDrawerOpen(false)}>
                    <aside className="mobile-drawer" onClick={(e) => e.stopPropagation()}>
                        <div className="section-head" style={{ marginBottom: 8 }}>
                            <span className="section-title">Navigasi</span>
                            <button type="button" className="icon-btn" onClick={() => setDrawerOpen(false)}>
                                Tutup
                            </button>
                        </div>

                        {NAV_ITEMS.map((item) => (
                            <button
                                key={item.id}
                                type="button"
                                className={`nav-tab ${activeTab === item.id ? "active" : ""}`}
                                onClick={() => selectTab(item.id)}
                            >
                                {item.label}
                            </button>
                        ))}

                        <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
                            <span className={`status-pill ${conn.tone}`}>
                                <span className="dot" />
                                WhatsApp: {conn.label}
                            </span>
                        </div>
                    </aside>
                </div>
            )}
        </>
    );
}
