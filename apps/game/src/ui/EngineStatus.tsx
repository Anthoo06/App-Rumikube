import { useEffect, useState } from 'react';
import { engineInfo } from '@rumikube/bridge';
import type { TextKey, TextParams } from '../i18n';
import { useText } from '../useText';

/** Montre que le moteur Rust répond, et sous quelle forme (natif ou WebAssembly). */
export function EngineStatus() {
  const text = useText();
  const [status, setStatus] = useState<[TextKey, TextParams?]>(['engine.loading']);

  useEffect(() => {
    let mounted = true;
    engineInfo().then(
      ({ backend, version, selfTest }) => mounted && setStatus([`engine.${backend}`, { version, selfTest }]),
      (error: unknown) => mounted && setStatus(['engine.error', { message: error instanceof Error ? error.message : String(error) }]),
    );
    return () => { mounted = false; };
  }, []);

  return <p role="status">{text(...status)}</p>;
}
