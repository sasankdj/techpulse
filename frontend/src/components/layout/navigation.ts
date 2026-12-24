import {
  LayoutDashboard,
  Newspaper,
  Globe,
  Brain,
  Code2,
  Rocket,
  ShieldAlert,
  Cpu,
  Cloud,
  GitBranch,
  Atom,
  Gamepad2,
  CheckSquare,
  BellRing,
  Bookmark,
  Bot,
  Link2,
  StickyNote,
  Rss,
  Radio,
  Settings,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
  path: string;
  icon: LucideIcon;
  section: 'main' | 'topics' | 'productivity' | 'system';
  groupFilter?: string;
}

export const SIDEBAR_NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', path: '/', icon: LayoutDashboard, section: 'main' },
  { id: 'all-news', label: 'All News', path: '/news', icon: Newspaper, section: 'main' },
  { id: 'general-news', label: 'General News', path: '/news/general', icon: Globe, section: 'main', groupFilter: 'General News' },

  { id: 'ai-ml', label: 'AI & Machine Learning', path: '/news/ai', icon: Brain, section: 'topics', groupFilter: 'AI & Machine Learning' },
  { id: 'programming', label: 'Programming', path: '/news/programming', icon: Code2, section: 'topics', groupFilter: 'Programming' },
  { id: 'startups', label: 'Startups', path: '/news/startups', icon: Rocket, section: 'topics', groupFilter: 'Startups' },
  { id: 'cybersecurity', label: 'Cybersecurity', path: '/news/cybersecurity', icon: ShieldAlert, section: 'topics', groupFilter: 'Cybersecurity' },
  { id: 'hardware', label: 'Hardware', path: '/news/hardware', icon: Cpu, section: 'topics', groupFilter: 'Hardware' },
  { id: 'cloud-devops', label: 'Cloud & DevOps', path: '/news/cloud-devops', icon: Cloud, section: 'topics', groupFilter: 'Cloud & DevOps' },
  { id: 'open-source', label: 'Open Source', path: '/news/open-source', icon: GitBranch, section: 'topics', groupFilter: 'Open Source' },
  { id: 'science-space', label: 'Science & Space', path: '/news/science-space', icon: Atom, section: 'topics', groupFilter: 'Science & Space' },
  { id: 'gaming', label: 'Gaming', path: '/news/gaming', icon: Gamepad2, section: 'topics', groupFilter: 'Gaming' },

  { id: 'tasks', label: 'My Tasks', path: '/tasks', icon: CheckSquare, section: 'productivity' },
  { id: 'reminders', label: 'Reminders', path: '/reminders', icon: BellRing, section: 'productivity' },
  { id: 'automations', label: 'Browser Automations', path: '/automations', icon: Bot, section: 'productivity' },
  { id: 'notes', label: 'Notes', path: '/notes', icon: StickyNote, section: 'productivity' },
  { id: 'links', label: 'Important Links', path: '/links', icon: Link2, section: 'productivity' },
  { id: 'saved', label: 'Saved Articles', path: '/saved', icon: Bookmark, section: 'productivity' },

  { id: 'sources', label: 'Sources', path: '/sources', icon: Rss, section: 'system' },
  { id: 'notifications', label: 'Notifications', path: '/notifications', icon: Radio, section: 'system' },
  { id: 'settings', label: 'Settings', path: '/settings', icon: Settings, section: 'system' },
];

export const ROUTE_TO_GROUP: Record<string, { title: string; subtitle: string; groupName: string; defaultScope?: 'tech' | 'general' }> = {
  general: {
    title: 'General & World News',
    subtitle: 'India, World, Business, Politics, Sports, Entertainment & Lifestyle from Times of India, The Hindu, BBC & more',
    groupName: 'General News',
    defaultScope: 'general',
  },
  ai: {
    title: 'AI & Machine Learning',
    subtitle: 'Artificial Intelligence, ML, LLMs, AI Agents, and Research Papers',
    groupName: 'AI & Machine Learning',
    defaultScope: 'tech',
  },
  programming: {
    title: 'Programming',
    subtitle: 'Web Development, JavaScript, React, Node.js, Python & Developer Tools',
    groupName: 'Programming',
    defaultScope: 'tech',
  },
  startups: {
    title: 'Startups & Big Tech',
    subtitle: 'Funding rounds, founders, acquisitions, and Big Tech announcements',
    groupName: 'Startups',
    defaultScope: 'tech',
  },
  cybersecurity: {
    title: 'Cybersecurity',
    subtitle: 'Vulnerabilities, zero-days, defense engineering, and threat intelligence',
    groupName: 'Cybersecurity',
    defaultScope: 'tech',
  },
  hardware: {
    title: 'Hardware & Semiconductors',
    subtitle: 'Chips, GPUs, robotics, gadgets, and mobile technology',
    groupName: 'Hardware',
    defaultScope: 'tech',
  },
  'cloud-devops': {
    title: 'Cloud & DevOps',
    subtitle: 'Cloud computing, Kubernetes, infrastructure, and databases',
    groupName: 'Cloud & DevOps',
    defaultScope: 'tech',
  },
  'open-source': {
    title: 'Open Source',
    subtitle: 'Linux kernel, GitHub projects, and open-source ecosystem news',
    groupName: 'Open Source',
    defaultScope: 'tech',
  },
  'science-space': {
    title: 'Science & Space',
    subtitle: 'Spaceflight, astronomy, physics, and scientific breakthroughs',
    groupName: 'Science & Space',
    defaultScope: 'tech',
  },
  gaming: {
    title: 'Gaming',
    subtitle: 'PC & console gaming, graphics engines, and industry releases',
    groupName: 'Gaming',
    defaultScope: 'tech',
  },
};
