/** Roles, newest first. Placeholders in [brackets]. */
export interface Role {
  period: string;
  org: string;
  role: string;
  summary: string;
  stack: string[];
}

export const experience: Role[] = [
  {
    period: '[2024] to now',
    org: '[Company]',
    role: '[Role]',
    summary: '[What you own there and what changed because of it.]',
    stack: ['[stack]', '[stack]'],
  },
  {
    period: '[2021] to [2024]',
    org: '[Company]',
    role: '[Role]',
    summary: '[What you shipped, in one sentence.]',
    stack: ['[stack]', '[stack]'],
  },
  {
    period: '[2019] to [2021]',
    org: '[Company]',
    role: '[Role]',
    summary: '[What you learned to do there.]',
    stack: ['[stack]'],
  },
];
