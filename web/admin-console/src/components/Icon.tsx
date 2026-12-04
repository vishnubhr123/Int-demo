const PATHS: Record<string, string> = {
  dashboard: 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z',
  channels: 'M4 6h16M4 12h10M4 18h16M18 9l3 3-3 3',
  messages: 'M4 5h16v11H8l-4 4V5z',
  mapping: 'M5 6h4v4H5zM15 14h4v4h-4zM9 8h3a3 3 0 0 1 3 3v3',
  schedule: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  alerts: 'M6 17V11a6 6 0 1 1 12 0v6l2 2H4l2-2zM10 21h4',
  assistant: 'M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9L18 15z',
  import: 'M12 3v12m0 0l-4-4m4 4l4-4M4 17v3h16v-3',
  users: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm8 0a2.5 2.5 0 1 0 0-5M3 20c0-3.3 2.7-5 6-5s6 1.7 6 5M16 15c2.8 0 5 1.4 5 5',
  audit: 'M7 3h8l4 4v14H7V3zm8 0v4h4M10 12h6M10 16h6',
  portal: 'M4 5h16v4H4V5zm0 6h7v8H4v-8zm9 0h7v8h-7v-8z',
  hold: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm-2 6v6m4-6v6',
  profile: 'M5 4h14v16H5V4zm4 4h6M9 12h6M9 16h3',
  invoice: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3zm3 5h6M9 11h6M9 14h4',
  tenants: 'M3 21V8l9-5 9 5v13M9 21v-6h6v6',
  code: 'M9 8l-5 4 5 4M15 8l5 4-5 4M13 5l-2 14',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2.1-1.2L14 3h-4l-.5 2.7a7 7 0 0 0-2.1 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2.1 1.2L10 21h4l.5-2.7a7 7 0 0 0 2.1-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z',
  filter: 'M3 5h18l-7 8v6l-4 2v-8L3 5z',
  chevronLeft: 'M15 6l-6 6 6 6',
  chevronRight: 'M9 6l6 6-6 6',
  chevronsLeft: 'M18 6l-6 6 6 6M11 6l-6 6 6 6',
  chevronsRight: 'M6 6l6 6-6 6M13 6l6 6-6 6',
  kebab: 'M12 5v.01M12 12v.01M12 19v.01',
  sortUp: 'M12 19V5m-6 6l6-6 6 6',
  sortDown: 'M12 5v14m-6-6l6 6 6-6',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16l-4-4',
  plus: 'M12 5v14M5 12h14',
  refresh: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5',
  download: 'M12 4v11m0 0l-4-4m4 4l4-4M5 20h14',
  columns: 'M4 4h5v16H4zM10 4h5v16h-5zM16 4h4v16h-4z',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  key: 'M14 10a4 4 0 1 0-3.9 4H12l1 2h2l1 2h3v-3l-5-5z',
  play: 'M7 5l12 7-12 7V5z',
  stop: 'M6 6h12v12H6z',
  health: 'M3 12h4l3-8 4 16 3-8h4',
  menu: 'M4 6h16M4 12h16M4 18h16',
  check: 'M5 12l5 5 9-10',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3zm-3 9l2 2 4-4',
}

export function Icon({ name, size = 18 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="icon-svg">
      <path d={PATHS[name] ?? ''} />
    </svg>
  )
}
