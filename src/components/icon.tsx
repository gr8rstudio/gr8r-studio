import type { SVGProps } from 'react'

const paths: Record<string, string> = {
  home: 'M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M9 21v-7h6v7',
  inbox: 'M4 4h16v13h-5l-3 3-3-3H4zM4 13h4l2 3h4l2-3h4',
  tasks: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  projects: 'M3 6.5h7l2 2h9v10H3zM3 6V4h7l2 2',
  calendar: 'M4 5h16v16H4zM8 3v4M16 3v4M4 10h16M8 14h3M8 17h7',
  meeting: 'M4 5h16v12H8l-4 3zM8 9h8M8 13h5',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  members: 'M16 20v-1.5a4.5 4.5 0 0 0-4.5-4.5h-3A4.5 4.5 0 0 0 4 18.5V20M10 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M17 11a3 3 0 0 0 0-6M20 20v-1.5a4 4 0 0 0-2.5-3.7',
  team: 'M4 7h16M4 12h16M4 17h10M7 4v16',
  activity: 'M3 12h4l3-8 4 16 3-8h4',
  settings: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M19.4 15a1.8 1.8 0 0 0 .4 2l.1.1-1.8 3.1-.2-.1a1.8 1.8 0 0 0-2 .2l-.2.1h-3.6l-.1-.2a1.8 1.8 0 0 0-1.8-1.1 1.8 1.8 0 0 0-1.5.9l-.1.2-3.2-1.8.1-.2a1.8 1.8 0 0 0-.2-2l-.1-.2v-3.6l.2-.1a1.8 1.8 0 0 0 1.1-1.8 1.8 1.8 0 0 0-.9-1.5l-.2-.1 1.8-3.2.2.1a1.8 1.8 0 0 0 2-.2l.2-.1h3.6l.1.2a1.8 1.8 0 0 0 1.8 1.1 1.8 1.8 0 0 0 1.5-.9l.1-.2 3.2 1.8-.1.2a1.8 1.8 0 0 0 .2 2l.1.2v3.6z',
  search: 'm20 20-4-4M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z',
  plus: 'M12 5v14M5 12h14',
  chevron: 'm9 18 6-6-6-6',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  check: 'm5 12 4 4L19 6',
  filter: 'M4 6h16M7 12h10M10 18h4',
  close: 'm6 6 12 12M18 6 6 18',
  menu: 'M4 6h16M4 12h16M4 18h16',
  warning: 'M12 3 2.5 20h19zM12 9v4M12 17h.01',
  spark: 'm12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7zM19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7z',
  send: 'm22 2-7 20-4-9-9-4zM22 2 11 13',
  calendarPlus: 'M8 3v4M16 3v4M4 8h16M5 5h14v16H5zM12 12v6M9 15h6',
}

export function Icon({ name, size = 16, ...props }: SVGProps<SVGSVGElement> & { name: string; size?: number }) {
  return (
    <span className="zyt-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" {...props}>
        <path d={paths[name] ?? paths.spark} />
      </svg>
    </span>
  )
}
