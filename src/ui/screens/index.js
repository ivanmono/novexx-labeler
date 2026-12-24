/**
 * Route registry: route head → screen module with `render(ctx, { arg, route, prev, info })`.
 * Each screen calls ctx.shell.setScreen(...). Phase 1 ships the shell, start-up, home stub,
 * login and the styleguide; Phase 2/3 fill in menu, parameter lists and special screens.
 */
import * as Startup from './StartupScreen.js';
import * as Home from './HomeScreen.js';
import * as Placeholder from './PlaceholderScreen.js';
import * as Node from './NodeScreen.js';
import * as Login from './LoginScreen.js';
import * as User from './UserScreen.js';

/** A dev screen: its code is loaded when it is first opened, not at start-up (P4-06). */
const lazy = (load) => ({
  async render(ctx, opts) {
    const screen = await load();
    if (ctx.router.current === opts.route) screen.render(ctx, opts); // still wanted
  },
});

export const screens = {
  components: lazy(() => import('./Components.js')), // dev route: every component in every state, source of the Figma component sets
  home: Home,
  startup: Startup,
  styleguide: lazy(() => import('./Styleguide.js')),
  screen: Node, // menu nodes → MenuScreen; lists and masks → placeholder until Phase 2–3
  login: Login,
  user: User,
  touchtest: lazy(() => import('./TouchTestScreen.js')), // dev route: touch accuracy and target-size test for the real panel
  notFound: Placeholder,
};
