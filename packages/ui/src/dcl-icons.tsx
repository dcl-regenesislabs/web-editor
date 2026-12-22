// Icons of the DCL-ONE design system, drawn as in dcl-one library/ui/foundations/icons at ab4194661a.
// Copied, not imported: that package is React 19 with CSS Modules and the editor is React 18 in a
// shadow root. Take a new one from there under its own name; icons.tsx (lucide) covers the panels.
import type { ReactNode } from 'react'

// `box` crops a drawing that fills only part of its 24px box, so it sits at the size of its neighbours.
const dcl = (drawing: ReactNode, box = '0 0 24 24') => {
  const Icon = (props: { size?: number }): JSX.Element => (
    <svg width={props.size ?? 20} height={props.size ?? 20} viewBox={box} fill="none" aria-hidden="true">
      {drawing}
    </svg>
  )
  return Icon
}

// GeneralLeftArrow
export const DclBack = dcl(
  <path fill="currentColor" d="m14.025 17.936.821-.874a.58.58 0 0 0 0-.787l-3.551-3.782a.58.58 0 0 1 0-.787l3.53-3.78a.58.58 0 0 0 0-.788l-.82-.874a.5.5 0 0 0-.74 0l-5.111 5.443a.58.58 0 0 0 0 .786l5.111 5.443c.206.219.534.219.76 0" />
)

// GeneralDownArrow
export const DclChevronDown = dcl(
  <path fill="currentColor" d="m6.164 10.475.874-.821a.58.58 0 0 1 .787 0l3.782 3.551a.58.58 0 0 0 .786 0l3.782-3.53a.58.58 0 0 1 .787 0l.874.82a.5.5 0 0 1 0 .74l-5.443 5.111a.58.58 0 0 1-.786 0l-5.443-5.111c-.219-.206-.219-.534 0-.76" />
)

// GeneralClose
export const DclClose = dcl(
  <>
    <path fill="currentColor" fillRule="evenodd" d="M18.078 5.924a1.445 1.445 0 0 1-.001 2.042L7.964 18.077a1.443 1.443 0 1 1-2.04-2.044l10.112-10.11a1.443 1.443 0 0 1 2.042 0" clipRule="evenodd" />
    <path fill="currentColor" fillRule="evenodd" d="M18.078 18.077a1.443 1.443 0 0 1-2.042 0L5.923 7.967a1.445 1.445 0 0 1 2.04-2.044l10.114 10.11c.564.564.564 1.48 0 2.043" clipRule="evenodd" />
  </>
)

// EditorCheckmark
export const DclCheckmark = dcl(
  <path fill="currentColor" d="M9.896 17 5 12.26l1.224-1.185 3.672 3.555L17.776 7 19 8.185z" />
)

// GeneralWarningError
export const DclWarning = dcl(
  <>
    <path stroke="currentColor" strokeWidth="2" d="M10.35 3.748c.776-1.297 2.654-1.297 3.43 0l8.629 14.41c.798 1.334-.162 3.028-1.716 3.028H3.437c-1.554 0-2.514-1.694-1.716-3.027z" />
    <path fill="currentColor" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth=".5" d="M12.17 14.405a1.024 1.024 0 0 1-1.024-1.024V9.23a1.024 1.024 0 1 1 2.048 0v4.15c0 .565-.459 1.024-1.024 1.024" />
    <circle cx=".774" cy=".774" r="1.024" fill="currentColor" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth=".5" transform="matrix(1 0 0 -1 11.396 17.589)" />
  </>
)

// GeneralWarning
export const DclAlert = dcl(
  <>
    <circle cx="7.986" cy="7.986" r="8.986" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" transform="matrix(1 0 0 -1 4.132 20.113)" />
    <path fill="currentColor" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth=".312" d="M12.122 14.217a.77.77 0 0 1-.77-.77V8a.77.77 0 0 1 1.54 0v5.445a.77.77 0 0 1-.77.77" />
    <circle cx=".614" cy=".614" r=".874" fill="currentColor" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth=".52" transform="matrix(1 0 0 -1 11.508 17.04)" />
  </>
)

// EditorPlay
export const DclPlay = dcl(
  <path fill="currentColor" d="M7.499 7.824c0-1.009 1.108-1.672 1.99-1.095l6.418 4.167.003.002c.784.518.794 1.685-.005 2.199v-.001l-6.416 4.173c-.882.579-1.99-.083-1.99-1.093zm1.002 8.352c0 .264.263.374.437.26h.002l6.42-4.177.001-.001a.318.318 0 0 0-.005-.527L8.941 7.564l-.003-.001c-.174-.114-.437-.004-.437.26z" />,
  '5 5 14 14'
)

// GeneralStop
export const DclStop = dcl(
  <path fill="currentColor" d="M8 6h8c1.1 0 2 .9 2 2v8c0 1.1-.9 2-2 2H8c-1.1 0-2-.9-2-2V8c0-1.1.9-2 2-2" />,
  '4 4 16 16'
)

// EditorMobile
export const DclPhone = dcl(
  <>
    <path fill="currentColor" d="M21 8a1.5 1.5 0 0 0-1.5-1.5h-15A1.5 1.5 0 0 0 3 8v8a1.5 1.5 0 0 0 1.5 1.5h15A1.5 1.5 0 0 0 21 16zm1 8a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 16V8a2.5 2.5 0 0 1 2.5-2.5h15A2.5 2.5 0 0 1 22 8z" />
    <path fill="currentColor" d="M19.5 13.5a.5.5 0 0 1-1 0v-3a.5.5 0 0 1 1 0z" />
  </>
)

// GeneralSecondaryBarSettingsOutline
export const DclSettings = dcl(
  <>
    <path stroke="currentColor" strokeLinejoin="round" strokeWidth="2" d="M13.745 3v.001a2.1 2.1 0 0 1 2.08 1.686l.179.886.857-.288.008-.003a2.1 2.1 0 0 1 .664-.104h.007a2.1 2.1 0 0 1 1.805 1.04l1.299 2.2h-.002a2.1 2.1 0 0 1-.408 2.66l-.003.003-.685.599.67.612a2.1 2.1 0 0 1 .43 2.635v-.001l-1.248 2.192-.003.005a2.1 2.1 0 0 1-1.811 1.049h.001-.007a2.1 2.1 0 0 1-.665-.104l-.009-.003-.856-.29-.179.884a2.1 2.1 0 0 1-2.08 1.69h-2.595a2.1 2.1 0 0 1-2.08-1.689l-.18-.885-.856.29-.008.003a2.1 2.1 0 0 1-.665.104h-.007a2.1 2.1 0 0 1-1.81-1.049l-1.291-2.19v-.001a2.1 2.1 0 0 1 .423-2.658l.675-.601-.687-.63h.001a2.1 2.1 0 0 1-.415-2.62l.003-.005 1.297-2.2a2.1 2.1 0 0 1 1.674-1.036l.137-.004a2 2 0 0 1 .44.028l.166.036.088.028.816.294.178-.877A2.1 2.1 0 0 1 11.173 3z" />
    <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" d="M12.47 14.974a3.3 3.3 0 1 1 3.299-3.299 3.266 3.266 0 0 1-3.299 3.299" />
  </>
)

// GeneralAiAgent
export const DclAssistant = dcl(
  <path fill="currentColor" d="M17.951 16.507a.503.503 0 0 1 .915 0l.616 1.357c.05.11.14.198.25.249l1.356.616a.503.503 0 0 1 0 .915l-1.357.616a.5.5 0 0 0-.249.25l-.616 1.355a.503.503 0 0 1-.915 0l-.616-1.355a.5.5 0 0 0-.25-.25l-1.356-.616a.503.503 0 0 1 0-.915l1.356-.616c.11-.05.2-.139.25-.25zM7.854 6.102a.8.8 0 0 1 1.456 0l1.403 3.086a.8.8 0 0 0 .396.397l3.086 1.403a.8.8 0 0 1 0 1.455l-3.086 1.403a.8.8 0 0 0-.396.396L9.31 17.329a.8.8 0 0 1-1.456 0l-1.403-3.085a.8.8 0 0 0-.396-.397l-3.086-1.403a.8.8 0 0 1 0-1.455l3.086-1.403a.8.8 0 0 0 .396-.397zm10.1-4.308a.503.503 0 0 1 .914 0l.616 1.357c.05.11.14.198.25.249l1.356.616a.503.503 0 0 1 0 .915l-1.357.616a.5.5 0 0 0-.249.25l-.616 1.356a.503.503 0 0 1-.915 0l-.616-1.356a.5.5 0 0 0-.25-.25l-1.356-.616a.503.503 0 0 1 0-.915l1.356-.616c.11-.05.2-.139.25-.25z" />
)

// GeneralNewChat
export const DclNewChat = dcl(
  <>
    <path stroke="currentColor" strokeLinecap="round" strokeWidth="2" d="M9.84 5.158h-4a2 2 0 0 0-2 2v10.4a2 2 0 0 0 2 2h10.4a2 2 0 0 0 2-2v-4.24" />
    <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" d="M19.697 8.42V3.767h-4.654m4.654 0-7.188 7.188" />
    <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M15.043 3.767h4.654V8.42" />
  </>
)

// GeneralImage
export const DclImage = dcl(
  <>
    <path stroke="currentColor" strokeWidth="2" d="M9.921 3.41H5.498A2.62 2.62 0 0 0 2.88 6.028v12.954A2.62 2.62 0 0 0 5.498 21.6h12.954a2.62 2.62 0 0 0 2.617-2.618v-4.771" />
    <path fill="currentColor" d="M5.406 17.558h13.137l-4.042-5.053-3.537 3.537-2.02-2.526zM16.017 2.4h2.021v9.095h-2.021z" />
    <path fill="currentColor" d="M21.574 5.937v2.021H12.48v-2.02z" />
  </>
)

// GeneralCustomItem
export const DclItem = dcl(
  <path fill="currentColor" fillRule="evenodd" d="M11.993 1c.513 0 1.017.135 1.461.39l.002.003 7.067 4.037a2.93 2.93 0 0 1 1.462 2.53v8.077a2.93 2.93 0 0 1-1.462 2.532l-.004.003-7.063 4.035v.001a2.93 2.93 0 0 1-2.925 0h-.002l-7.062-4.036-.003-.003A2.93 2.93 0 0 1 2 16.04V7.961A2.93 2.93 0 0 1 3.464 5.43l.003-.002 7.062-4.035.002-.002A2.93 2.93 0 0 1 11.993 1m1.817 4.642c-.283 0-.566.067-.82.199l-2.826 1.453h-.003c-.255.134-.48.331-.64.582a1.6 1.6 0 0 0-.253.854v2.909c0 .306.09.6.253.852.16.251.385.449.64.581l2.826 1.454.002.001a1.79 1.79 0 0 0 1.642 0h.002l2.822-1.453.004-.002c.255-.132.48-.33.64-.58.162-.253.253-.548.253-.854V8.729c0-.306-.09-.601-.252-.853a1.7 1.7 0 0 0-.641-.581l-2.826-1.453-.002-.001a1.8 1.8 0 0 0-.821-.2" clipRule="evenodd" />
)

// GeneralPlayers
export const DclPerson = dcl(
  <>
    <path stroke="currentColor" strokeLinecap="round" strokeWidth="2" d="M12 13.16c-4.236 0-7.703 3.04-7.982 6.885-.02.275.206.5.482.5h15a.473.473 0 0 0 .482-.5C19.703 16.2 16.236 13.16 12 13.16Z" />
    <circle cx="12" cy="7.5" r="4.5" stroke="currentColor" strokeWidth="1.5" />
  </>
)
