/** Roles, newest first. */
export interface Role {
  period: string;
  org: string;
  role: string;
  summary: string;
  stack: string[];
  /** Company marks, oldest first, served from /public. */
  logos?: { src: string; name: string }[];
}

export const experience: Role[] = [
  {
    period: 'Mar 2025 to now',
    org: 'Grupo Mil Sabores · dot solutions',
    role: 'Developer',
    summary:
      'Joined Grupo Mil Sabores as an in-house developer in March 2025. In November the group moved its developers into its own company, dot solutions, where I keep building for the holding. There I learned how the industry works from end to end, went deep on new technologies, learned to make calls on my own and to bring my ideas to the team.',
    stack: ['angular', 'go', 'postgres', 'kubernetes'],
    logos: [
      { src: '/experience/grupo-mil-sabores.jpg', name: 'Grupo Mil Sabores' },
      { src: '/experience/dot-solutions.jpg', name: 'dot solutions' },
    ],
  },
];
