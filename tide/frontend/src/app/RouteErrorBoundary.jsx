import { Component } from "react";
export default class RouteErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidUpdate(previousProps) {
    if (previousProps.resetKey !== this.props.resetKey && this.state.error)
      this.setState({ error: null });
  }
  render() {
    if (this.state.error)
      return (
        <main role="alert">
          <h1>页面未能加载</h1>
          <p>请重新加载页面后重试。</p>
          <button
            className="button secondary"
            onClick={() => window.location.reload()}
          >
            重新加载
          </button>
        </main>
      );
    return this.props.children;
  }
}
