import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error captured cleanly by UI boundary.
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="mx-auto my-8 max-w-md rounded-2xl border border-red-500/35 bg-bg-surface p-6 text-center"
        >
          <AlertCircle className="mx-auto h-8 w-8 text-red-400" aria-hidden="true" />
          <h2 className="mt-3 text-base font-bold text-text-primary">Something went wrong</h2>
          <p className="mt-1.5 text-xs text-text-secondary">
            {this.state.errorMessage ?? 'Unable to display this view.'}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: null })}
              className="min-h-[40px] rounded-xl bg-accent-purple px-4 text-xs font-semibold text-white hover:bg-accent-purple-hover"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => window.location.assign('/')}
              className="min-h-[40px] rounded-xl border border-border-subtle bg-bg-base px-4 text-xs font-medium text-text-primary"
            >
              Go Home
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
