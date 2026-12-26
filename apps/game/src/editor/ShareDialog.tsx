import { useMemo, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import { isTauri } from '@tauri-apps/api/core';
import type { CoreApi, Position } from '@rumikube/bridge';
import { hrefOf } from '../router';
import { Icon } from '../ui/Icon';
import { useText } from '../useText';
import { readPosition } from './position';
import '../screens/GameMenu.css';

/** Un lien sur le web. L'application installée n'a pas d'adresse : le texte seul, à coller. */
const sharedText = (notation: string): string =>
  (isTauri() ? notation : window.location.href.split('#')[0] + hrefOf('position', { p: notation }));

/** Un carré noir par module, en un seul tracé. */
function qrPath(content: string): { size: number; path: string } {
  const code = qrcode(0, 'L');
  code.addData(content);
  code.make();
  const size = code.getModuleCount();
  let path = '';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (code.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  return { size, path };
}

const QUIET = 4;

function Code({ content }: { content: string }) {
  const text = useText();
  const { size, path } = useMemo(() => qrPath(content), [content]);
  const side = size + 2 * QUIET;
  return (
    <svg className="qr" role="img" aria-label={text('editor.qr')} viewBox={`${-QUIET} ${-QUIET} ${side} ${side}`} shapeRendering="crispEdges">
      <rect x={-QUIET} y={-QUIET} width={side} height={side} fill="#fff" /><path d={path} fill="#000" />
    </svg>
  );
}

export function ShareDialog({ core, notation, onRead }: { core: CoreApi; notation: string; onRead: (position: Position) => void }) {
  const text = useText();
  const dialog = useRef<HTMLDialogElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [isCopied, setCopied] = useState(false);
  const [pasted, setPasted] = useState('');
  const content = sharedText(notation);

  const open = () => { setOpen(true); setCopied(false); setPasted(''); dialog.current!.showModal(); };
  const paste = (value: string) => {
    setPasted(value);
    const position = readPosition(core, value);
    if (!position) return;
    dialog.current!.close();
    onRead(position);
  };
  // Refuser de partager, ou fermer la feuille du téléphone, n'est pas une erreur.
  const share = () => void navigator.share(isTauri() ? { text: content } : { url: content }).catch(() => {});

  return (
    <>
      <button type="button" className="icon" aria-label={text('editor.share')} title={text('editor.share')} onClick={open}><Icon name="share" /></button>
      <dialog ref={dialog} className="game-menu share" aria-label={text('editor.share')} onClose={() => setOpen(false)}>
        {isOpen ? <Code content={content} /> : null}
        <button type="button" className="button" onClick={() => void navigator.clipboard.writeText(content).then(() => setCopied(true), () => setCopied(false))}>
          {text(isCopied ? 'editor.copied' : 'editor.copy')}
        </button>
        <p role="status" className="sr-only">{isCopied ? text('editor.copied') : null}</p>
        {'share' in navigator ? <button type="button" className="button quiet" onClick={share}>{text('editor.send')}</button> : null}
        <input type="text" value={pasted} placeholder={text('editor.paste')} aria-label={text('editor.paste')} aria-invalid={pasted !== ''} autoComplete="off" spellCheck={false} onChange={(event) => paste(event.target.value)} />
        <button type="button" className="button quiet" onClick={() => dialog.current!.close()}>{text('editor.close')}</button>
      </dialog>
    </>
  );
}
