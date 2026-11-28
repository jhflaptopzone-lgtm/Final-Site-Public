import React from 'react';
import { AlertTriangle, RefreshCw, LayoutDashboard, Trash2 } from 'lucide-react';

interface AdminErrorBoundaryProps {
  children: React.ReactNode;
  scope?: 'app' | 'module';
  moduleName?: string;
  onResetModule?: () => void;
  onGoDashboard?: () => void;
}

interface AdminErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AdminErrorBoundary extends React.Component<
  AdminErrorBoundaryProps,
  AdminErrorBoundaryState
> {
  constructor(props: AdminErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): AdminErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[JHF Recovery Boundary]', error, info?.componentStack);
  }

  handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.onResetModule) {
      this.props.onResetModule();
    }
  };

  handleClearLocalCachesAndReload = () => {
    try {
      // Clear only oversized / expendable local caches; preserve active auth session & core user edits
      const expendable = [
        'jhf_admin_full_backups',
        'jhf_admin_activity_logs',
        'jhf_admin_download_events',
        'jhf_admin_image_history',
      ];
      expendable.forEach((k) => window.localStorage.removeItem(k));
    } catch {
      // Ignore
    }
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isModule = this.props.scope === 'module';

    return (
      <div
        className={
          isModule
            ? 'bg-slate-900 border border-rose-500/40 rounded-2xl p-6 sm:p-8 text-slate-100 max-w-2xl mx-auto my-8 shadow-xl'
            : 'min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6'
        }
      >
        <div className={isModule ? 'space-y-4' : 'max-w-lg w-full bg-slate-900 border border-rose-500/40 rounded-2xl p-6 space-y-4 shadow-2xl'}>
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">
                {isModule
                  ? `Section Recovery${this.props.moduleName ? `: ${this.props.moduleName}` : ''}`
                  : 'Application Recovery Mode'}
              </h2>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                A temporary runtime or cached-data error was caught safely so your session and other modules remain intact.
              </p>
            </div>
          </div>

          {this.state.errorMessage && (
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-[11px] font-mono text-rose-300 break-words">
              {this.state.errorMessage}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={this.handleRetry}
              className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry View</span>
            </button>

            {this.props.onGoDashboard && (
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, errorMessage: '' });
                  this.props.onGoDashboard?.();
                }}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-4 py-2 rounded-xl border border-slate-700 flex items-center gap-1.5 transition"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>Go to Dashboard</span>
              </button>
            )}

            <button
              type="button"
              onClick={this.handleClearLocalCachesAndReload}
              className="bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-xs font-semibold px-3.5 py-2 rounded-xl border border-amber-500/35 flex items-center gap-1.5 transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Free Local Cache</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
