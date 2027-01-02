import { Component } from 'react';
import type { ReactNode } from 'react';
import { useT } from '../i18n';
import { Button } from '../ice/Button';

function Broken({ retry }: { retry: () => void }) {
  const t = useT();
  return (
    <div className="widget-message" role="alert">
      <p>{t('widgets.broken')}</p>
      <Button onClick={retry}>{t('widgets.retry')}</Button>
    </div>
  );
}

/** Keeps a broken widget from taking the board with it. `wrap` puts the message into a container. */
export class ErrorBoundary extends Component<
  { children: ReactNode; wrap?: (message: ReactNode) => ReactNode }, { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    const message = <Broken retry={() => this.setState({ failed: false })} />;
    return this.props.wrap ? this.props.wrap(message) : message;
  }
}
