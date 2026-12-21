
import {
  LayoutDashboard,
  Database,
  FlaskConical,
  Boxes,
  Activity,
} from 'lucide-react'

export const navigationItems = [
  {
    label: 'Overview',
    path: '/',
    icon: LayoutDashboard,
    end: true,
  },
  {
    label: 'Datasets',
    path: '/datasets',
    icon: Database,
    end: false,
  },
  {
    label: 'Experiments',
    path: '/experiments',
    icon: FlaskConical,
    end: false,
  },
  {
    label: 'Model Registry',
    path: '/models',
    icon: Boxes,
    end: false,
  },
  {
    label: 'Predictions',
    path: '/predictions',
    icon: Activity,
    end: false,
  },
]

export function getNavigationItem(pathname) {
  return navigationItems.find((item) => {
    if (item.end) {
      return pathname === item.path
    }

    return (
      pathname === item.path ||
      pathname.startsWith(`${item.path}/`)
    )
  })
}

export function getPageTitle(pathname) {
  return getNavigationItem(pathname)?.label ?? 'Page not found'
}
