declare module '*.css';

// Vite `?raw` imports (used by the demo samples, which tests also load).
declare module '*?raw' {
  const content: string;
  export default content;
}
