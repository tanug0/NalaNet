import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Map } from 'lucide-react';

export function detectWebGLSupport() {
  try {
    const canvas = document.createElement('canvas');
    const context =
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl');
    return Boolean(context);
  } catch {
    return false;
  }
}

export function WebGLFallback({ reason }) {
  return (
    <div className="flex min-h-[420px] flex-col items-center justify-center rounded-lg border border-command-border bg-command-surface p-8 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-full border border-amber-500/35 bg-amber-500/10 text-amber-400">
        <AlertTriangle className="h-5 w-5" />
      </div>
      <h2 className="mt-4 text-base font-semibold text-white">
        3D Digital Twin Unavailable (WebGL Required)
      </h2>
      <p className="mt-2 max-w-md text-xs text-command-muted">
        {reason ||
          'Your browser or graphics context does not currently support WebGL rendering. All other NalaNet modules remain fully operational.'}
      </p>
      <Link
        to="/map"
        className="mt-5 inline-flex items-center gap-2 rounded-md bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400"
      >
        <Map className="h-4 w-4" />
        Open 2D GIS Network Map
      </Link>
    </div>
  );
}

export class TwinErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'Unexpected error while initializing the 3D scene.',
    };
  }

  componentDidCatch(_error) {
    // Error captured cleanly by fallback state
  }

  render() {
    if (this.state.hasError) {
      return <WebGLFallback reason={this.state.message} />;
    }
    return this.props.children;
  }
}
