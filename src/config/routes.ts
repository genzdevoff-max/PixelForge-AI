export const ROUTES = {
  HOME: '/',
  LOGIN: '/login',
  SIGNUP: '/signup',
  APP_DASHBOARD: '/app/dashboard',
  APP_PROJECTS: '/app/projects',
  APP_PROJECTS_NEW: '/app/projects/new',
  APP_PROJECT_DETAIL: '/app/projects/:id',
  APP_TEMPLATES: '/app/templates',
  APP_USAGE: '/app/usage',
  APP_SUBSCRIPTION: '/app/subscription',
  APP_SETTINGS: '/app/settings',
  APP_HELP: '/app/help',
  ADMIN: '/admin',
} as const;

export function buildProjectDetailPath(projectId: string): string {
  return `/app/projects/${encodeURIComponent(projectId)}`;
}

export interface RouteMeta {
  path: string;
  label: string;
  breadcrumb: string;
}

export const ROUTE_META: Record<string, RouteMeta> = {
  [ROUTES.APP_DASHBOARD]: {
    path: ROUTES.APP_DASHBOARD,
    label: 'Dashboard',
    breadcrumb: 'Dashboard',
  },
  [ROUTES.APP_PROJECTS]: {
    path: ROUTES.APP_PROJECTS,
    label: 'Projects',
    breadcrumb: 'Projects',
  },
  [ROUTES.APP_PROJECTS_NEW]: {
    path: ROUTES.APP_PROJECTS_NEW,
    label: 'New Project',
    breadcrumb: 'Projects / New',
  },
  [ROUTES.APP_TEMPLATES]: {
    path: ROUTES.APP_TEMPLATES,
    label: 'Templates',
    breadcrumb: 'Templates',
  },
  [ROUTES.APP_USAGE]: {
    path: ROUTES.APP_USAGE,
    label: 'Usage',
    breadcrumb: 'Usage',
  },
  [ROUTES.APP_SUBSCRIPTION]: {
    path: ROUTES.APP_SUBSCRIPTION,
    label: 'Subscription',
    breadcrumb: 'Subscription',
  },
  [ROUTES.APP_SETTINGS]: {
    path: ROUTES.APP_SETTINGS,
    label: 'Settings',
    breadcrumb: 'Settings',
  },
  [ROUTES.APP_HELP]: {
    path: ROUTES.APP_HELP,
    label: 'Help & Docs',
    breadcrumb: 'Help',
  },
  [ROUTES.ADMIN]: {
    path: ROUTES.ADMIN,
    label: 'Admin Console',
    breadcrumb: 'Admin',
  },
};
