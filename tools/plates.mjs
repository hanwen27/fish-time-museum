import { writeFileSync } from 'node:fs'
import { portraitUrl } from './mascot.mjs'
const star='<path id="twinkle" d="M0-18Q2-2 15 0Q2 2 0 18Q-2 2-15 0Q-2-2 0-18" fill="#d59b4b"/>'
const doc=(view,content)=>'<!doctype html><meta charset="utf-8"><style>*{margin:0}svg{display:block;width:100%}</style><svg xmlns="http://www.w3.org/2000/svg" viewBox="'+view+'"><defs>'+star+'</defs>'+content+'</svg>'
const icon=doc('0 0 512 512',`
<rect width="512" height="512" fill="#233b61"/>
<g transform="rotate(-6 256 256)">
<rect x="50" y="46" width="414" height="431" rx="42" fill="#142741"/>
<rect x="46" y="45" width="413" height="421" rx="42" fill="#bd7d57"/>
<rect x="49" y="33" width="404" height="414" rx="38" fill="#f8ecd5"/>
<path stroke="#dcc396" stroke-width="8" d="M100 34v409"/>
<path stroke-linecap="round" stroke="#d7a556" stroke-width="20" d="M30 127h46M30 228h46M30 329h46"/>
<circle cx="271" cy="238" r="162" fill="#e6edf4" stroke="#d9b477" stroke-width="6"/>
<clipPath id="cover"><circle cx="271" cy="238" r="159"/></clipPath>
<image x="96" y="66" width="350" height="365" href="${portraitUrl(true)}" clip-path="url(#cover)"/>
<path d="M358 33v91l25-19 25 19V33" fill="#995143"/>
<use href="#twinkle" x="146" y="96"/><use href="#twinkle" x="410" y="382"/>
</g>`)
const photo=doc('0 0 720 480',`
<rect width="720" height="480" fill="#c7dae5"/>
<circle cx="360" cy="245" r="222" fill="#f8f1e5"/>
<path d="M0 400Q90 353 200 403T434 406T720 392V480H0" fill="#fcf7ec"/>
<ellipse cx="360" cy="435" rx="154" ry="14" fill="#677f9d" opacity=".18"/>
<g fill="none" stroke="#fff7e9" stroke-width="3">
<circle cx="117" cy="304" r="18"/><circle cx="83" cy="258" r="8"/><circle cx="603" cy="145" r="23"/><circle cx="639" cy="91" r="9"/>
</g>
<use href="#twinkle" x="141" y="110"/><use href="#twinkle" x="565" y="312"/>
<image x="160" y="27" width="400" height="417" href="${portraitUrl(false)}"/>`)
for(const [name,content] of Object.entries({icon,art:photo}))writeFileSync(new URL('../design/'+name+'.html',import.meta.url),content)
