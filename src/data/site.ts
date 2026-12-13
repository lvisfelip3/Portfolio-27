/**
 * Site-wide copy. Everything in [brackets] is a placeholder waiting for real
 * content: replace it, never ship it styled as if it were final.
 */
export interface StackItem {
  name: string;
  version?: string;
}

/** The stack this site is built with. The blueprint layer shows it, so keep it true. */
const stack: StackItem[] = [
  { name: 'astro', version: '7' },
  { name: 'lenis' },
  { name: 'three', version: 'r187' },
];

export const site = {
  name: 'Luis Vera',
  title: 'Luis Vera · Portfolio',
  description: '[One line: what you build and for whom.]',
  lede: 'I build web products end to end. [Two] of them run in production today.',
  email: '[you@domain]',
  replyTime: '[two days]',
  stack,
  socials: [
    { label: 'GitHub', href: 'https://github.com/[handle]' },
    { label: 'LinkedIn', href: 'https://www.linkedin.com/in/[handle]' },
  ],
  about: {
    lede: '[Where you work now and what you own there.]',
    body: '[What you want to build next, in one or two sentences.]',
  },
} as const;

/** Home page sections, in page order. Every entry must match a section id. */
export const nav = [
  { label: 'Work', id: 'work' },
  { label: 'Experience', id: 'experience' },
  { label: 'About', id: 'about' },
  { label: 'Contact', id: 'contact' },
] as const;
