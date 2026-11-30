/**
 * Route `screen/<nodeId>`: picks the screen for a menu-tree node by its kind. Menus and
 * parameter lists are generic (MenuScreen, ParamListScreen); the special masks arrive with
 * Phase 3 and fall back to the placeholder until then.
 */
import * as Menu from './MenuScreen.js';
import * as ParamList from './ParamListScreen.js';
import * as Favourites from './FavouritesScreen.js';
import * as Placeholder from './PlaceholderScreen.js';
import * as SelectFormat from './formats/SelectFormat.js';
import * as ModifyFormat from './formats/ModifyFormat.js';
import * as CreateFormat from './formats/CreateFormat.js';
import * as SpeedTest from './service/SpeedTest.js';
import * as IoTest from './service/IoTest.js';
import * as DiagnosisLogs from './service/DiagnosisLogs.js';
import * as ErrorHistory from './service/ErrorHistory.js';
import * as Reporting from './service/Reporting.js';
import * as Backup from './service/Backup.js';
import * as FwUpdate from './service/FwUpdate.js';
import * as UserModified from './service/UserModified.js';
import * as CreateUser from './users/CreateUser.js';
import * as UserManagement from './users/UserManagement.js';
import * as SecureCode from './users/SecureCode.js';
import * as ReportingQr from './help/ReportingQr.js';
import * as Search from './help/Search.js';
import * as SetupWizard from './wizard/SetupWizard.js';

/** Special masks with their own screen (Phase 3), by node id. */
const MASKS = {
  selectformat: SelectFormat,
  modifyformat: ModifyFormat,
  createformat: CreateFormat,
  speedtest: SpeedTest,
  iotest: IoTest,
  diaglogs: DiagnosisLogs,
  errorhistory: ErrorHistory,
  reporting: Reporting,
  backup: Backup,
  fwupdate: FwUpdate,
  usermodified: UserModified,
  createuser: CreateUser,
  usermanage: UserManagement,
  securecode: SecureCode,
  reportingqr: ReportingQr,
  search: Search,
  wizard: SetupWizard,
};

export function render(ctx, info) {
  const node = ctx.node(info.arg);
  if (node?.kind === 'menu') return Menu.render(ctx, info);
  if (node?.kind === 'list') return ParamList.render(ctx, info);
  if (node?.kind === 'favourites') return Favourites.render(ctx, info);
  if (node && MASKS[node.id]) return MASKS[node.id].render(ctx, info);
  return Placeholder.render(ctx, info);
}
