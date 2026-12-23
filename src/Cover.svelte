<script>
 let {p}=$props()
 const k=$derived(p.type)
 const s=$derived(parseInt(p.id?.slice(0,4),16)||0)
 // The card and the editor can show the same project at once.
 const id=$props.id()
 const paint=name=>'url(#'+id+name+')'
</script>
{#if p.cover}<img class="cover" src={p.cover} alt=""/>{:else}
<svg class="cover" viewBox="0 0 370 106" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true">
 <defs>
 <linearGradient id={id+'bg'} x1=".13" y1=".05" x2=".91" y2=".88">
 <stop stop-color="var(--mist)"/>
 <stop offset=".55" stop-color="var(--wash)"/>
 <stop offset="1" stop-color="var(--shade)"/>
 </linearGradient>
 <linearGradient id={id+'sheet'} x1=".15" y1=".02" x2=".75" y2=".94">
 <stop stop-color="white"/><stop offset=".48" stop-color="var(--paper)"/><stop offset="1" stop-color="var(--mist)"/>
 </linearGradient>
 <linearGradient id={id+'glow'} x1=".25" y1=".1" x2=".6" y2="1">
 <stop stop-color="#fff" stop-opacity=".75"/><stop offset=".65" stop-color="#fff" stop-opacity=".15"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
 </linearGradient>
 <linearGradient id={id+'sea'} x1={k===3?1:0} y1="0" x2={k===3?.2:.8} y2="1">
 <stop stop-color="var(--solid)"/><stop offset=".7" stop-color="var(--tone)"/><stop offset="1" stop-color="var(--wash)"/>
 </linearGradient>
 <linearGradient id={id+'sky'} x1=".15" y1="0" x2=".72" y2="1"><stop stop-color="var(--light)"/><stop offset=".78" stop-color="var(--tone)"/><stop offset="1" stop-color="var(--solid)"/></linearGradient>
 </defs>
 <rect width="370" height="106" fill={paint('bg')}/>
 {#if k===0||k===3}
 <g stroke="#fff" opacity=".34" stroke-width=".6">{#each Array(23) as _,i}<path d={'M'+i*18+' 0v110 M0 '+i*18+'h380'}/>{/each}</g>
 <g transform={'translate('+(s%50-25)+' 0)'}>
 <circle cx="272" cy="19" r="44" stroke="white" stroke-dasharray="2 4" opacity=".9"/>
 <circle cx="272" cy="19" r="33" stroke="white" stroke-width=".7"/><path d="M212 19h134M272 -30v106" stroke="white" stroke-width=".65"/>
 <path d="M-65 97 Q40 -8 139 50T291 29T440 43V142H-65Z" fill={paint('sea')} opacity=".91"/>
 <g stroke="var(--paper)">
 {#each Array(28) as _,i}
 <path opacity={.9-i*.024} stroke-width={i===0?1.7:.65} d={'M-65 '+(97+i*1.3)+' Q40 '+(-8+i*4)+' 139 '+(50+i*1.36)+'T291 '+(29+i*2.9)+'T440 '+(43+i*4)}/>
 {/each}
 </g>
 <path d="M-56 116Q100 -22 207 57T464 8V132H-56Z" fill={paint('glow')}/>
 <path d="M-56 116Q100 -22 207 57T464 8" stroke="#ffffffbd" stroke-width="1"/>
 <circle cx="272" cy="19" r="4" fill="white"/><circle cx="272" cy="19" r="2" fill="var(--solid)"/>
 <g stroke="white" opacity=".74">{#each Array(41) as _,i}<path d={'M'+(18+i*4)+' 98v-'+(i%5?3:7)}/>{/each}</g>
 </g>
 {:else if k===1}
 <g transform={'translate('+(s%30-12)+' 0) rotate(-13 185 65)'}>
 {#each [0,1,2] as i}
 <g transform={'translate('+(65+45*i)+' '+(14-i*4)+') rotate('+(i*7-7)+' 90 65)'}>
 <rect x="-6" y="5" width="161" height="126" rx="6" fill="var(--solid)" opacity=".08"/>
 <rect x="-2" y="3" width="158" height="121" rx="6" fill="var(--solid)" opacity=".22"/>
 <rect width="155" height="122" rx="5" fill={paint('sheet')} stroke="#ffffffc7"/>
 <path d="M14 15h40M14 21h19" stroke="var(--solid)" stroke-width="2.7" opacity=".75"/>
 {#each Array(13) as _,j}<path d={'M14 '+(32+5*j)+'h'+(j%4===0?32:47)} stroke="var(--rule-ink)" opacity=".7" stroke-width="1.15"/>{/each}
 <rect x="72" y="15" width="70" height="48" rx="4" fill="var(--mist)"/>
 <path d="M78 51L90 39 104 44 120 27 136 31V57H78Z" fill="var(--hue)" opacity=".48"/>
 <path d="M78 51L90 39 104 44 120 27 136 31" stroke="var(--solid)" stroke-width="1.7"/>
 <g stroke="var(--rule-ink)">{#each Array(6) as _,j}<path d={'M75 '+(72+j*5)+'h59'}/>{/each}</g>
 </g>
 {/each}
 </g>
 {:else}
 <g stroke="#ffffff6e" stroke-width=".7">{#each Array(16) as _,i}<path d={'M'+(i*26)+' 0v110 M0 '+(i*26)+'h380'}/>{/each}</g>
 <g transform={'translate('+(s%33-10)+' 0) rotate(-5 185 52)'}>
 <rect x="72" y="14" width="205" height="107" rx="10" fill="var(--solid)" opacity=".12"/>
 <rect x="77" y="10" width="200" height="110" rx="10" fill={paint('sheet')} stroke="#fff"/>
 <path d="M78 28h198" stroke="var(--rule-ink)" opacity=".5"/>
 {#each [88,95,102] as cx}<circle {cx} cy="19" r="2" fill="var(--rule-ink)"/>{/each}
 <rect x="89" y="42" width="61" height="6" rx="3" fill="var(--solid)" opacity=".75"/>
 <path d="M89 57h63m-63 5h52m-52 5h41" stroke="var(--rule-ink)" stroke-width="1.8"/>
 <rect x="89" y="77" width="34" height="10" rx="5" fill="var(--tone)"/>
 <rect x="166" y="38" width="99" height="60" rx="6" fill={paint('sky')}/>
 <path d="M166 86 Q193 21 228 68T268 57V99H166Z" fill={paint('glow')}/>
 <circle cx="200" cy="57" r="10" fill="white" opacity=".37"/>
 </g>
 <g transform="rotate(9 288 83)">
 <rect x="235" y="50" width="76" height="80" rx="10" fill="var(--solid)" opacity=".16"/>
 <rect x="240" y="45" width="76" height="80" rx="10" fill={paint('sheet')} stroke="white"/>
 <circle cx="255" cy="60" r="6" fill="var(--tone)"/><path d="M267 58h36m-36 5h22" stroke="var(--rule-ink)" stroke-width="2"/>
 <rect x="249" y="74" width="58" height="30" rx="4" fill={paint('sky')}/>
 </g>
 {/if}
</svg>{/if}
<style>
 svg.cover{
  --paper:color-mix(in srgb,var(--light) 10%,white);
  --mist:color-mix(in srgb,var(--hue) 26%,white);
  --wash:color-mix(in srgb,var(--hue) 57%,white);
  --shade:color-mix(in srgb,var(--solid) 40%,var(--light));
  --tone:color-mix(in srgb,var(--solid) 48%,var(--hue));
  --rule-ink:color-mix(in srgb,var(--solid) 50%,white);
 }
</style>
