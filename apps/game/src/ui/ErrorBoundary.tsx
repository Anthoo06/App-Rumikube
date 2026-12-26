import { Component, type ReactNode } from 'react';

/** Remplace un écran qui plante, au lieu de laisser une page blanche. */
export class ErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  override render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
