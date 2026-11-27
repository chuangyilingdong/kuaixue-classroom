import { Component } from 'react';

function report(error, info) {
  const payload = {
    level: 'error',
    event: 'renderer.error-boundary',
    message: String(error?.message || error || '未知界面错误'),
    stack: `${error?.stack || ''}\n${info?.componentStack || ''}`.trim(),
    url: globalThis.location?.href || '',
  };
  globalThis.kuaixueDesktop?.diagnostics?.log(payload).catch(() => {});
  try { console.error('[kuaixue-renderer]', error, info); } catch {}
}

export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    report(error, info);
  }

  async exportDiagnostics() {
    try {
      const result = await globalThis.kuaixueDesktop?.diagnostics?.export();
      if (result?.canceled === false) this.setState({ exported: true });
    } catch (error) {
      this.setState({ exportError: error.message || '日志导出失败' });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return <main className="fatal-error" role="alert">
      <div className="fatal-error-card">
        <span className="fatal-error-mark" aria-hidden="true">!</span>
        <h1>界面遇到了问题</h1>
        <p>当前页面已停止渲染，重新载入通常可以恢复。若问题反复出现，请导出诊断日志。</p>
        <pre>{String(this.state.error?.message || this.state.error).slice(0, 500)}</pre>
        <div>
          <button type="button" onClick={() => globalThis.location.reload()}>重新载入</button>
          <button type="button" onClick={() => void this.exportDiagnostics()}>导出诊断日志</button>
        </div>
        {this.state.exported && <small role="status">诊断日志已导出</small>}
        {this.state.exportError && <small role="alert">{this.state.exportError}</small>}
      </div>
    </main>;
  }
}
