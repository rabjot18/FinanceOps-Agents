// The "inside Pulse" build (`npm run build:embed`, Vite mode "embed"). The combined product shows these screens inside
// Pulse's own app shell: Pulse's sidebar replaces ours, the API is reached through Pulse's server at /finance/api (Pulse
// adds the owner token server-side, so there's no token to enter), and the page stays in the light theme to match.
// The standalone console (`npm run build`) is unchanged.
export const EMBED = import.meta.env.MODE === 'embed';
export const API_BASE = EMBED ? '/finance/api' : '';
