/** Un texte où **ceci** est en gras. */
export const Rich = ({ text }: { text: string }) => <>{text.split('**').map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))}</>;
