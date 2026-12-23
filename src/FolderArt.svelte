<svg viewBox="0 0 300 208" class="folderArt" aria-hidden="true" fill="none">
<defs>
 <linearGradient id="bodyArt" x2="0.45" y2="1">
 <stop stop-color="var(--light)"/><stop offset=".45" stop-color="var(--hue)"/><stop offset="1" stop-color="var(--solid)"/></linearGradient>
 <linearGradient id="metal" x2=".94" y2="1"><stop stop-color="white"/><stop offset=".48" stop-color="#f6faff"/><stop offset="1" stop-color="#c4d8eb"/></linearGradient>
 <linearGradient id="frontArt" x1=".4" y1="0" x2=".56" y2="1">
 <stop stop-color="var(--light)" stop-opacity=".82"/><stop offset="1" stop-color="var(--solid)"/></linearGradient>
 <linearGradient id="gloss" x1=".25" y1="0" x2=".58" y2="1">
 <stop stop-color="white" stop-opacity=".64"/><stop offset=".23" stop-color="white" stop-opacity=".28"/><stop offset=".97" stop-color="white" stop-opacity="0"/></linearGradient>
 <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop stop-color="white" stop-opacity=".94"/><stop offset=".58" stop-color="white" stop-opacity=".27"/><stop offset="1" stop-color="var(--light)"/></linearGradient>
 <filter id="contact" x="-40%" y="-400%" width="180%" height="900%"><feGaussianBlur stdDeviation="9"/></filter>
 <filter id="papers" x="-35%" y="-35%" width="170%" height="190%"><feDropShadow dx="1" dy="5" stdDeviation="5" flood-color="#17273b" flood-opacity=".16"/></filter>
</defs>
<ellipse cx="152" cy="181" rx="94" ry="6" fill="var(--solid)" opacity=".24" filter="url(#contact)"/>
<g transform="rotate(-4 150 120)">
 <path d="M44 65Q43 47 61 47H106Q112 47 117 53L128 65H233Q250 65 249 81L242 161Q241 176 225 176H66Q51 176 50 161Z" fill="url(#bodyArt)" stroke="url(#rim)" stroke-width="2"/>
 <g class="paper-stack">
 <g transform="rotate(12,152,94)" filter="url(#papers)">
 <rect x="92" y="30" width="130" height="128" rx="9" fill="url(#metal)"/>
 <path d="M105 44h90m-90 7h61m-61 7h90" stroke="#b8cada" stroke-width="2"/></g>
 <g transform="rotate(-6,140,90)" filter="url(#papers)">
 <rect x="72" y="41" width="128" height="126" rx="9" fill="url(#metal)"/>
 <rect x="85" y="54" width="81" height="4" rx="2" fill="var(--solid)" opacity=".6"/>
 <path d="M85 66h84m-84 8h54m-54 8h92" stroke="#acbdce" stroke-width="2"/>
 </g>
 <g transform="rotate(8,191,96)" filter="url(#papers)">
 <rect x="143" y="58" width="89" height="73" rx="7" fill="white"/>
 <rect x="148" y="63" width="79" height="63" rx="4" fill="url(#bodyArt)"/>
 <circle cx="206" cy="78" r="7" fill="white" opacity=".84"/>
 <path d="M148 100l24-26 20 25 14-11 21 17v21h-79z" fill="#fff" opacity=".63"/></g>
 </g>
 <g class="flap">
 <path d="M51 100Q49 84 64 84H247Q261 84 258 101L245 164Q243 178 227 178H73Q58 178 57 164Z" fill="url(#frontArt)" stroke="url(#rim)" stroke-width="2"/>
 <path d="M51 100Q49 84 64 84H247Q261 84 258 101L245 164Q243 178 227 178H73Q58 178 57 164Z" fill="url(#gloss)"/>
 <path d="M61 88h183q11 0 11 8" stroke="#fff" opacity=".65"/>
 <path d="M132 142l15-14 11 9 18-18" stroke="white" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/><circle cx="176" cy="119" r="4.6" fill="white"/>
 </g>
</g>
</svg>
<style>
.folderArt{width:244px;max-height:26vh;overflow:visible}.paper-stack,.flap{transition:transform .48s cubic-bezier(.18,.9,.28,1.24);transform-origin:150px 178px}
:global(.start:hover) .paper-stack{transform:translateY(-7px) rotate(2deg)}
:global(.start:hover) .flap{transform:scaleY(.94) skewX(-3deg)}
</style>
