import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Coins,
  Compass,
  Grid2X2,
  Layers3,
  LogOut,
  Moon,
  RefreshCw,
  Settings2,
  Sun,
  X,
} from "./icons.jsx";
import { loadCourseCatalog } from "../services/courseCatalog.js";

import LoginScreen from './LoginScreen.jsx';
import OfficialSignInGate from './OfficialSignInGate.jsx';
import { localWorkshop, loadLearningAccount, offlinePreview } from "../services/learningAccount.js";
import { courseClient } from '../services/courseClient.js';
import Home from "./Home.jsx";
import kxClassMark from '../assets/kx-class-mark.png';
import { UserAvatar } from './CourseParts.jsx';

const CourseRun = lazy(() => import('./CourseRun.jsx'));
const CatalogWorkspace = lazy(() => import('./CatalogWorkspace.jsx'));
const CourseDetail = lazy(() => import('./CourseDetail.jsx'));
const LearningView = lazy(() => import('./LearningView.jsx'));
const WorksView = lazy(() => import('./WorksView.jsx'));

function stored(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
function initialFavorites() {
  try {
    const ids = JSON.parse(stored("kuaixue-favorites", "[]"));
    return new Set(
      Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [],
    );
  } catch {
    return new Set();
  }
}
function initialRecent() {
  try {
    const value = JSON.parse(stored('kuaixue-recent-course', 'null'));
    if (!value || typeof value !== 'object' || typeof value.id !== 'string' || typeof value.versionId !== 'string') return null;
    return value;
  } catch { return null; }
}
export default function App() {
  const [account, setAccount] = useState(null);
  const [recoveryDrafts, setRecoveryDrafts] = useState([]);
  const [closeRevision, setCloseRevision] = useState(0);
  const closeHandlerRef = useRef(null);
  const live = window.location.protocol === 'kuaixue:';
  async function enterDemo() {
    const demo = await loadLearningAccount();
    if (demo.demo !== true) throw new Error('演示账户暂不可用。');
    setAccount(demo);
  }
  useEffect(() => {
    let active = true;
    window.kuaixueDesktop?.recovery?.list?.().then(items => {
      if (active && Array.isArray(items)) setRecoveryDrafts(items);
    }).catch(() => {});
    const stopRequest = window.kuaixueDesktop?.app?.onCloseRequest?.(async () => {
      try {
        const result = closeHandlerRef.current ? await closeHandlerRef.current() : {ok:true};
        await window.kuaixueDesktop?.app?.closeResult?.(result || {ok:true});
      } catch (error) {
        await window.kuaixueDesktop?.app?.closeResult?.({ok:false,message:error.message || '退出前保存失败'});
      }
    });
    const stopCancelled = window.kuaixueDesktop?.app?.onCloseCancelled?.(() => setCloseRevision(value => value + 1));
    return () => { active = false; stopRequest?.(); stopCancelled?.(); };
  }, []);
  if (!account && live) return <OfficialSignInGate onSignedIn={setAccount} />;
  if (!account) return <LoginScreen
    onDemo={!live && offlinePreview ? enterDemo : undefined}
  />;
  return <Classroom initialAccount={account} onSignedOut={() => setAccount(null)}
    registerCloseHandler={handler => { closeHandlerRef.current = handler; }}
    recoveryDrafts={recoveryDrafts} setRecoveryDrafts={setRecoveryDrafts} closeRevision={closeRevision} />;
}

function Classroom({ initialAccount, onSignedOut, registerCloseHandler, recoveryDrafts, setRecoveryDrafts, closeRevision }) {
  const [theme, setTheme] = useState(() =>
    stored("kuaixue-theme", "dark") === "light" ? "light" : "dark",
  );
  const [route, setRoute] = useState(() => window.location.hash === '#account' ? 'learning' : 'home');
  const [run, setRun] = useState(null);
  const [pendingRoute, setPendingRoute] = useState(null);
  const saveBeforeLeaving = useRef(null);
  const saveDraftBeforeClose = useRef(null);
  const [recent, setRecent] = useState(initialRecent);
  const [recoveringDraft, setRecoveringDraft] = useState('');
  const [course, setCourse] = useState(null);
  const [saved, setSaved] = useState(initialFavorites);
  const [search, setSearch] = useState("");
  const [librarySearch, setLibrarySearch] = useState({ revision: 0, query: "" });
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [updateState, setUpdateState] = useState({status:'idle', message:'', percent:0});
  const [clientVersion, setClientVersion] = useState(window.kuaixueDesktop?.version || '0.1.4');
  const [notice, setNotice] = useState("");
  const [catalog, setCatalog] = useState({ courses: [], loading: true });
  const [reload, setReload] = useState(0);
  const settingsPanelRef = useRef(null),
    settingsTriggerRef = useRef(null),
    searchInputRef = useRef(null),
    returnFocus = useRef(null),
    leaveDialogStayRef = useRef(null);
  const [learning, setLearning] = useState({ account: initialAccount });
  const accountRequest = useRef(null);
  const favoritesSyncedUser = useRef('');
  async function readAccount() {
    accountRequest.current?.abort();
    const controller = new AbortController();
    accountRequest.current = controller;
    setLearning(previous => ({ ...previous, loading: true, error: null }));
    try {
      const account = await loadLearningAccount({ signal: controller.signal });
      if (!controller.signal.aborted) setLearning({ account, error: account.offline ? account.error : null });
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error.status === 401) { onSignedOut(); return; }
      setLearning(previous => ({ ...previous, loading: false, error: error.message || '账户读取失败。' }));
    }
  }
  async function leaveAccount() {
    accountRequest.current?.abort();
    if (!initialAccount.demo) {
      try { await courseClient.signOut(); }
      catch (error) {
        if (error.status !== 401) { setNotice('登出未确认，请重试。'); return; }
      }
    }
    onSignedOut();
  }
  useEffect(() => {
    void readAccount();
    const refresh = () => {
      if (document.visibilityState !== 'visible' || navigator.onLine === false) return;
      void readAccount();
    };
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = window.setInterval(refresh, 180_000);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.clearInterval(timer);
      accountRequest.current?.abort();
    };
  }, []);
  useEffect(() => {
    registerCloseHandler?.(async () => {
      try {
        if (run) await saveDraftBeforeClose.current?.();
        const saved = run ? await saveBeforeLeaving.current?.({allowEmpty:true}) : true;
        return saved === false
          ? {ok:false,message:'最新修改已写入本机恢复草稿，但云端保存尚未确认。'}
          : {ok:true};
      } catch (error) {
        return {ok:false,message:error.message || '退出前保存失败'};
      }
    });
    return () => registerCloseHandler?.(null);
  }, [run, registerCloseHandler]);
  useEffect(() => {
    if (!run || window.kuaixueDesktop?.app?.onCloseRequest) return undefined;
    const protect = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [run]);
  useEffect(() => {
    if (!closeRevision) return;
    setNotice('已取消关闭，请先保存作品或确认放弃修改。');
  }, [closeRevision]);
  function rememberRecent(item, mode = '') {
    if (!item?.id || !item?.versionId) return;
    const value = {id:item.id,versionId:item.versionId,title:item.title || '最近课程',
      thumbnailUrl:item.thumbnailUrl || '',mode:mode || recent?.mode || '',updatedAt:Date.now()};
    setRecent(value);
    try { localStorage.setItem('kuaixue-recent-course',JSON.stringify(value)); } catch {}
  }
  function leaveRun() {
    if (run?.lease) void localWorkshop.closeVibe(run.lease).catch(() => {});
    setRun(null);
  }
  function performGoto(next) {
    returnFocus.current = null;
    setPendingRoute(null);
    setSearchOpen(false);
    setSettingsOpen(false);
    leaveRun();
    setCourse(null);
    setRoute(next);
  }
  async function goto(next) {
    if (run) {
      setPendingRoute(next);
      return;
    }
    performGoto(next);
  }
  async function confirmGoto() {
    if (!pendingRoute) return;
    if (!(await saveBeforeLeaving.current?.())) return;
    performGoto(pendingRoute);
  }
  useEffect(() => {
    if (!localWorkshop) return;
    const refresh = () => setReload(n => n + 1);
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);
  function showAllMatches(query) {
    setLibrarySearch((previous) => ({ revision: previous.revision + 1, query }));
    goto("library");
  }
  function open(item, target) {
    returnFocus.current = target;
    setSearchOpen(false);
    setSettingsOpen(false);
    rememberRecent(item);
    setCourse(item);
  }
  async function restoreDraft(draft) {
    if (!draft || recoveringDraft) return;
    if (!courseClient) { setNotice('当前版本无法连接课程服务，暂时不能恢复云端工作区。'); return; }
    const key = draft.runId + '/' + draft.mode;
    setRecoveringDraft(key);
    try {
      const resumed = await courseClient.start(draft.courseId, draft.versionId, draft.mode);
      const runValue = draft.mode === 'CANVAS' && draft.work ? {...resumed, work:draft.work, recoveryDraftId:key} : resumed;
      setCourse({id:resumed.course.id,versionId:resumed.course.versionId,title:resumed.course.title});
      setRun(runValue);
      rememberRecent(resumed.course, resumed.mode);
      setNotice('已从本机恢复草稿，请确认内容后保存。');
    } catch (error) {
      setNotice(error.message || '恢复草稿失败');
    } finally {
      setRecoveringDraft('');
    }
  }
  async function dismissDraft(draft) {
    try {
      await window.kuaixueDesktop?.recovery?.clear?.({runId:draft.runId,mode:draft.mode});
      setRecoveryDrafts(items => items.filter(item => !(item.runId === draft.runId && item.mode === draft.mode)));
    } catch (error) { setNotice(error.message || '无法删除恢复草稿'); }
  }
  function openRecent() {
    const item = catalog.courses.find(course => course.id === recent?.id);
    if (item) open(item);
    else setNotice('最近课程暂未出现在当前目录中，请稍后刷新。');
  }
  function close() {
    if (run) { leaveRun(); return; }
    setCourse(null);
  }
  function toggle(id) {
    const wasSaved=saved.has(id);
    setSaved((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if(courseClient?.setFavorite)void courseClient.setFavorite(id,!wasSaved).catch(error=>{
      setSaved(previous=>{const next=new Set(previous);if(wasSaved)next.add(id);else next.delete(id);return next;});
      setNotice('收藏同步失败：'+(error.message||'请稍后重试'));
    });
  }
  function retry() {
    setReload((n) => n + 1);
  }
  async function checkForUpdates() {
    const updates = window.kuaixueDesktop?.updates;
    if (!updates) return;
    try {
      setUpdateState(state => ({...state, status:'checking', message:'正在检查更新'}));
      const state = await updates.check();
      if (state) setUpdateState(state);
    } catch (error) {
      setUpdateState({status:'error', message:error.message || '检查更新失败'});
    }
  }
  async function downloadUpdate() {
    try {
      const state = await window.kuaixueDesktop?.updates?.download();
      if (state) setUpdateState(state);
    } catch (error) {
      setUpdateState({status:'error', message:error.message || '下载更新失败'});
    }
  }
  async function installUpdate() {
    try {
      if (run && !(await saveBeforeLeaving.current?.({allowEmpty:true}))) return;
      await window.kuaixueDesktop?.updates?.install();
    } catch (error) {
      setUpdateState({status:'error', message:error.message || '安装更新失败'});
    }
  }
  async function exportDiagnostics() {
    try {
      const result = await window.kuaixueDesktop?.diagnostics?.export();
      if (result?.canceled === false) setNotice('诊断日志已导出');
    } catch (error) { setNotice(error.message || '诊断日志导出失败'); }
  }
  useEffect(() => {
    window.kuaixueDesktop?.app?.getVersion?.().then(version => { if (typeof version === 'string' && version) setClientVersion(version); }).catch(() => {});
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem("kuaixue-theme", theme);
    } catch {}
    window.kuaixueDesktop?.setTheme?.(theme);
  }, [theme]);
  useEffect(() => {
    const updates = window.kuaixueDesktop?.updates;
    if (!updates) {
      setUpdateState({status:'disabled', message:'仅桌面安装版支持更新'});
      return undefined;
    }
    let active = true;
    updates.state().then(state => { if (active && state) setUpdateState(state); }).catch(() => {});
    const stop = updates.onState(state => { if (active && state) setUpdateState(state); });
    return () => { active = false; stop?.(); };
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem("kuaixue-favorites", JSON.stringify([...saved]));
    } catch {}
  }, [saved]);
  useEffect(() => {
    const userId=learning.account?.user?.id;
    if(!userId||!courseClient?.favorites||favoritesSyncedUser.current===userId)return undefined;
    favoritesSyncedUser.current=userId;
    let active=true;
    courseClient.favorites().then(async remote=>{
      if(!active)return;
      const migrationKey='kuaixue-favorites-synced:'+userId;
      let migrated=false;
      try { migrated=localStorage.getItem(migrationKey)==='1'; } catch {}
      if(!migrated){
        const local=[...saved];
        await Promise.all(local.map(id=>courseClient.setFavorite(id,true).catch(()=>{})));
        setSaved(previous=>new Set([...previous,...remote]));
        try { localStorage.setItem(migrationKey,'1'); } catch {}
      }else setSaved(new Set(remote));
    }).catch(()=>{favoritesSyncedUser.current='';});
    return ()=>{active=false;};
  },[learning.account?.user?.id]);
  useEffect(() => {
    const controller = new AbortController();
    setCatalog((c) => ({ ...c, loading: true, error: null }));
    loadCourseCatalog({ signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setCatalog({ ...data, loading: false });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setCatalog({ courses: [], loading: false, error });
      });
    return () => controller.abort();
  }, [reload]);
  useEffect(() => {
    if (!course && returnFocus.current) {
      returnFocus.current.focus({ preventScroll: true });
      returnFocus.current = null;
      setSearchOpen(false);
    }
  }, [course]);
  useEffect(() => {
    if (!pendingRoute) return;
    leaveDialogStayRef.current?.focus({ preventScroll: true });
    function escape(e) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setPendingRoute(null);
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [pendingRoute]);
  useEffect(() => {
    if (!course || run) return;
    function escape(e) {
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        !document.querySelector("dialog[open]") &&
        !settingsOpen
      )
        close();
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [course, run, settingsOpen]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!settingsOpen) return;
    settingsPanelRef.current?.querySelector('[aria-pressed="true"]')?.focus();
    function outside(e) {
      if (
        !settingsPanelRef.current?.contains(e.target) &&
        !settingsTriggerRef.current?.contains(e.target)
      )
        setSettingsOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [settingsOpen]);
  const controls = [
    ["首页", Compass, () => goto("home"), route === "home"],
    ["课程库", Grid2X2, () => goto("library"), route === "library"],
    ["我的学习", BookOpen, () => goto("learning"), route === "learning"],
    ["我的作品", Layers3, () => goto("works"), route === "works"],
  ];
  return (
    <div
      className="desktop"
      data-theme={theme}
      data-view={run ? 'workspace' : course ? "detail" : route}
    >
      <aside className="rail" aria-label="应用导航">
        <button
          className="brand"
          title="快学课堂首页"
          aria-label="快学课堂首页"
          onClick={() => goto("home")}
        >
          <img src={kxClassMark} alt="" draggable={false}/>
        </button>
        <nav>
          {controls.map(([label, Icon, action, active]) => (
            <button
              key={label}
              className="rail-btn"
              aria-label={label}
              title={label}
              aria-current={active ? "page" : undefined}
              onClick={action}
            >
              <Icon size={21} />
            </button>
          ))}
        </nav>
        <div className="rail-bottom">
          <div className="rail-account">
            <div className="rail-points" aria-live="polite" title="当前积分">
              <Coins size={17} aria-hidden="true" />
              <span className="rail-points-total">{learning.loading ? '读取中' : learning.account?.points == null ? '—' : learning.account.points.toLocaleString('zh-CN')}</span>
            </div>
            <button
              className="avatar"
              aria-label="我的账户"
              title="我的账户"
              onClick={() => goto("learning")}
            >
              <UserAvatar user={learning.account?.user}/>
            </button>
            <button
              className="rail-account-logout"
              aria-label={initialAccount.demo ? '退出演示' : '退出账号'}
              title={initialAccount.demo ? '退出演示' : '退出账号'}
              onClick={() => void leaveAccount()}
            >
              <LogOut size={14} aria-hidden="true" />
              <span>{initialAccount.demo ? '退出演示' : '退出账号'}</span>
            </button>
          </div>
        </div>
      </aside>
      <div className="window-drag" aria-hidden="true" />
      <div className="window-tools">
        <button title="刷新课程目录" aria-label="刷新课程目录" onClick={retry}>
          <RefreshCw size={15} />
        </button>
        <div
          className="settings-anchor"
          onKeyDown={(event) => {
            if (!settingsOpen || event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            setSettingsOpen(false);
            settingsTriggerRef.current?.focus({ preventScroll: true });
          }}
        >
          <button
            ref={settingsTriggerRef}
            className="theme-toggle"
            type="button"
            aria-label="设置"
            title="设置"
            aria-haspopup="dialog"
            aria-expanded={settingsOpen}
            aria-controls="client-settings"
            onClick={() => setSettingsOpen((open) => !open)}
          >
            <Settings2 size={16} />
          </button>
          <section
            ref={settingsPanelRef}
            id="client-settings"
            className="settings-popover"
            role="dialog"
            aria-label="设置"
            hidden={!settingsOpen}
          >
            <header>设置</header>
            <div className="settings-row">
              <div>
                <strong>外观</strong>
              </div>
              <div className="theme-options" role="group" aria-label="外观主题">
                <button
                  type="button"
                  aria-pressed={theme === "light"}
                  onClick={() => setTheme("light")}
                >
                  <Sun size={13} />
                  浅色
                </button>
                <button
                  type="button"
                  aria-pressed={theme === "dark"}
                  onClick={() => setTheme("dark")}
                >
                  <Moon size={13} />
                  深色
                </button>
              </div>
            </div>
            <div className="settings-row">
              <strong>课程目录</strong>
              <span
                className={`settings-source ${catalog.source === "service" && !catalog.error ? "is-service" : ""}`}
              >
                <i />
                {catalog.loading
                  ? "读取中"
                  : catalog.error
                    ? "不可用"
                    : catalog.source === "cache"
                      ? "离线缓存"
                      : catalog.source === "service"
                        ? "服务端"
                        : "演示数据"}
              </span>
            </div>
            <div className="settings-row settings-update-row">
              <strong>自动更新</strong>
              <div className="settings-update-actions">
                <span className={`settings-update-status is-${updateState.status}`} role="status">
                  {updateState.status === 'downloading'
                    ? `下载中 ${Math.round(updateState.percent || 0)}%`
                    : updateState.status === 'checking'
                      ? '检查中'
                      : updateState.status === 'downloaded'
                        ? '待安装'
                        : updateState.status === 'available'
                          ? '有新版'
                          : updateState.status === 'deferred'
                            ? '暂缓推送'
                            : updateState.status === 'up-to-date'
                              ? '已最新'
                              : updateState.status === 'error'
                                ? '检查失败'
                                : updateState.status === 'installing'
                                  ? '安装中'
                                  : updateState.status === 'disabled'
                                    ? '已停用'
                                    : '自动检查'}
                </span>
                <button
                  type="button"
                  disabled={!['idle','up-to-date','error','available','deferred','downloaded'].includes(updateState.status)}
                  onClick={() => updateState.status === 'downloaded' ? void installUpdate()
                    : updateState.canDownload ? void downloadUpdate()
                    : void checkForUpdates()}
                >
                  {updateState.status === 'downloaded' ? '重启安装'
                    : updateState.canDownload ? '下载更新'
                    : '检查更新'}
                </button>
              </div>
            </div>
            <div className="settings-row">
              <strong>更新通道</strong>
              <span>{updateState.channel === 'beta' ? '测试版' : '稳定版'}</span>
            </div>
            <div className="settings-row">
              <strong>客户端版本</strong>
              <span>{clientVersion}</span>
            </div>
            <div className="settings-row">
              <strong>故障诊断</strong>
              <button type="button" className="settings-text-button" onClick={() => void exportDiagnostics()}>导出日志</button>
            </div>
          </section>
        </div>
      </div>
      <main>
        <Suspense fallback={<div className="route-loading" role="status">正在打开页面…</div>}>
        <div className="pane" hidden={!!course || route !== "home"}>
          <Home
            catalog={catalog}
            retry={retry}
            saved={saved}
            toggle={toggle}
            onOpen={open}
            onLibrary={() => goto("library")}
            recent={recent}
            onRecent={openRecent}
            recoveryDrafts={recoveryDrafts.filter(draft => !draft.userId || draft.userId === (learning.account?.user?.id || initialAccount.user?.id))}
            recoveringDraft={recoveringDraft}
            onRestoreDraft={restoreDraft}
            onDismissDraft={dismissDraft}
            searchProps={{
              value: search,
              onChange: setSearch,
              onShowAll: showAllMatches,
              inputRef: searchInputRef,
              isOpen: searchOpen,
              setIsOpen: setSearchOpen,
            }}
          />
        </div>
        <div className="pane" hidden={!!course || route !== "library"}>
          <CatalogWorkspace
            key={librarySearch.revision}
            initialQuery={librarySearch.query}
            focusSearch={librarySearch.revision > 0}
            catalog={catalog}
            saved={saved}
            toggle={toggle}
            onOpen={open}
            retry={retry}
          />
        </div>
        {!course && route === "works" && <WorksView account={learning.account} catalog={catalog} onAccount={() => goto('learning')} onRun={next => {
          rememberRecent(next.course,next.mode);
          setCourse({id:next.course.id,versionId:next.course.versionId,title:next.course.title});setRun(next);
        }} />}
        {!course && route === "learning" && (
          <LearningView state={learning} catalog={catalog} browse={() => goto("library")} open={open} saved={saved} toggle={toggle} retry={retry} />
        )}
        {run && <Suspense fallback={<p>正在打开课程工作区…</p>}><CourseRun key={`${run.id}/${run.mode}`} run={run} close={close}
          userId={learning.account?.user?.id || initialAccount.user?.id || ''}
          onRecoveryDraftConsumed={draft => setRecoveryDrafts(items => items.filter(item => item.runId !== draft.runId || item.mode !== draft.mode))}
          saveBeforeLeaving={saveBeforeLeaving} saveDraftBeforeClose={saveDraftBeforeClose}
          onSwitch={next => { setRun(next); rememberRecent(next.course,next.mode); }} /></Suspense>}
        {course && !run && (
          <div className="pane" key={course.id}>
            <CourseDetail
              onAccount={account => setLearning({account})}
              onRun={next => { rememberRecent(next.course,next.mode); setRun(next); }}
              entitlements={learning.account?.entitlements}
              demoAccount={learning.account?.demo}
              course={course}
              close={close}
              saved={saved}
              toggle={toggle}
            />
          </div>
        )}
        </Suspense>
      </main>
      {pendingRoute && (
        <div
          className="leave-dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPendingRoute(null);
          }}
        >
          <section
            className="leave-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-dialog-title"
            aria-describedby="leave-dialog-description"
          >
            <h2 id="leave-dialog-title">确定要离开工作区吗？</h2>
            <p id="leave-dialog-description">当前作品可能尚未保存，离开后会返回课程页面。</p>
            <div className="leave-dialog-actions">
              <button ref={leaveDialogStayRef} type="button" onClick={() => setPendingRoute(null)}>留在工作区</button>
              <button className="leave-dialog-primary" type="button" onClick={() => void confirmGoto()}>继续离开</button>
            </div>
          </section>
        </div>
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
          <button aria-label="关闭提示" onClick={() => setNotice("")}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
