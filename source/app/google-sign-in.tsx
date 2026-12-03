'use client';

import { useEffect, useRef } from 'react';

type Identity = {
  initialize(options: {
    client_id: string;
    auto_select: boolean;
    callback: (response: { credential?: string }) => void;
  }): void;
  renderButton(parent: HTMLElement, options: {
    theme: 'outline';
    size: 'large';
    locale: 'ko';
  }): void;
};

export default function GoogleSignIn({ clientId, ready, disabled, onCredential }: {
  clientId: string;
  ready: boolean;
  disabled: boolean;
  onCredential: (credential: string) => void;
}) {
  const target = useRef<HTMLDivElement>(null);
  const callback = useRef(onCredential);
  useEffect(() => { callback.current = onCredential; }, [onCredential]);

  useEffect(() => {
    const node = target.current;
    const google = (window as Window & { google?: { accounts: { id?: Identity } } }).google?.accounts.id;
    if (!ready || disabled || !node || !google) return;
    node.replaceChildren();
    google.initialize({
      client_id: clientId,
      auto_select: false,
      callback: ({ credential }) => { if (credential && node.isConnected) callback.current(credential); },
    });
    google.renderButton(node, { theme: 'outline', size: 'large', locale: 'ko' });
    return () => node.replaceChildren();
  }, [clientId, disabled, ready]);

  return <div ref={target} />;
}
