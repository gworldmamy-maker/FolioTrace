export const palettes=[
 ['松石','#087969','#5be0bf','#46cfb5'],
 ['海湾','#0064ce','#74b9ff','#4c9dff'],
 ['极光','#5655d5','#aca4ff','#8e87ff'],
 ['紫藤','#843bc1','#ca93fc','#b475f3'],
 ['玫瑰','#b12f65','#ff90bb','#fa77ae'],
 ['朱砂','#ba3e33','#ff9c88','#fb826d'],
 ['琥珀','#9b5101','#ffc270','#ecac49'],
 ['苔绿','#427227','#9bda82','#8aca63'],
 ['石墨','#3b4c62','#bed0e9','#90a7bd'],
 ['冰川','#00718b','#6edbf4','#43bbda']
]
export const colors=(settings,dark)=>{
 const p=palettes[settings?.tint]||palettes[0]
 return '--accent:'+p[dark?2:1]+';--hue:'+p[3]+';--solid:'+p[1]+';--light:'+p[2]+';'
}
