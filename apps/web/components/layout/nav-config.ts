import {
  BriefcaseBusiness,
  Building2,
  CircleUserRound,
  FileCheck2,
  FileText,
  Flag,
  Heart,
  Home,
  LayoutDashboard,
  MessageSquare,
  Search,
  Settings,
  ShieldCheck,
  Star,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { UserRole } from '@remotebpo/shared'

/** Route map from BUILD_SPEC §9. Single source for headers, side nav and mobile tabs. */

export type NavItem = {
  label: string
  href: string
  icon: LucideIcon
  /** Key into the badge counts passed to the layout (e.g. unread messages). */
  badgeKey?: 'messages'
}

export const PUBLIC_NAV: Array<Pick<NavItem, 'label' | 'href'>> = [
  { label: 'Find jobs', href: '/jobs' },
  { label: 'Companies', href: '/companies' },
  { label: 'For employers', href: '/for-employers' },
]

export const AUTH_LINKS = { signIn: '/login', register: '/register' } as const

export const SIDE_NAV: Record<UserRole, NavItem[]> = {
  candidate: [
    { label: 'Dashboard', href: '/candidate/dashboard', icon: LayoutDashboard },
    { label: 'Find jobs', href: '/jobs', icon: Search },
    { label: 'Applications', href: '/candidate/applications', icon: FileCheck2 },
    { label: 'Saved jobs', href: '/candidate/saved', icon: Heart },
    { label: 'Messages', href: '/candidate/messages', icon: MessageSquare, badgeKey: 'messages' },
    { label: 'Profile', href: '/candidate/profile', icon: CircleUserRound },
  ],
  employer: [
    { label: 'Dashboard', href: '/employer/dashboard', icon: LayoutDashboard },
    { label: 'My jobs', href: '/employer/jobs', icon: BriefcaseBusiness },
    { label: 'Applicants', href: '/employer/applicants', icon: Users },
    { label: 'Messages', href: '/employer/messages', icon: MessageSquare, badgeKey: 'messages' },
    { label: 'Company', href: '/employer/company', icon: Building2 },
  ],
  admin: [
    { label: 'Overview', href: '/admin/overview', icon: LayoutDashboard },
    { label: 'Verifications', href: '/admin/verifications', icon: ShieldCheck },
    { label: 'Jobs', href: '/admin/jobs', icon: BriefcaseBusiness },
    { label: 'Reviews', href: '/admin/reviews', icon: Star },
    { label: 'Reports', href: '/admin/reports', icon: Flag },
    { label: 'Users', href: '/admin/users', icon: Users },
    { label: 'Audit log', href: '/admin/audit-log', icon: FileText },
  ],
}

/** Settings link at the bottom of the side nav. Admin has no settings screen in §9. */
export const SETTINGS_LINK: Partial<Record<UserRole, NavItem>> = {
  candidate: { label: 'Settings', href: '/candidate/settings', icon: Settings },
  employer: { label: 'Settings', href: '/employer/settings', icon: Settings },
}

/** Notification centre route per role (admin has none in §9). */
export const NOTIFICATIONS_HREF: Partial<Record<UserRole, string>> = {
  candidate: '/candidate/notifications',
  employer: '/employer/notifications',
}

/** Bottom tab bar on mobile (§4). Admin uses the drawer menu instead. */
export const MOBILE_TABS: Partial<Record<UserRole, NavItem[]>> = {
  candidate: [
    { label: 'Home', href: '/candidate/dashboard', icon: Home },
    { label: 'Jobs', href: '/jobs', icon: Search },
    { label: 'Applications', href: '/candidate/applications', icon: FileCheck2 },
    { label: 'Messages', href: '/candidate/messages', icon: MessageSquare, badgeKey: 'messages' },
    { label: 'Profile', href: '/candidate/profile', icon: CircleUserRound },
  ],
  employer: [
    { label: 'Home', href: '/employer/dashboard', icon: Home },
    { label: 'Jobs', href: '/employer/jobs', icon: BriefcaseBusiness },
    { label: 'Applicants', href: '/employer/applicants', icon: Users },
    { label: 'Messages', href: '/employer/messages', icon: MessageSquare, badgeKey: 'messages' },
    { label: 'Company', href: '/employer/company', icon: Building2 },
  ],
}

export const FOOTER_COLUMNS: Array<{ title: string; links: Array<{ label: string; href: string }> }> = [
  {
    title: 'For candidates',
    links: [
      { label: 'Find jobs', href: '/jobs' },
      { label: 'Companies', href: '/companies' },
      { label: 'Safety tips', href: '/safety' },
    ],
  },
  {
    title: 'For employers',
    links: [
      { label: 'Post a job', href: '/employer/jobs/new' },
      { label: 'Verification', href: '/employer/company/verification' },
      { label: 'Why RemoteBPO Hub', href: '/for-employers' },
    ],
  },
  {
    title: 'Support',
    links: [
      { label: 'About us', href: '/about' },
      { label: 'Report a scam', href: '/safety#report' },
      { label: 'Privacy notice', href: '/privacy' },
    ],
  },
]

/** Whether `pathname` is inside `href` (exact match, or a sub-route for non-root items). */
export function isActive(pathname: string | null, href: string): boolean {
  if (!pathname) return false
  if (pathname === href) return true
  return href !== '/' && pathname.startsWith(`${href}/`)
}
