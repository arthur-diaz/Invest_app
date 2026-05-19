import { Component } from 'react';

export default class ErrorBoundary extends Component {
  state = { hasError: false, error: null };

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6 text-center text-red-400">
          <p className="font-medium">Une erreur est survenue</p>
          <p className="text-sm text-secondary mt-1">
            {this.state.error?.message}
          </p>
          <button
            onClick={() => this.setState({ hasError: false })}
            className="mt-4 px-4 py-2 bg-accent text-white rounded text-sm"
          >
            Réessayer
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
