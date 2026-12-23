<script>
 export let p
 $: k=p.type
 $: s=parseInt(p.id.slice(0,4),16)
 $: id='c'+p.id.replaceAll('-','')
 $: paint=name=>'url(#'+id+name+')'
</script>
{#if p.cover}<img class="cover" src={p.cover} alt=""/>{:else}
<svg class="cover" viewBox="0 0 370 106" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true">
 <defs>
 <linearGradient id={id+'bg'} x1=".13" y1=".05" x2=".91" y2=".88">
 <stop stop-color={['#caefe9','#f9ebd6','#d9e6ff','#eee3fb'][k]}/>
 <stop offset=".55" stop-color={['#95d9cc','#edd6b7','#b2c8ff','#d8b0ea'][k]}/>
 <stop offset="1" stop-color={['#55b3b0','#d3af86','#879be1','#ab8edb'][k]}/>
 </linearGradient>
 <linearGradient id={id+'sheet'} x1=".15" y1=".02" x2=".75" y2=".94">
 <stop stop-color="#ffffff"/><stop offset=".48" stop-color={k===1?'#fff9ed':'#f2f7ff'}/><stop offset="1" stop-color={k===1?'#ecd5b7':'#c0cbf8'}/>
 </linearGradient>
 <linearGradient id={id+'glow'} x1=".25" y1=".1" x2=".6" y2="1">
 <stop stop-color="#fff" stop-opacity=".75"/><stop offset=".65" stop-color="#fff" stop-opacity=".15"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
 </linearGradient>
 <linearGradient id={id+'sea'} x1="0" y1="0" x2=".8" y2="1">
 <stop stop-color={k===0?'#077778':'#69309e'}/><stop offset=".7" stop-color={k===0?'#12abab':'#ae76e0'}/><stop offset="1" stop-color={k===0?'#adecdb':'#f2d4ff'}/>
 </linearGradient>
 <linearGradient id={id+'sky'} x1=".15" y1="0" x2=".72" y2="1"><stop stop-color="#9e8bed"/><stop offset=".78" stop-color="#567be6"/><stop offset="1" stop-color="#4154ab"/></linearGradient>
 </defs>
 <rect width="370" height="106" fill={paint('bg')}/>
 {#if k===0||k===3}
 <g stroke="#fff" opacity=".34" stroke-width=".6">{#each Array(23) as _,i}<path d={'M'+i*18+' 0v110 M0 '+i*18+'h380'}/>{/each}</g>
 <g transform={'translate('+(s%50-25)+' 0)'}>
 <circle cx="272" cy="19" r="44" stroke="white" stroke-dasharray="2 4" opacity=".9"/>
 <circle cx="272" cy="19" r="33" stroke="white" stroke-width=".7"/><path d="M212 19h134M272 -30v106" stroke="white" stroke-width=".65"/>
 <path d="M-65 97 Q40 -8 139 50T291 29T440 43V142H-65Z" fill={paint('sea')} opacity=".91"/>
 <g stroke="#f4fffd">
 {#each Array(28) as _,i}
 <path opacity={.9-i*.024} stroke-width={i===0?1.7:.65} d={'M-65 '+(97+i*1.3)+' Q40 '+(-8+i*4)+' 139 '+(50+i*1.36)+'T291 '+(29+i*2.9)+'T440 '+(43+i*4)}/>
 {/each}
 </g>
 <path d="M-56 116Q100 -22 207 57T464 8V132H-56Z" fill={paint('glow')}/>
 <path d="M-56 116Q100 -22 207 57T464 8" stroke="#ffffffbd" stroke-width="1"/>
 <circle cx="272" cy="19" r="4" fill="white"/><circle cx="272" cy="19" r="2" fill="#217b7d"/>
 <g stroke="white" opacity=".74">{#each Array(41) as _,i}<path d={'M'+(18+i*4)+' 98v-'+(i%5?3:7)}/>{/each}</g>
 </g>
 {:else if k===1}
 <g transform={'translate('+(s%30-12)+' 0) rotate(-13 185 65)'}>
 {#each [0,1,2] as i}
 <g transform={'translate('+(65+45*i)+' '+(14-i*4)+') rotate('+(i*7-7)+' 90 65)'}>
 <rect x="-6" y="5" width="161" height="126" rx="6" fill="#6d411c" opacity=".08"/>
 <rect x="-2" y="3" width="158" height="121" rx="6" fill="#a77649" opacity=".22"/>
 <rect width="155" height="122" rx="5" fill={paint('sheet')} stroke="#ffffffc7"/>
 <path d="M14 15h40M14 21h19" stroke="#795436" stroke-width="2.7" opacity=".65"/>
 {#each Array(13) as _,j}<path d={'M14 '+(32+5*j)+'h'+(j%4===0?32:47)} stroke="#b79367" opacity=".6" stroke-width="1.15"/>{/each}
 <rect x="72" y="15" width="70" height="48" rx="4" fill="#f3dfc0"/>
 <path d="M78 51L90 39 104 44 120 27 136 31V57H78Z" fill="#e7b371" opacity=".48"/>
 <path d="M78 51L90 39 104 44 120 27 136 31" stroke="#bd7b39" stroke-width="1.7"/>
 <g stroke="#bc955e">{#each Array(6) as _,j}<path d={'M75 '+(72+j*5)+'h59'}/>{/each}</g>
 </g>
 {/each}
 </g>
 {:else}
 <g stroke="#ffffff6e" stroke-width=".7">{#each Array(16) as _,i}<path d={'M'+(i*26)+' 0v110 M0 '+(i*26)+'h380'}/>{/each}</g>
 <g transform={'translate('+(s%33-10)+' 0) rotate(-5 185 52)'}>
 <rect x="72" y="14" width="205" height="107" rx="10" fill="#5565bb" opacity=".12"/>
 <rect x="77" y="10" width="200" height="110" rx="10" fill={paint('sheet')} stroke="#fff"/>
 <path d="M78 28h198" stroke="#92a5dd" opacity=".5"/>
 {#each [88,95,102] as cx}<circle {cx} cy="19" r="2" fill="#889cd6"/>{/each}
 <rect x="89" y="42" width="61" height="6" rx="3" fill="#677bb9"/>
 <path d="M89 57h63m-63 5h52m-52 5h41" stroke="#a0b1e2" stroke-width="1.8"/>
 <rect x="89" y="77" width="34" height="10" rx="5" fill="#758ce1"/>
 <rect x="166" y="38" width="99" height="60" rx="6" fill={paint('sky')}/>
 <path d="M166 86 Q193 21 228 68T268 57V99H166Z" fill={paint('glow')}/>
 <circle cx="200" cy="57" r="10" fill="white" opacity=".37"/>
 </g>
 <g transform="rotate(9 288 83)">
 <rect x="235" y="50" width="76" height="80" rx="10" fill="#3f55ae" opacity=".16"/>
 <rect x="240" y="45" width="76" height="80" rx="10" fill={paint('sheet')} stroke="white"/>
 <circle cx="255" cy="60" r="6" fill="#8299ec"/><path d="M267 58h36m-36 5h22" stroke="#9faed7" stroke-width="2"/>
 <rect x="249" y="74" width="58" height="30" rx="4" fill={paint('sky')}/>
 </g>
 {/if}
</svg>{/if}
