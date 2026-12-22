// The send arrow. The design system has no plain up arrow (its GeneralUpArrow draws
// a down chevron), so this one stays; the rest of the chat uses dcl-icons.tsx.
export const ArrowUpIcon = (): JSX.Element => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M8 13V3.5M4 7l4-3.8L12 7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
