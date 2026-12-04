import { Suspense, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import Icon from "../shared/ui/Icon.jsx";
import { usePreferences } from "../features/settings/model/PreferencesContext";
import { useMarketWorkspace } from "../features/market/model/MarketWorkspaceContext";
import FavoritesDialog from "../features/market/components/FavoritesDialog.jsx";
import AboutDialog from "./AboutDialog.jsx";
import QuickSwitcher from "./QuickSwitcher";
import RouteErrorBoundary from "./RouteErrorBoundary.jsx";
import { AccountStatus } from "../features/trading/components/AccountBar.jsx";
import { useLocalConfig } from "../shared/lib/LocalConfig";
import ConnectionStatus from "../features/settings/components/ConnectionStatus.jsx";
import AlertsMenu from "./AlertsMenu";
import { ThemeContext } from "../shared/ui/ThemeContext";
import ThemeSwitch from "../shared/ui/ThemeSwitch";
import { WorkspaceLayoutContext } from "../shared/ui/WorkspaceLayoutContext";
import { useDataService } from "../features/settings/model/DataServiceContext";

export default function AppShell() {
  const { compact, theme, setTheme, workspaceLayout, setWorkspaceLayout } =
    usePreferences();
  const storage = useLocalConfig();
  const dataService = useDataService();
  const { lastViewedSymbol, favoritesOpen, setFocus } = useMarketWorkspace();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [aboutOpen, setAboutOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [toast, setToast] = useState("");
  const isMarket = pathname.startsWith("/market");
  const isTrading = pathname.startsWith("/trade");
  let pageTitle =
    {
      "/": "市场总览",
      "/assistant": "Agent 助手",
      "/settings": "设置",
      "/accounts": "交易账户",
    }[pathname] || "页面未找到";
  if (isMarket) pageTitle = "合约看盘";
  if (isTrading) pageTitle = "交易";
  const navClass = ({ isActive }) => `nav-item ${isActive ? "active" : ""}`;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    return () => delete document.documentElement.dataset.theme;
  }, [theme]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const onKeyDown = (event) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k" &&
        !favoritesOpen &&
        !aboutOpen
      ) {
        event.preventDefault();
        setSwitcherOpen((current) => !current);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [favoritesOpen, aboutOpen]);
  return (
    <ThemeContext value={theme}>
      <WorkspaceLayoutContext
        value={{
          layout: workspaceLayout,
          change: setWorkspaceLayout,
          disabled: storage.loading || storage.pending || storage.blocked,
        }}
      >
        <div
          className={`app-shell ${compact ? "compact" : ""}`}
          data-theme={theme}
        >
          <nav className="sidebar" aria-label="主导航">
            <NavLink
              className="brand-mark"
              to="/"
              aria-label="潮汐工作台首页"
              onClick={() => setFocus(false)}
            >
              <svg viewBox="0 0 36 36" fill="currentColor" aria-hidden="true">
                <path d="M4 24 16 4h8L12 24zm12 8L28 12h7L23 32z" />
              </svg>
            </NavLink>
            <div className="nav-main">
              <NavLink
                to="/"
                end
                className={navClass}
                onClick={() => setFocus(false)}
              >
                <Icon name="grid" size={21} />
                <span>工作台</span>
              </NavLink>
              <NavLink
                to={`/market/${encodeURIComponent(lastViewedSymbol)}`}
                className={`nav-item ${isMarket ? "active" : ""}`}
                aria-current={isMarket ? "page" : undefined}
              >
                <Icon name="chart" size={21} />
                <span>看盘</span>
              </NavLink>
              <NavLink
                to="/trade"
                className={`nav-item ${isTrading ? "active" : ""}`}
                aria-current={isTrading ? "page" : undefined}
              >
                <Icon name="trade" size={21} />
                <span>交易</span>
              </NavLink>
              <NavLink to="/accounts" className={navClass}>
                <Icon name="wallet" size={21} />
                <span>账户</span>
              </NavLink>
              <NavLink to="/assistant" className={navClass}>
                <Icon name="agent" size={22} />
                <span>助手</span>
              </NavLink>
            </div>
            <div className="nav-bottom">
              <button
                className="nav-item"
                aria-label="使用帮助"
                onClick={() => setAboutOpen(true)}
              >
                <Icon name="book" size={21} />
              </button>
              <NavLink to="/settings" className={navClass} aria-label="设置">
                <Icon name="settings" size={21} />
                <span>设置</span>
              </NavLink>
            </div>
          </nav>
          <div className="app-main">
            <header className="topbar">
              <div className="wordmark">
                潮汐<span>TIDE</span>
                <i />
              </div>
              <div className="breadcrumb">
                <strong>{pageTitle}</strong>
              </div>
              <button
                type="button"
                className="topbar-jump"
                aria-label="全局快速跳转"
                onClick={() => setSwitcherOpen(true)}
              >
                <Icon name="search" size={14} />
                <span>搜索合约 / 研究工具</span>
                <kbd>⌘K</kbd>
              </button>
              <div className="topbar-right">
                <div className="topbar-status-group">
                  <ConnectionStatus />
                  <span className="demo-badge">
                    <span className="status-dot" />
                    {dataService?.available
                      ? dataService.status?.phase === "connected"
                        ? "天勤数据"
                        : "行情未连接"
                      : "模拟数据"}
                  </span>
                </div>
                {(storage.loading || storage.pending) && (
                  <span className="snapshot" role="status">
                    {storage.loading ? "读取中…" : "保存中…"}
                  </span>
                )}
                <AlertsMenu />
                <AccountStatus manage={() => navigate("/accounts")} />
                <ThemeSwitch
                  theme={theme}
                  change={setTheme}
                  disabled={
                    storage.loading || storage.pending || storage.blocked
                  }
                />
                <button
                  className="icon-button"
                  aria-label="查看使用帮助"
                  onClick={() => setAboutOpen(true)}
                >
                  <Icon name="info" size={17} />
                </button>
              </div>
            </header>
            {storage.error && !favoritesOpen && (
              <div className="config-save-error" role="alert">
                {storage.error}
                <button
                  className="text-button"
                  onClick={() => navigate("/settings?section=workspace")}
                >
                  工作区设置
                </button>
              </div>
            )}
            <RouteErrorBoundary resetKey={pathname}>
              <Suspense fallback={<main role="status">正在加载页面…</main>}>
                <Outlet />
              </Suspense>
            </RouteErrorBoundary>
          </div>
          {favoritesOpen && (
            <FavoritesDialog
              onComplete={() => {
                if (!storage.error) setToast("自选列表已更新");
              }}
            />
          )}
          {aboutOpen && <AboutDialog close={() => setAboutOpen(false)} />}
          {switcherOpen && (
            <QuickSwitcher close={() => setSwitcherOpen(false)} />
          )}
          {toast && (
            <div className="toast" role="status">
              <Icon name="check" size={16} />
              {toast}
            </div>
          )}
        </div>
      </WorkspaceLayoutContext>
    </ThemeContext>
  );
}
