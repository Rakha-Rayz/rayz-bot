import React, { useState } from "react";
import Navbar from "./components/Navbar.jsx";
import OverviewGrid from "./components/OverviewGrid.jsx";
import BotControls from "./components/BotControls.jsx";
import BotControlPage from "./components/BotControlPage.jsx";
import LogViewer from "./components/LogViewer.jsx";
import GitHubPage from "./components/GitHubPage.jsx";
import SettingsPage from "./components/SettingsPage.jsx";
import { useBotStatus } from "./hooks/useBotStatus.js";
import { useLiveLogs } from "./hooks/useLiveLogs.js";

export default function App() {
    const [authenticated] = useState(true);
    const [activeTab, setActiveTab] = useState("dashboard");

    const {
        status,
        streamConnected,
        actionLoading,
        actionError,
        actionSuccess,
        startBot,
        stopBot,
        restartBot,
        waLogin,
        waLogout,
        waRelogin,
        updateVersion,
    } = useBotStatus(authenticated);

    const {
        logs,
        source,
        setSource,
        streamState,
        paused,
        togglePause,
        clearView,
    } = useLiveLogs(authenticated);

    return (
        <>
            <div className="ambient-canvas" aria-hidden="true">
                <span className="ambient-orb orb-1" />
                <span className="ambient-orb orb-2" />
                <span className="ambient-orb orb-3" />
            </div>

            <main className="app-shell">
                <Navbar
                    activeTab={activeTab}
                    onChangeTab={setActiveTab}
                    status={status}
                    streamConnected={streamConnected}
                />

                <div key={activeTab} className="tab-stage">
                    {activeTab === "dashboard" && (
                        <>
                            <div className="dashboard-top">
                                <OverviewGrid status={status} />
                                <BotControls
                                    status={status}
                                    actionLoading={actionLoading}
                                    actionError={actionError}
                                    onStart={startBot}
                                    onStop={stopBot}
                                    onRestart={restartBot}
                                />
                            </div>

                            <LogViewer
                                logs={logs}
                                source={source}
                                setSource={setSource}
                                streamState={streamState}
                                paused={paused}
                                onTogglePause={togglePause}
                                onClearView={clearView}
                                compact
                            />
                        </>
                    )}

                    {activeTab === "control" && (
                        <BotControlPage
                            status={status}
                            actionLoading={actionLoading}
                            actionError={actionError}
                            actionSuccess={actionSuccess}
                            onStart={startBot}
                            onStop={stopBot}
                            onRestart={restartBot}
                            onWaLogin={waLogin}
                            onWaLogout={waLogout}
                            onWaRelogin={waRelogin}
                            onUpdateVersion={updateVersion}
                        />
                    )}

                    {activeTab === "logs" && (
                        <LogViewer
                            logs={logs}
                            source={source}
                            setSource={setSource}
                            streamState={streamState}
                            paused={paused}
                            onTogglePause={togglePause}
                            onClearView={clearView}
                        />
                    )}

                    {activeTab === "github" && <GitHubPage />}

                    {activeTab === "settings" && <SettingsPage />}
                </div>
            </main>
        </>
    );
}
