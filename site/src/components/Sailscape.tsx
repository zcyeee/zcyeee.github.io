import './sailscape.css';

export function SailIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M11.5 3.5Q8.8 11 3 16l8.5-.5q-1.2-5.5 0-12ZM13 1.5h1.2V18H13z" />
      <path opacity=".6" d="m15.5 6.5 5 8.5-5 .4z" />
      <path className="sail-flag" fill="var(--sun)" d="m14.2 2 5.6 1.3-5.6 1.5z" />
      <path d="M1 17.2q10 1.2 22-1l-3.5 4H6z" />
      <path d="M3 22h5m2 0h7m2 0h2" stroke="currentColor" strokeLinecap="round" opacity=".55" />
    </svg>
  );
}

/** The horizon fades into the page on both sides, including in night mode. */
export function Sailscape() {
  return (
    <svg viewBox="0 0 540 230" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true" className="sailscape">
      <defs>
        <linearGradient id="mist">
          <stop stopColor="white" stopOpacity="0" />
          <stop offset=".22" stopColor="white" />
          <stop offset=".82" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <mask id="shores"><rect width="540" height="230" fill="url(#mist)" /></mask>
        <linearGradient id="ink" x2="0" y2="1">
          <stop stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".08" />
        </linearGradient>
        <linearGradient id="lake" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".19" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="light" x2="0" y2="1">
          <stop stopColor="var(--sun)" />
          <stop offset="1" stopColor="var(--sun)" stopOpacity=".58" />
        </linearGradient>
        <radialGradient id="sail-glow">
          <stop stopColor="var(--sun)" stopOpacity=".8" />
          <stop offset="1" stopColor="var(--sun)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g mask="url(#shores)">
        <g className="sunrise">
          <circle className="sun" cx="316" cy="68" r="29" fill="url(#light)" />
          <g className="night">
            <circle cx="316" cy="68" r="48" fill="url(#sail-glow)" opacity=".24" />
            <path fill="#f8edcf" opacity=".9" d="M327 41.2a29 29 0 1 0 15 39.6A25.5 25.5 0 1 1 327 41.2Z" />
          </g>
        </g>
        <g className="far-shore" fill="url(#ink)">
          <g className="night" fill="#f8edcf" opacity=".7">
            <circle cx="153" cy="43" r="1.1" />
            <circle cx="211" cy="23" r=".8" />
            <circle cx="269" cy="61" r=".9" />
            <circle cx="377" cy="37" r="1.2" />
            <circle cx="397" cy="64" r=".8" />
            <circle cx="436" cy="25" r=".9" />
          </g>
          <path opacity=".35" d="M0 96 26 84 44 89 60 85 83 92 121 76 129 77 144 71 177 86 185 85 216 99 239 92 255 94 286 81 307 89 317 88 354 103 389 87 399 90 457 57 480 70 509 62 540 67V149H0Z" />
          <path opacity=".48" d="M65 130 112 103 127 105 159 95 179 98 212 85 223 86 255 101 263 101 279 107 306 114 344 97 357 94 369 85 378 86 411 69 424 61 434 62 449 54 457 55 483 36 497 39 506 47 516 49 540 59V151H65Z" />
        </g>
        <g className="near-shore" fill="url(#ink)">
          <path opacity=".65" d="M0 69 26 66 47 72 71 87 87 89 116 102 137 101 154 106 170 105 187 113 198 114 223 122 249 121 280 132 309 136 356 149H0Z" />
          <path opacity=".86" d="M540 64 510 61 486 69 469 78 456 78 439 86 420 88 401 98 385 100 364 112 341 119 324 120 300 129 277 133 251 142 221 149H540Z" />
          <path d="M0 83 52 104 71 107 95 119 128 120 149 128 164 129 192 138 225 144 241 150H0Z" />
          <path fill="currentColor" opacity=".76" d="M540 85 518 89 489 103 465 106 442 119 421 122 394 134 375 136 358 143 334 146 313 151H540Z" />
          <path fill="currentColor" opacity=".82" d="M0 109 38 119 56 129 83 133 112 145 158 152H0Z" />
          <g fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.4" opacity=".75">
            <path className="gull" d="M204 59q8-2 12 4 2-7 10-9" />
            <path d="M174 72q6-1 9 3 1-5 7-7m55-29q4 0 6 3 2-4 6-5" />
          </g>
        </g>
        <g className="waterlines" strokeLinecap="round">
          <path fill="url(#lake)" d="M0 151H540V214H0Z" />
          <path stroke="currentColor" opacity=".38" d="M0 151.5H224m37 0h279M48 156h103m12 0h18m175-1h163M78 162h23m22 3h34m-9 7h41m179-10h58m10 0h18m-49 5h91m-211 7h65m89 8h-63M99 189h43m13 0h8m181 4h33m-148 14h42" />
          <path className="glint" stroke="var(--sun)" strokeWidth="1.5" opacity=".6" d="M298 154h34m-27 4h21m-25 5h16m5 0h7m-22 5h16m-11 6h10m-16 7h11" />
        </g>
        <g className="sail" strokeLinecap="round">
          <path d="M204 182h27m-9 3h40m-11-3h26m-48 9h23m-17 4h9" stroke="currentColor" opacity=".55" />
          <path className="night glint" stroke="var(--sun)" strokeWidth="1.6" opacity=".85" d="M256 182h11m-9 4h7m-10 4h9m-3 5h5m-7 5h3" />
          <g className="boat" fill="currentColor">
            <path d="M218 176q20 2 46-2l-6 6-30 1zM245 130h1v48h-1z" />
            <path d="M242 132q-4 23 0 40l-23 1q13-16 23-41Z" />
            <path opacity=".58" d="m248 143 12 28-12 1z" />
            <path fill="var(--sun)" d="m246 132 11 2-11 2z" />
            <g className="night">
              <path d="M262 168v7" stroke="currentColor" />
              <circle cx="262" cy="169" r="11" fill="url(#sail-glow)" />
              <circle cx="262" cy="169" r="2.2" fill="#ffedbd" />
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}
