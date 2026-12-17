/**
 * Daviteq Frontend Application Layer
 * Contains all client-side pages and SPA templates.
 */

// Canonical server-rendered views (single source of truth).
// The intermediate `pages/*.page.ts` re-export layer was removed: it only
// forwarded to these, so every consumer now imports the view directly.
export { LOGIN_HTML } from '../views/login.view';
export { CONTROL_PANEL_HTML } from '../views/control-panel.view';
// DASHBOARD_HTML was an alias of CONTROL_PANEL_HTML (same SPA).
export { CONTROL_PANEL_HTML as DASHBOARD_HTML } from '../views/control-panel.view';


