import {readFileSync} from 'node:fs'

// Keep the supplied JPEG intact. These are display viewports on its 328 × 337 canvas.
const src='data:image/jpeg;base64,'+readFileSync(new URL('../assets/whale-maid.jpg',import.meta.url)).toString('base64')
const outline='M68 44 Q89 5 112 10 Q133 10 132 32 L138 32 Q145 20 170 31 Q187 31 195 47 Q218 48 221 69 Q238 76 235 105 Q253 93 252 127 Q262 144 284 161 Q272 170 248 165 L241 169 Q260 183 272 217 L279 236 Q300 206 312 212 Q321 241 287 266 Q279 319 213 314 L199 310 Q192 332 168 325 L160 317 L139 317 Q121 334 101 319 L97 307 L77 296 L63 279 Q36 302 26 271 Q5 266 9 243 Q10 231 24 228 Q14 211 48 180 L47 171 Q19 185 13 175 Q33 158 43 139 Q41 123 49 106 Q45 94 55 83 Q49 68 66 59 Q70 48 85 43 L123 32 Q105 11 68 44 Z'
const svg=(view,inner)=>'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="'+view+'">'+inner+'</svg>'
export const portrait=(small=false)=>svg(small?'39 22 209 198':'6 6 314 324',
  '<defs><clipPath id="sil"><path d="'+outline+'"/></clipPath></defs><image width="328" height="337" xlink:href="'+src+'" clip-path="url(#sil)"/>')
export const portraitUrl=small=>'data:image/svg+xml;base64,'+Buffer.from(portrait(small)).toString('base64')
