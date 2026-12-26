// Texte brut : bien plus rapide à charger, et TypeScript n'a pas à lire des mégaoctets.
declare module '*?raw' {
  const text: string;
  export default text;
}
