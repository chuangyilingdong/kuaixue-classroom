import React from "react";
import { createRoot } from "react-dom/client";
import App from "./ui/App.jsx";
import ErrorBoundary from "./ui/ErrorBoundary.jsx";
import "./ui/desktop.css";
import "./ui/workshop.css";

function reportRendererError(payload) {
  globalThis.kuaixueDesktop?.diagnostics?.log(payload).catch(() => {});
}
window.addEventListener('error', event => {
  reportRendererError({
    level:'error', event:'renderer.window-error',
    message:String(event.error?.message || event.message || '未知脚本错误'),
    stack:String(event.error?.stack || ''),
    url:String(event.filename || location.href),
  });
});
window.addEventListener('unhandledrejection', event => {
  const reason = event.reason;
  reportRendererError({
    level:'error', event:'renderer.unhandled-rejection',
    message:String(reason?.message || reason || '未知异步错误'),
    stack:String(reason?.stack || ''),
    url:location.href,
  });
});

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
