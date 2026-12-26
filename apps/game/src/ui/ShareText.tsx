import { useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { useText } from '../useText';

/** Copier ou envoyer un code. L'application installée n'a pas d'adresse : le code seul ; sur le web, un lien. */
export function ShareText({ shown, href, message }: { shown: string; href: string; message: 'online.invite' | 'friends.share' }) {
  const text = useText();
  const [isCopied, setCopied] = useState(false);
  const content = isTauri() ? shown : window.location.href.split('#')[0] + href;
  return (
    <div className="share-text">
      <button type="button" className="button quiet" onClick={() => void navigator.clipboard.writeText(content).then(() => setCopied(true), () => setCopied(false))}>{text(isCopied ? 'editor.copied' : 'editor.copy')}</button>
      {'share' in navigator ? <button type="button" className="button quiet" onClick={() => void navigator.share({ text: text(message, { code: content }) }).catch(() => {})}>{text('editor.send')}</button> : null}
    </div>
  );
}
